import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import base from '../../model/base';
import { checkModel } from '../core/check';
import { resolveFurniture } from '../core/catalog';
import { bbox, furnitureFootprint, pointInPolygon, polygonCentroid } from '../core/geometry';
import { buildModel, diffModels, parentOf } from '../core/reform';
import type { FlatModel } from '../core/types';
import { registry } from './registry';
import { addLights, buildScene } from './scene';

declare global { interface Window { __ready?: boolean; __error?: string } }

// ---- URL state ----
const params = new URLSearchParams(location.search);
const state = {
  reform: params.get('reform') ?? 'base',
  view: params.get('view') ?? 'iso',
  compare: params.get('compare') === '1',
  diff: params.get('diff') !== '0',
  cut: params.get('cut') ? Number(params.get('cut')) : undefined as number | undefined,
  labels: params.get('labels') !== '0',
  shot: params.get('shot') === '1',
};
function pushState() {
  const p = new URLSearchParams();
  p.set('reform', state.reform);
  p.set('view', state.view);
  if (state.compare) p.set('compare', '1');
  if (!state.diff) p.set('diff', '0');
  if (state.cut) p.set('cut', String(state.cut));
  if (!state.labels) p.set('labels', '0');
  history.replaceState(null, '', `?${p}`);
}

// ---- Renderer ----
const app = document.getElementById('app')!;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setScissorTest(true);
app.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.className = 'labels';
app.appendChild(labelRenderer.domElement);

let scenes: { scene: THREE.Scene; title: string }[] = [];
let camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = new THREE.PerspectiveCamera();
let controls: OrbitControls | undefined;
let walk: PointerLockControls | undefined;
let frame = { center: new THREE.Vector3(), size: 10, bbox: { minX: 0, minY: 0, maxX: 10, maxY: 10 } };
let model: FlatModel = base;

function makeScene(m: FlatModel, opts: Parameters<typeof buildScene>[1]) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#eceae6');
  const built = buildScene(m, opts);
  scene.add(built.root);
  addLights(scene, built.center, built.size);
  return { scene, built };
}

function load() {
  try {
    model = buildModel(base, registry, state.reform);
    const parentId = state.reform === 'base' ? undefined : parentOf(registry, state.reform);
    const parent = parentId ? buildModel(base, registry, parentId) : undefined;
    const diff = parent && state.diff ? diffModels(parent, model) : undefined;
    const labels = state.labels && !state.compare;
    const cur = makeScene(model, { diff, parent, cut: state.cut, labels });
    frame = cur.built;
    scenes = [];
    if (state.compare && parent) scenes.push({ scene: makeScene(parent, { cut: state.cut }).scene, title: `${parentId} — ${parent.name}` });
    scenes.push({ scene: cur.scene, title: `${state.reform} — ${model.name}` });
    renderInfo(parentId, diff);
  } catch (e) {
    window.__error = String(e);
    document.getElementById('info')!.innerHTML = `<pre class="err">${String(e)}</pre>`;
    throw e;
  }
  setView(state.view, true);
}

// ---- Views ----
function aspect() {
  const w = app.clientWidth / (scenes.length > 1 ? 2 : 1);
  return w / app.clientHeight;
}

