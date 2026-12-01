# Javipiso — flat model & reform sketches

Code-defined 3D model of the flat (from `docs/blueprints.jpeg`) + reform variants as small op lists. Two audiences:
- **Agents** iterate in code: edit a TS file → run one command → read text report + PNGs.
- **People** use the Spanish web editor (`index.html`, published on GitHub Pages): Sims-like build/furnish modes, designs saved in their browser, Exportar/Importar as JSON.

## Loop

```bash
npm run iterate -- <reform>        # typecheck → check → plan.png → 3D shots (out/<reform>/)
npm run iterate -- <reform> --no-3d   # fast: text + 2D plan only (~2s)
npm run iterate -- <reform> --rooms   # + eye-level shot per room
npm run check -- <reform> [--json] [--walls]  # rooms/areas/bboxes, changes vs parent, collisions, door swings, clearances; --walls lists wall pieces + openings
npm run plan -- <reform> [--vs=base]  # 2D plan w/ 1m grid & rulers, diff colored (green add / red removed / blue changed)
npm run render -- <reform> [--views=top,iso@1.3,iso-nw,room:cocina] [--compare]
npm run dev                           # web editor at http://localhost:5173 (agent viewer: /viewer.html)
npm run test:editor [-- --shots]      # headless end-to-end test of the editor (screens → out/editor/)
npm run build                         # static site → dist/ (deployed by .github/workflows/deploy.yml on push to main)
```

Workflow: start from `--no-3d`, fix all ERRORs and relevant WARNs from `check`, read `plan.png` to verify layout, then render 3D once it's right. `plan.png` grid labels = meters — use them to read off coordinates.

## Files

- `model/base.ts` — current state (walls, openings, rooms, built-in fixtures). Only edit to correct real measurements.
- `model/reforms/<id>.ts` — one reform each, auto-discovered. `extends: '<other id>'` builds on another reform (e.g. most should extend `furnished`).
- `src/core/` — types, catalog (furniture types + default sizes), reform engine, geometry, checker, SVG plan. Pure TS, shared by Node & browser.
- `src/core/rooms.ts` — rooms auto-detected from walls (editor); `src/core/edit.ts` — wall drag/endpoint/snap ops.
- `src/viewer/` — three.js scene/furniture builders, `stage.ts` (editor stage), `legacy.ts` (agent screenshot viewer, `viewer.html`).
- `src/editor/` — web editor UI (Spanish): `editor.ts` (modes/tools/panels), `store.ts` (localStorage designs), `i18n.ts`.
- `scripts/` — CLI.
- `out/` — generated, gitignored.

## Conventions

- Meters. Plan coords: **x → east (right), y → south (down)**, origin NW of plan. Wall `a`/`b` = centerline endpoints.
- Walls are **split at every junction/crossing** (`src/core/walls.ts` `normalizeWalls`, run on base and after every reform step). Pieces of a traced wall are `<id>`, `<id>-2`, `<id>-3`… ordered from `a`. A new wall you add that T's into or crosses others splits them in the next step; removing the wall that split two collinear pieces merges them back (keeps the first id). List current ids with `npm run check -- <reform> --walls`.
- Wall diffs are geometric: splitting/merging without moving isn't a change.
- `exterior: true` walls (facade) are locked in the web editor except when correcting "Plano actual".
- Opening `offset` = distance from `wall.a` to opening **center**. Door `hinge: 'start'|'end'` (towards a/b), `opensInto: <roomId>` sets swing side. Removing a wall removes its openings.
- Furniture `pos` = footprint center. `rot` clockwise degrees: **0 = front faces south(+y), 90 = west, 180 = north, 270 = east**. Front = the side you use (sofa seat, wardrobe doors, counter front). So something against the north wall uses rot 0; against the east wall, rot 90.
- `size` = [width along front, depth, height]. To sit flush against a wall: center = wall centerline ± (thickness/2 + depth/2).
- Room polygons are explicit; when merging/splitting rooms, remove/add rooms (see `open-kitchen.ts`).
- Structural flags in base are **guesses** (`likely` for facade/thick walls). `check` warns when a reform touches them; exterior walls are errors.

## Writing a reform

```ts
import { add, defineReform, remove, update } from '../../src/core/reform';
export default defineReform({
  title: 'Short name', description: 'What & why', extends: 'furnished',
  ops: [
    remove.wall('w-kitchen-north'),
    update.wall('w-hall-east', { b: [11.48, 6.57] }),
    add.wall({ id: 'w-new', a: [x, y], b: [x, y], thickness: 0.1, structural: 'no' }),
    add.opening({ id: 'door-x', wall: 'w-new', kind: 'door', offset: 0.6, width: 0.8, opensInto: 'dorm1' }),
    remove.furniture('dorm1-desk'),
    add.furniture({ id: 'dorm1-sofa', type: 'sofa', pos: [3, 2], rot: 90 }),
    update.furniture('dorm1-bed', { pos: [3.5, 2.6] }),
  ],
});
```

Furniture types: see `CATALOG` in `src/core/catalog.ts` (beds, wardrobe, sofa/sofaChaise, tables, chairs, kitchen counter/sink/cooktop/upper/fridge/tallUnit/dishwasher/washer/island, bathroom fixtures, `box` for anything else with a `label`).

## Designs from the web editor

- Editor designs = `{ title, extends?, ops }` — same shape as a reform. **Exportar** downloads that JSON; drop it in `model/reforms/<id>.json` and every CLI command (and the editor's idea list after deploy) picks it up.
- Exported ops are full replacements (remove + add) and the editor uses `swing` (±1 wall side) instead of `opensInto` for doors it creates; rooms are re-detected from walls and keep ids/names when possible.
- `correcciones-plano.json` (`kind: 'base-fix'`) = user corrections to the current plan. Apply them to `model/base.ts` by hand (they're ops on base), then re-run `check` on all reforms.
