import { add, defineReform, remove, update } from '../../src/core/reform';

// Distribuidor becomes a laundry + pantry on the way into the kitchen.
export default defineReform({
  title: 'Lavadero-despensa',
  description: 'Distribuidor closet becomes a laundry/pantry room (washer, dryer, utility sink, tall pantry). Washer leaves the balcony, which becomes a small terrace.',
  extends: 'furnished',
  ops: [
    remove.furniture('wardrobe-distribuidor', 'balcon2-washer'),
    update.room('distribuidor', { name: 'Lavadero-despensa', type: 'storage' }),
    add.furniture(
      { id: 'laundry-washer', type: 'washingMachine', pos: [9.24, 7.0], rot: 270 },
      { id: 'laundry-dryer', type: 'washingMachine', pos: [9.24, 7.6], rot: 270, label: 'Secadora' },
      { id: 'laundry-tall', type: 'tallUnit', pos: [11.13, 7.02], rot: 90, size: [0.8, 0.6, 2.1], label: 'Despensa' },
      { id: 'laundry-sink', type: 'counterSink', pos: [11.13, 7.77], rot: 90, size: [0.7, 0.6, 0.9], label: 'Pila' },
      { id: 'laundry-counter', type: 'counter', pos: [11.13, 8.33], rot: 90, size: [0.4, 0.6, 0.9] },
      { id: 'balcon2-plant-1', type: 'plant', pos: [8.38, 12.75] },
      { id: 'balcon2-plant-2', type: 'plant', pos: [8.38, 13.3] },
      { id: 'balcon2-chair', type: 'chair', pos: [8.4, 12.2], rot: 270 },
    ),
  ],
});