function setView(view: string, restore = false) {
  state.view = view;
  pushState();
  walk?.unlock();
  controls?.dispose();
  controls = undefined;
  const c = frame.center, s = frame.size;
  const target = c.clone();
  if (view === 'top') {
    const b = frame.bbox, pad = 0.8;
    const w = b.maxX - b.minX + 2 * pad, h = b.maxY - b.minY + 2 * pad;
    const a = aspect();
    const halfH = Math.max(h, w / a) / 2;
    const cam = new THREE.OrthographicCamera(-halfH * a, halfH * a, halfH, -halfH, 0.1, 100);
    cam.position.set(c.x, 30, c.z);
    cam.up.set(0, 0, -1);
    camera = cam;
  } else if (view.startsWith('room:')) {
    const room = model.rooms.find(r => r.id === view.slice(5));
    const cam = new THREE.PerspectiveCamera(72, aspect(), 0.05, 200);
    if (room) {
      // Stand at a free spot near a corner (not inside furniture), as far from the centroid as possible.
      const cen = polygonCentroid(room.polygon), b = bbox(room.polygon);
      const blockers = model.furniture.map(resolveFurniture).filter(f => f.elevation < 1.7 && f.size[2] > 0.05).map(f => furnitureFootprint(f));
      const free = (p: [number, number]) => pointInPolygon(p, room.polygon) && !blockers.some(fp => pointInPolygon(p, fp));
      const candidates: [number, number][] = [];
      for (const v of [...room.polygon, [b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]] as [number, number][]) {
        const d = Math.hypot(cen[0] - v[0], cen[1] - v[1]);
        for (let t = 0.35; t < d * 0.8; t += 0.25) candidates.push([v[0] + ((cen[0] - v[0]) / d) * t, v[1] + ((cen[1] - v[1]) / d) * t]);
      }
      const dist = (p: [number, number]) => Math.hypot(p[0] - cen[0], p[1] - cen[1]);
      const best = candidates.filter(free).sort((p, q) => dist(q) - dist(p))[0];
      if (best) {
        cam.position.set(best[0], 1.6, best[1]);
        target.set(cen[0] + (cen[0] - best[0]) * 0.4, 0.9, cen[1] + (cen[1] - best[1]) * 0.4);
      } else {
        const far = [...room.polygon].sort((p, q) => dist(q) - dist(p))[0];
        cam.position.set(cen[0], 1.6, cen[1]);
        target.set(far[0], 1.0, far[1]);
      }
    }
    camera = cam;
  } else {
    const dirs: Record<string, [number, number, number]> = { iso: [0.5, 1.15, 0.85], 'iso-nw': [-0.5, 1.15, -0.85], 'iso-sw': [-0.75, 1.0, 0.75], 'iso-ne': [0.75, 1.0, -0.75] };
    const d = new THREE.Vector3(...(dirs[view] ?? dirs.iso)).normalize();
    const cam = new THREE.PerspectiveCamera(35, aspect(), 0.1, 300);
    cam.position.copy(c).addScaledVector(d, s * 1.55);
    camera = cam;
  }
  camera.lookAt(target);
  // Shadows muddy the orthographic top view.
  for (const sc of scenes) sc.scene.traverse(o => { if (o instanceof THREE.DirectionalLight) o.castShadow = view !== 'top'; });
  if (!state.shot) {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(target);
    controls.enableDamping = true;
    if (restore) restoreCamera();
    controls.addEventListener('change', saveCamera);
  }
  syncUi();
}

function camKey() { return `cam:${state.view}`; }
function saveCamera() {
  try { sessionStorage.setItem(camKey(), JSON.stringify({ p: camera.position.toArray(), t: controls!.target.toArray(), z: camera.zoom })); } catch { /* ignore */ }
}
function restoreCamera() {
  try {
    const v = JSON.parse(sessionStorage.getItem(camKey()) ?? 'null');
    if (!v) return;
    camera.position.fromArray(v.p);
    controls!.target.fromArray(v.t);
    camera.zoom = v.z ?? 1;
    camera.updateProjectionMatrix();
  } catch { /* ignore */ }
}

function startWalk() {
  const room = model.rooms.find(r => r.type === 'hall') ?? model.rooms[0];
  const c = polygonCentroid(room.polygon);
  const cam = new THREE.PerspectiveCamera(75, aspect(), 0.05, 200);
  cam.position.set(c[0], 1.6, c[1]);
  camera = cam;
  controls?.dispose();
  controls = undefined;
  walk = new PointerLockControls(cam, renderer.domElement);
  walk.lock();
}
const keys = new Set<string>();
addEventListener('keydown', e => keys.add(e.code));
addEventListener('keyup', e => keys.delete(e.code));

