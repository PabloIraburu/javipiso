import { add, defineReform, update } from '../../src/core/reform';

// Dormitorio 2 gets a walk-in closet you pass through from the corridor.
export default defineReform({
  title: 'Dormitorio 2 con vestidor',
  description: 'New partition across dormitorio 2: entry through a ~4 m² walk-in closet, bedroom behind it. 4 bedrooms.',
  extends: 'furnished',
  ops: [
    add.wall({ id: 'w-dorm2-closet', a: [4.79, 4.0], b: [7.97, 4.0], thickness: 0.1, structural: 'no' }),
    add.opening({ id: 'open-closet', wall: 'w-dorm2-closet', kind: 'opening', offset: 2.21, width: 0.8 }),
    update.room('dorm2', { polygon: [[4.84, 0.595], [7.535, 0.595], [7.535, 1.89], [7.835, 1.89], [7.835, 3.95], [4.84, 3.95]] }),
    add.room({ id: 'vestidor', name: 'Vestidor', type: 'storage', polygon: [[4.84, 4.05], [7.835, 4.05], [7.835, 5.38], [4.84, 5.38]] }),
    update.opening('door-dorm2', { opensInto: 'vestidor' }),
    add.furniture({ id: 'closet-wardrobe', type: 'wardrobe', pos: [5.45, 4.3], size: [1.2, 0.5, 2.3] }),
  ],
});
