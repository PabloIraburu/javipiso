import { add, defineReform, remove, update } from '../../src/core/reform';

// Furniture-only: dormitorio 4 becomes a two-person office with a sofa bed for guests.
export default defineReform({
  title: 'Despacho doble (dorm 4)',
  description: 'No works: dormitorio 4 becomes a two-desk office with bookshelf and sofa bed for occasional guests. 3 bedrooms + office.',
  extends: 'furnished',
  ops: [
    remove.furniture('dorm4-bed', 'dorm4-nightstand-n', 'dorm4-nightstand-s', 'dorm4-desk', 'dorm4-chair'),
    update.room('dorm4', { name: 'Despacho', type: 'office' }),
    add.furniture(
      { id: 'office-desk-1', type: 'desk', pos: [6.7, 9.96], rot: 180, size: [1.4, 0.6, 0.75] },
      { id: 'office-chair-1', type: 'officeChair', pos: [6.7, 9.5] },
      { id: 'office-desk-2', type: 'desk', pos: [8.54, 8.6], rot: 90, size: [1.4, 0.6, 0.75] },
      { id: 'office-chair-2', type: 'officeChair', pos: [8.0, 8.6], rot: 270 },
      { id: 'office-sofa', type: 'sofa', pos: [6.39, 8.25], rot: 270, size: [1.6, 0.9, 0.85], label: 'Sofá cama' },
      { id: 'office-bookshelf', type: 'bookshelf', pos: [8.2, 6.785], size: [1.2, 0.35, 2.0] },
      { id: 'office-rug', type: 'rug', pos: [7.4, 8.3], size: [1.6, 1.2, 0.01] },
    ),
  ],
});
