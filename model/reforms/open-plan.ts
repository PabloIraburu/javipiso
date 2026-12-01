import { add, defineReform, remove, update } from '../../src/core/reform';

// Builds on open-kitchen: also open the salon to the corridor and the entrance.
export default defineReform({
  title: 'Planta abierta total',
  description: 'On top of the open kitchen: remove salon/corridor and hall partitions so entrance, salon, corridor end and kitchen read as one space. 4 bedrooms.',
  extends: 'open-kitchen',
  ops: [
    remove.opening('door-salon', 'door-salon-hall'),
    remove.wall('w-corridor-north-4', 'w-corridor-north-5'),
    remove.wall('w-hall-east'),
    remove.room('entrada'),
    update.opening('door-entry', { opensInto: 'salon' }),
    update.room('pasillo', { polygon: [[2.99, 5.5], [8.1, 5.5], [8.1, 6.51], [5.86, 6.51], [5.86, 6.99], [2.99, 6.99]] }),
    update.room('salon', {
      name: 'Salón-recibidor abierto',
      polygon: [[8.105, 1.515], [13.945, 1.515], [13.945, 8.535], [11.47, 8.535], [11.47, 6.51], [8.105, 6.51]],
    }),
    add.furniture({ id: 'entry-console', type: 'dresser', pos: [13.695, 7.2], rot: 90, size: [1.0, 0.5, 0.8], label: 'Recibidor' }),
  ],
});
