import { add, defineReform } from '../../src/core/reform';

// Current layout with placeholder loose furniture (real furniture unknown — adjust freely).
export default defineReform({
  title: 'Actual amueblado',
  description: 'Current walls + typical furniture so other reforms have something to start from.',
  ops: [
    // Dormitorio 1
    add.furniture(
      { id: 'dorm1-bed', type: 'bedDouble', pos: [3.74, 2.6], rot: 90 },
      { id: 'dorm1-nightstand-n', type: 'nightstand', pos: [4.53, 1.6], rot: 90 },
      { id: 'dorm1-nightstand-s', type: 'nightstand', pos: [4.53, 3.6], rot: 90 },
      { id: 'dorm1-wardrobe', type: 'wardrobe', pos: [2.6, 5.08], rot: 180 },
      { id: 'dorm1-desk', type: 'desk', pos: [3.0, 0.9] },
      { id: 'dorm1-chair', type: 'officeChair', pos: [3.0, 1.35], rot: 180 },
    ),
    // Dormitorio 2
    add.furniture(
      { id: 'dorm2-bed', type: 'bedDouble', pos: [5.85, 2.6], rot: 270 },
      { id: 'dorm2-nightstand-n', type: 'nightstand', pos: [5.07, 1.6], rot: 270 },
      { id: 'dorm2-nightstand-s', type: 'nightstand', pos: [5.07, 3.6], rot: 270 },
      { id: 'dorm2-dresser', type: 'dresser', pos: [7.0, 0.85] },
    ),
    // Dormitorio 3
    add.furniture(
      { id: 'dorm3-bed', type: 'bedDouble', pos: [1.14, 8.0], rot: 270 },
      { id: 'dorm3-nightstand-n', type: 'nightstand', pos: [0.36, 7.0], rot: 270 },
      { id: 'dorm3-nightstand-s', type: 'nightstand', pos: [0.36, 9.0], rot: 270 },
      { id: 'dorm3-desk', type: 'desk', pos: [1.0, 5.97] },
      { id: 'dorm3-chair', type: 'officeChair', pos: [1.0, 6.45], rot: 180 },
    ),
    // Dormitorio 4
    add.furniture(
      { id: 'dorm4-bed', type: 'bedDouble', pos: [7.84, 8.6], rot: 90 },
      { id: 'dorm4-nightstand-n', type: 'nightstand', pos: [8.63, 7.62], rot: 90 },
      { id: 'dorm4-nightstand-s', type: 'nightstand', pos: [8.63, 9.58], rot: 90 },
      { id: 'dorm4-desk', type: 'desk', pos: [6.5, 9.95], rot: 180, size: [1.0, 0.6, 0.75] },
      { id: 'dorm4-chair', type: 'officeChair', pos: [6.42, 9.45] },
    ),
    // Salón-comedor
    add.furniture(
      { id: 'salon-sofa', type: 'sofa', pos: [11.75, 3.2], rot: 270 },
      { id: 'salon-coffee-table', type: 'coffeeTable', pos: [12.75, 3.2], rot: 270 },
      { id: 'salon-rug', type: 'rug', pos: [12.65, 3.2], rot: 90, size: [2.4, 1.8, 0.01] },
      { id: 'salon-tv', type: 'tvUnit', pos: [13.74, 3.2], rot: 90 },
      { id: 'salon-plant', type: 'plant', pos: [13.65, 1.85] },
      { id: 'salon-dining-table', type: 'diningTable', pos: [9.4, 2.9], rot: 90 },
      { id: 'salon-chair-w1', type: 'chair', pos: [8.82, 2.5], rot: 270 },
      { id: 'salon-chair-w2', type: 'chair', pos: [8.82, 3.3], rot: 270 },
      { id: 'salon-chair-e1', type: 'chair', pos: [9.98, 2.5], rot: 90 },
      { id: 'salon-chair-e2', type: 'chair', pos: [9.98, 3.3], rot: 90 },
      { id: 'salon-bookshelf', type: 'bookshelf', pos: [8.29, 4.5], rot: 270 },
    ),
    // Cocina + balcón 2
    add.furniture(
      { id: 'kitchen-table', type: 'roundTable', pos: [10.35, 10.3], size: [0.9, 0.9, 0.75] },
      { id: 'kitchen-chair-1', type: 'chair', pos: [10.35, 9.75], rot: 0 },
      { id: 'kitchen-chair-2', type: 'chair', pos: [10.35, 10.85], rot: 180 },
      { id: 'balcon2-washer', type: 'washingMachine', pos: [8.4, 13.35], rot: 180 },
    ),
  ],
});
