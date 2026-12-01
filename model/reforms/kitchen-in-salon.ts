import { add, defineReform, remove, update } from '../../src/core/reform';

// Move the kitchen into the living room; the old kitchen becomes an office / guest room.
export default defineReform({
  title: 'Cocina en el salón + despacho',
  description: 'Kitchen run along the salon west wall with an island facing the sofa. Old kitchen becomes office/guest room (5 rooms usable as bedrooms).',
  extends: 'furnished',
  ops: [
    remove.furniture(
      'kitchen-counter-east', 'kitchen-sink', 'kitchen-counter-corner', 'kitchen-cooktop', 'kitchen-counter-south', 'kitchen-fridge',
      'kitchen-table', 'kitchen-chair-1', 'kitchen-chair-2',
      'salon-dining-table', 'salon-chair-w1', 'salon-chair-w2', 'salon-chair-e1', 'salon-chair-e2', 'salon-bookshelf',
    ),
    update.room('salon', { name: 'Salón-cocina' }),
    update.room('cocina', { name: 'Despacho / invitados', type: 'office' }),

    // Kitchen run against the salon west wall (front faces east)
    add.furniture(
      { id: 'sk-fridge', type: 'fridge', pos: [8.43, 1.85], rot: 270 },
      { id: 'sk-tall', type: 'tallUnit', pos: [8.405, 2.45], rot: 270 },
      { id: 'sk-counter', type: 'counter', pos: [8.405, 3.05], rot: 270 },
      { id: 'sk-sink', type: 'counterSink', pos: [8.405, 3.75], rot: 270 },
      { id: 'sk-cooktop', type: 'counterCooktop', pos: [8.405, 4.45], rot: 270 },
      { id: 'sk-dishwasher', type: 'dishwasher', pos: [8.405, 5.05], rot: 270 },
      { id: 'sk-upper', type: 'upperCabinet', pos: [8.28, 3.75], rot: 270, size: [2.0, 0.35, 0.7] },
      { id: 'sk-island', type: 'island', pos: [9.95, 3.3], rot: 90 },
      { id: 'sk-stool-1', type: 'stool', pos: [10.6, 2.8] },
      { id: 'sk-stool-2', type: 'stool', pos: [10.6, 3.3] },
      { id: 'sk-stool-3', type: 'stool', pos: [10.6, 3.8] },
    ),
    // Old kitchen → office / guest room
    add.furniture(
      { id: 'office-desk', type: 'desk', pos: [10.5, 12.055], rot: 180, size: [1.4, 0.6, 0.75] },
      { id: 'office-chair', type: 'officeChair', pos: [10.5, 11.5] },
      { id: 'office-bed', type: 'bedSingle', pos: [11.125, 10.3], rot: 90 },
      { id: 'office-wardrobe', type: 'wardrobe', pos: [9.34, 9.3], rot: 270, size: [1.2, 0.6, 2.3] },
    ),
  ],
});
