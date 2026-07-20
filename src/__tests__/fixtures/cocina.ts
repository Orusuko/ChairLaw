import type { Employee } from '../../types';

/** Fixture: 11 de COCINA del Horario Diario VIP (hardcoded, sin PDF). */
export const COCINA_MORNING: Employee[] = [
  { id: 'm1', name: 'RODRIGUEZ YANCI JOSE LUIS', entry: '08:30', exit: '16:30', offset: 0, area: 'COCINA' },
  { id: 'm2', name: 'GUZMAN ELIZABETH', entry: '08:30', exit: '16:30', offset: 0, area: 'COCINA' },
  { id: 'm3', name: 'BARAJAS JUAN PABLO', entry: '08:30', exit: '16:30', offset: 0, area: 'COCINA' },
  { id: 'm4', name: 'MENDOZA DAVID EUSEBIO', entry: '08:30', exit: '16:30', offset: 0, area: 'COCINA' },
  { id: 'm5', name: 'ROBLES ANGEL ALEJANDRO', entry: '08:30', exit: '16:30', offset: 0, area: 'COCINA' },
];

export const COCINA_EVENING: Employee[] = [
  { id: 'e1', name: 'RAMIREZ CARLOS DANIEL', entry: '16:30', exit: '23:30', offset: 0, area: 'COCINA' },
  { id: 'e2', name: 'DIAZ ALDO FABRICIO', entry: '16:30', exit: '23:30', offset: 0, area: 'COCINA' },
  { id: 'e3', name: 'BARAJAS GRECIA MAYRELI', entry: '16:30', exit: '23:30', offset: 0, area: 'COCINA' },
  { id: 'e4', name: 'JIMENEZ ASAEL ALEJANDRO', entry: '16:30', exit: '23:30', offset: 0, area: 'COCINA' },
  { id: 'e5', name: 'OROZCO EVELYN ANDREA', entry: '16:30', exit: '23:30', offset: 0, area: 'COCINA' },
  { id: 'e6', name: 'VAZQUEZ LARISSA FABIANA', entry: '16:30', exit: '23:30', offset: 0, area: 'COCINA' },
];

export const COCINA_11: Employee[] = [...COCINA_MORNING, ...COCINA_EVENING];
