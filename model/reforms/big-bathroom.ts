import { add, defineReform, remove, update } from '../../src/core/reform';

// Merge aseo + baño into one large family bathroom.
export default defineReform({
  title: 'Baño grande unificado',
  description: 'Remove the aseo/baño partition: one ~9 m² bathroom with double vanity, walk-in shower and bathtub. 4 bedrooms, but only one WC.',
  extends: 'furnished',
  ops: [
    remove.opening('door-aseo'),
    update.wall('w-baths-mid', { a: [4.15, 10.32] }), // keep only the stub between the two facade walls
    remove.furniture('bano-sink', 'bano-toilet', 'aseo-sink', 'aseo-shower'),
    remove.room('aseo', 'bano'),
    add.room({
      id: 'bano', name: 'Baño grande', type: 'bathroom',
      polygon: [[2.98, 7.11], [5.84, 7.11], [5.84, 10.26], [4.21, 10.26], [4.21, 10.66], [2.98, 10.66]],
    }),
    add.furniture(
      { id: 'bath-vanity', type: 'bathroomSink', pos: [3.7, 7.36], size: [1.3, 0.5, 0.85], label: 'Lavabo doble' },
      { id: 'bath-toilet', type: 'toilet', pos: [3.305, 8.7], rot: 270 },
      { id: 'bath-shower', type: 'showerTray', pos: [3.535, 10.06], size: [1.1, 1.2, 0.05] },
    ),
  ],
});
