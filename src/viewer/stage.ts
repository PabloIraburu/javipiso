import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { FlatModel, Vec2 } from '../core/types';
import { addLights, buildScene, type SceneOptions } from './scene';

export type PickKind = 'wall' | 'opening' | 'furniture' | 'room' | 'handle';
export interface Pick { kind: PickKind; id: string; point: Vec2; data?: Record<string, unknown> }

/** Renderer + camera + scene with a rebuildable content layer and an overlay layer for editor helpers. */
export class Stage {
  readonly renderer = new THREE.WebGLRenderer({ antialias: true });
  readonly labels = new CSS2DRenderer();
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.05, 300);
  readonly controls: OrbitControls;
  /** Editor helpers (handles, ghosts, selection boxes). Not rebuilt with the model. */
  readonly overlay = new THREE.Group();
  content = new THREE.Group();
  center = new THREE.Vector3();
  size = 10;
  private walk?: PointerLockControls;
  private keys = new Set<string>();
  private clock = new THREE.Clock();
  private raycaster = new THREE.Raycaster();
  private floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private lit = false;

  constructor(readonly container: HTMLElement) {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);
    this.labels.domElement.className = 'labels';
    container.appendChild(this.labels.domElement);
    this.scene.background = new THREE.Color('#e9e6e0');
    this.scene.add(this.overlay);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
    this.controls.screenSpacePanning = false;
    new ResizeObserver(() => this.resize()).observe(container);
    addEventListener('keydown', e => this.keys.add(e.code));
    addEventListener('keyup', e => this.keys.delete(e.code));
    this.renderer.setAnimationLoop(() => this.tick());
  }

  /** Left mouse: orbit (view mode) or reserved for editing. Right = orbit, middle = pan, wheel = zoom always. */
  setEditing(editing: boolean) {
    this.controls.mouseButtons = editing
      ? { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
  }

  build(model: FlatModel, opts: SceneOptions) {
    this.scene.remove(this.content);
    this.content.traverse(o => {
      if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose();
      // CSS2D labels only clean up when removed directly, not with their parent.
      if (o instanceof CSS2DObject) o.element.remove();
    });
    const built = buildScene(model, opts);
    this.content = built.root;
    this.scene.add(this.content);
    // Picking right after a rebuild needs world matrices before the next render.
    this.content.updateMatrixWorld(true);
    if (!this.lit) {
      this.center.copy(built.center);
      this.size = built.size;
      addLights(this.scene, built.center, built.size);
      this.lit = true;
      this.preset('iso');
    }
  }

  preset(view: 'iso' | 'top') {
    this.exitWalk();
    const c = this.center, s = this.size;
    const dir = view === 'top' ? new THREE.Vector3(0, 1, 0.0001) : new THREE.Vector3(0.45, 1.2, 0.85).normalize();
    this.camera.position.copy(c).addScaledVector(dir, s * (view === 'top' ? 1.55 : 1.45));
    this.controls.target.copy(c);
    this.camera.lookAt(c);
    this.controls.update();
  }

  /** Rotate the camera around the target by deg (Sims-style Q/E). */
  orbit(deg: number) {
    const off = this.camera.position.clone().sub(this.controls.target);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), (deg * Math.PI) / 180);
    this.camera.position.copy(this.controls.target).add(off);
    this.controls.update();
  }

  startWalk(at: Vec2) {
    this.camera.position.set(at[0], 1.6, at[1]);
    this.camera.lookAt(this.center.x, 1.4, this.center.z);
    this.controls.enabled = false;
    this.walk = new PointerLockControls(this.camera, this.renderer.domElement);
    this.walk.addEventListener('unlock', () => this.exitWalk());
    this.walk.lock();
  }
  get walking() { return !!this.walk; }
  exitWalk() {
    if (!this.walk) return;
    const w = this.walk;
    this.walk = undefined;
    w.unlock();
    w.dispose();
    this.controls.enabled = true;
    this.preset('iso');
  }

  private ndc(ev: { clientX: number; clientY: number }) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  }

  /** Point on the floor plane under the cursor, in plan coords. */
  floorPoint(ev: { clientX: number; clientY: number }, height = 0): Vec2 | null {
    this.raycaster.setFromCamera(this.ndc(ev), this.camera);
    this.floorPlane.constant = -height;
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.floorPlane, p) ? [p.x, p.z] : null;
  }

  /** First tagged object under the cursor (overlay handles first). */
  pick(ev: { clientX: number; clientY: number }, kinds: PickKind[]): Pick | null {
    this.raycaster.setFromCamera(this.ndc(ev), this.camera);
    this.overlay.updateMatrixWorld(true);
    for (const layer of [this.overlay, this.content]) {
      for (const hit of this.raycaster.intersectObjects(layer.children, true)) {
        for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
          const kind = kinds.find(k => o!.userData[k] !== undefined);
          if (kind) {
            const v = o.userData[kind];
            return typeof v === 'object' ? { kind, id: v.id, point: [hit.point.x, hit.point.z], data: v } : { kind, id: v, point: [hit.point.x, hit.point.z] };
          }
        }
      }
    }
    return null;
  }

  findObject(name: string) {
    return this.content.getObjectByName(name);
  }

  private resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private tick() {
    const dt = this.clock.getDelta();
    if (this.walk?.isLocked) {
      const sp = (this.keys.has('ShiftLeft') ? 3 : 1.5) * dt;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.walk.moveForward(sp);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.walk.moveForward(-sp);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.walk.moveRight(-sp);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.walk.moveRight(sp);
    } else this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }
}
