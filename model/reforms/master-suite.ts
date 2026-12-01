import { add, defineReform, remove, update } from '../../src/core/reform';

// Merge dormitorios 1+2 into a master suite with its own bathroom. 3 bedrooms.
export default defineReform({
  title: 'Suite master norte (dorm 1+2)',
  description: 'Remove the dorm1/dorm2 partition: ~28 m² master suite with en-suite shower room (new plumbing), wardrobe wall and reading corner. 3 bedrooms.',
  extends: 'furnished',
  ops: [
    remove.wall('w-dorm1-dorm2'),
    remove.opening('door-dorm2'),
    update.opening('door-dorm1', { opensInto: 'suite' }),
    remove.furniture('dorm2-bed', 'dorm2-nightstand-n', 'dorm2-nightstand-s', 'wardrobe-dorm2'),
    remove.room('dorm1', 'dorm2'),

    // En-suite bathroom in the SE corner of the old dorm2
    add.wall({ id: 'w-suitebath-n', a: [5.95, 3.15], b: [7.97, 3.15], thickness: 0.1, structural: 'no' }),
    add.wall({ id: 'w-suitebath-w', a: [5.95, 3.15], b: [5.95, 5.44], thickness: 0.1, structural: 'no' }),
    add.opening({ id: 'door-suitebath', wall: 'w-suitebath-n', kind: 'slidingDoor', offset: 0.5, width: 0.7 }),
    add.room({
      id: 'suite', name: 'Suite master', type: 'bedroom',
      polygon: [[1.635, 0.595], [7.535, 0.595], [7.535, 1.89], [7.835, 1.89], [7.835, 3.1], [5.9, 3.1], [5.9, 5.38], [1.635, 5.38]],
    }),
    add.room({ id: 'suite-bath', name: 'Baño suite', type: 'bathroom', polygon: [[6.0, 3.2], [7.835, 3.2], [7.835, 5.38], [6.0, 5.38]] }),
    add.furniture(
      { id: 'suite-shower', type: 'showerTray', pos: [6.45, 4.78], rot: 270, size: [1.2, 0.9, 0.05] },
      { id: 'suite-toilet', type: 'toilet', pos: [7.45, 5.055], rot: 180 },
      { id: 'suite-sink', type: 'bathroomSink', pos: [7.61, 3.75], rot: 90, size: [0.7, 0.45, 0.85] },
      { id: 'suite-wardrobe', type: 'wardrobe', pos: [5.62, 4.45], rot: 90, size: [1.8, 0.55, 2.3] },
      { id: 'suite-armchair', type: 'armchair', pos: [5.6, 1.8], rot: 90 },
      { id: 'suite-rug', type: 'rug', pos: [4.2, 2.6], rot: 90, size: [2.4, 1.7, 0.01] },
    ),
  ],
});
