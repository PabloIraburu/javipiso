import { add, defineReform, remove, update } from '../../src/core/reform';

// Dormitorio 3 becomes the main suite; the aseo is only reachable from it.
export default defineReform({
  title: 'Suite con baño (dorm 3 + aseo)',
  description: 'Close the aseo door to the corridor and open it from dormitorio 3 instead: private en-suite bathroom. 4 bedrooms, family uses the main bathroom.',
  extends: 'furnished',
  ops: [
    remove.opening('door-aseo'),
    add.opening({ id: 'door-suite-bath', wall: 'w-dorm3-east-3', kind: 'door', offset: 0.45, width: 0.7, hinge: 'start', opensInto: 'aseo' }),
    update.room('dorm3', { name: 'Suite principal' }),
    update.room('aseo', { name: 'Baño en suite' }),
  ],
});
