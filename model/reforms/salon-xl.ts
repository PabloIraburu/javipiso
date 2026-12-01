import { add, defineReform, remove, update } from '../../src/core/reform';

// Merge dormitorio 2 into the living room (pillar stays). 3 bedrooms.
export default defineReform({
  title: 'Salón XL + rincón de trabajo',
  description: 'Remove the dorm2/salon wall below the pillar: ~37 m² living-dining with a work corner under the old dorm2 window. 3 bedrooms. Wall is likely structural → engineer.',
  extends: 'furnished',
  ops: [
    update.wall('w-dorm2-salon-3', { b: [7.97, 1.89] }), // keep the stub next to the pillar
    update.opening('door-dorm2', { opensInto: 'salon' }),
    remove.furniture('dorm2-bed', 'dorm2-nightstand-n', 'dorm2-nightstand-s', 'dorm2-dresser', 'wardrobe-dorm2'),
    remove.room('dorm2'),
    update.room('salon', {
      name: 'Salón XL',
      polygon: [[4.84, 0.595], [7.535, 0.595], [7.535, 1.89], [8.105, 1.89], [8.105, 1.515], [13.945, 1.515], [13.945, 5.38], [4.84, 5.38]],
    }),
    // Dining moves into the old bedroom
    update.furniture('salon-dining-table', { pos: [6.3, 3.0] }),
    update.furniture('salon-chair-w1', { pos: [5.72, 2.6] }),
    update.furniture('salon-chair-w2', { pos: [5.72, 3.4] }),
    update.furniture('salon-chair-e1', { pos: [6.88, 2.6] }),
    update.furniture('salon-chair-e2', { pos: [6.88, 3.4] }),
    update.furniture('salon-bookshelf', { pos: [5.015, 3.9] }),
    add.furniture(
      { id: 'salon-desk', type: 'desk', pos: [6.3, 0.9], size: [1.4, 0.6, 0.75] },
      { id: 'salon-desk-chair', type: 'officeChair', pos: [6.3, 1.35], rot: 180 },
      { id: 'salon-armchair', type: 'armchair', pos: [9.0, 2.3] },
    ),
  ],
});
