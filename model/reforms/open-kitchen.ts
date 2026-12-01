import { add, defineReform, remove, update } from '../../src/core/reform';

// Sample reform: open the kitchen to the distribuidor and the entrance hall, add an island.
export default defineReform({
  title: 'Cocina abierta con isla',
  description: 'Remove kitchen/distribuidor partitions and the distribuidor closet; kitchen opens to the hall with an island.',
  extends: 'furnished',
  ops: [
    // Structure (all non-structural partitions per the guesses in base.ts)
    remove.wall('w-kitchen-north'),
    update.wall('w-hall-east', { b: [11.48, 6.57] }), // keep only the pasillo/entrada segment
    update.opening('door-distribuidor', { kind: 'opening', width: 1.0, hinge: undefined, opensInto: undefined }),
    remove.furniture('wardrobe-distribuidor', 'kitchen-table', 'kitchen-chair-1', 'kitchen-chair-2'),

    // Rooms: distribuidor + cocina become one space
    remove.room('distribuidor', 'cocina'),
    add.room({
      id: 'cocina',
      name: 'Cocina abierta',
      type: 'kitchen',
      polygon: [[8.94, 6.63], [11.45, 6.63], [11.45, 8.67], [12.09, 8.67], [12.09, 12.37], [9.03, 12.37], [9.03, 8.67], [8.94, 8.67]],
    }),

    // Kitchen
    add.furniture(
      { id: 'kitchen-island', type: 'island', pos: [10.4, 8.75], size: [1.8, 0.9, 0.9] },
      { id: 'kitchen-stool-1', type: 'stool', pos: [9.9, 8.15] },
      { id: 'kitchen-stool-2', type: 'stool', pos: [10.4, 8.15] },
      { id: 'kitchen-stool-3', type: 'stool', pos: [10.9, 8.15] },
      { id: 'kitchen-pantry', type: 'tallUnit', pos: [9.25, 7.25], rot: 270, size: [1.2, 0.6, 2.2] },
      { id: 'kitchen-upper-1', type: 'upperCabinet', pos: [11.9, 10.25], rot: 90, size: [1.0, 0.35, 0.7] },
      { id: 'kitchen-upper-2', type: 'upperCabinet', pos: [11.9, 11.25], rot: 90, size: [1.0, 0.35, 0.7] },
    ),
    update.furniture('kitchen-counter-east', { type: 'dishwasher', label: 'Lavavajillas' }),
  ],
});
