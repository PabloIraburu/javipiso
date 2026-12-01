import { add, defineReform, remove, update } from '../../src/core/reform';

// Dormitorio 4 + distribuidor + kitchen become one big kitchen-diner. 3 bedrooms.
export default defineReform({
  title: 'Cocina-comedor gigante',
  description: 'Remove dorm4/distribuidor/kitchen partitions: ~37 m² kitchen-diner with island and 6-seat table, open from the corridor. 3 bedrooms.',
  extends: 'furnished',
  ops: [
    remove.wall('w-dorm4-east', 'w-dorm4-east-2', 'w-kitchen-north'),
    remove.opening('door-distribuidor'),
    update.opening('door-dorm4', { kind: 'opening', width: 0.9, hinge: undefined, opensInto: undefined }),
    remove.furniture(
      'dorm4-bed', 'dorm4-nightstand-n', 'dorm4-nightstand-s', 'dorm4-desk', 'dorm4-chair',
      'wardrobe-distribuidor', 'kitchen-table', 'kitchen-chair-1', 'kitchen-chair-2',
    ),
    remove.room('dorm4', 'distribuidor', 'cocina'),
    add.room({
      id: 'cocina', name: 'Cocina-comedor', type: 'kitchen',
      polygon: [[5.94, 6.61], [11.43, 6.61], [11.43, 8.67], [12.075, 8.67], [12.075, 12.355], [9.04, 12.355], [9.04, 10.26], [5.94, 10.26]],
    }),
    add.furniture(
      { id: 'kd-table', type: 'diningTable', pos: [7.4, 8.2], size: [1.8, 0.9, 0.75] },
      { id: 'kd-chair-n1', type: 'chair', pos: [6.85, 7.5] },
      { id: 'kd-chair-n2', type: 'chair', pos: [7.4, 7.5] },
      { id: 'kd-chair-n3', type: 'chair', pos: [7.95, 7.5] },
      { id: 'kd-chair-s1', type: 'chair', pos: [6.85, 8.9], rot: 180 },
      { id: 'kd-chair-s2', type: 'chair', pos: [7.4, 8.9], rot: 180 },
      { id: 'kd-chair-s3', type: 'chair', pos: [7.95, 8.9], rot: 180 },
      { id: 'kd-island', type: 'island', pos: [10.2, 9.9], rot: 90, size: [1.6, 0.9, 0.9] },
      { id: 'kd-stool-1', type: 'stool', pos: [9.5, 9.6] },
      { id: 'kd-stool-2', type: 'stool', pos: [9.5, 10.1] },
      { id: 'kd-pantry', type: 'tallUnit', pos: [9.5, 6.91], size: [1.2, 0.6, 2.2], label: 'Despensa' },
      { id: 'kd-plant', type: 'plant', pos: [6.25, 9.9] },
    ),
  ],
});