// ---- Render loop ----
const clock = new THREE.Clock();
function render() {
  const dt = clock.getDelta();
  if (walk?.isLocked) {
    const sp = (keys.has('ShiftLeft') ? 3 : 1.5) * dt;
    if (keys.has('KeyW')) walk.moveForward(sp);
    if (keys.has('KeyS')) walk.moveForward(-sp);
    if (keys.has('KeyA')) walk.moveRight(-sp);
    if (keys.has('KeyD')) walk.moveRight(sp);
  }
  controls?.update();
  const W = app.clientWidth, H = app.clientHeight, n = scenes.length;
  for (let i = 0; i < n; i++) {
    const x = (W / n) * i, w = W / n;
    renderer.setViewport(x, 0, w, H);
    renderer.setScissor(x, 0, w, H);
    renderer.render(scenes[i].scene, camera);
  }
  if (n === 1 && state.labels) labelRenderer.render(scenes[0].scene, camera);
  document.getElementById('titles')!.innerHTML = scenes.map(s => `<div>${s.title}</div>`).join('');
}
function resize() {
  renderer.setSize(app.clientWidth, app.clientHeight);
  labelRenderer.setSize(app.clientWidth, app.clientHeight);
  if (camera instanceof THREE.PerspectiveCamera) {
    camera.aspect = aspect();
    camera.updateProjectionMatrix();
  } else setView(state.view);
}
addEventListener('resize', resize);

// ---- UI ----
function syncUi() {
  const sel = document.getElementById('reform') as HTMLSelectElement;
  sel.value = state.reform;
  const vs = document.getElementById('view') as HTMLSelectElement;
  vs.innerHTML = ['iso', 'iso-nw', 'iso-sw', 'iso-ne', 'top', ...model.rooms.map(r => `room:${r.id}`)]
    .map(v => `<option value="${v}">${v.startsWith('room:') ? '👁 ' + model.rooms.find(r => r.id === v.slice(5))!.name : v}</option>`).join('');
  vs.value = state.view;
  (document.getElementById('compare') as HTMLInputElement).checked = state.compare;
  (document.getElementById('diff') as HTMLInputElement).checked = state.diff;
  (document.getElementById('cut') as HTMLInputElement).checked = !!state.cut;
  (document.getElementById('labelsToggle') as HTMLInputElement).checked = state.labels;
}

function renderInfo(parentId: string | undefined, diff: ReturnType<typeof diffModels> | undefined) {
  const r = registry[state.reform];
  const rep = checkModel(model, { base, diff: state.reform === 'base' ? undefined : diffModels(base, model) });
  const issues = rep.issues.map(i => `<li class="${i.level}">${i.msg}</li>`).join('');
  const changes = diff ? Object.entries(diff).flatMap(([k, d]) => [
    ...d.added.map(id => `<li class="add">+ ${k} ${id}</li>`),
    ...d.removed.map(id => `<li class="rm">− ${k} ${id}</li>`),
    ...d.changed.map(id => `<li class="chg">~ ${k} ${id}</li>`),
  ]).join('') : '';
  document.getElementById('info')!.innerHTML = `
    <h2>${model.name}</h2>
    ${r?.description ? `<p>${r.description}</p>` : ''}
    ${parentId ? `<p class="muted">extends <b>${parentId}</b></p>` : ''}
    <p><b>${rep.totalArea} m²</b> usable</p>
    ${changes ? `<h3>Changes</h3><ul class="list">${changes}</ul>` : ''}
    <h3>Check</h3>${issues ? `<ul class="list">${issues}</ul>` : '<p class="muted">No issues</p>'}`;
}

function initUi() {
  if (state.shot) document.body.classList.add('shot');
  const sel = document.getElementById('reform') as HTMLSelectElement;
  sel.innerHTML = ['base', ...Object.keys(registry).sort()].map(id => `<option value="${id}">${id === 'base' ? 'base — Estado actual' : `${id} — ${registry[id].title}`}</option>`).join('');
  sel.onchange = () => { state.reform = sel.value; load(); };
  (document.getElementById('view') as HTMLSelectElement).onchange = e => setView((e.target as HTMLSelectElement).value);
  const toggle = (id: string, f: (v: boolean) => void) => {
    (document.getElementById(id) as HTMLInputElement).onchange = e => { f((e.target as HTMLInputElement).checked); load(); resize(); };
  };
  toggle('compare', v => (state.compare = v));
  toggle('diff', v => (state.diff = v));
  toggle('cut', v => (state.cut = v ? 1.2 : undefined));
  toggle('labelsToggle', v => (state.labels = v));
  document.getElementById('walk')!.onclick = startWalk;
}

initUi();
load();
resize();
renderer.setAnimationLoop(render);
// Signal readiness for headless screenshots after a couple of frames.
requestAnimationFrame(() => requestAnimationFrame(() => { window.__ready = true; }));
