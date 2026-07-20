import { describe, expect, it } from 'vitest';
import { parseTimeRange, amPmTo24h } from '../import/timeParse';
import { mapArea } from '../import/areaMap';
import { mapToEmployees } from '../import/mapToEmployees';
import type { VipHorario } from '../import/types';

describe('parseTimeRange / amPmTo24h', () => {
  it('rango con guion (semanal)', () => {
    expect(parseTimeRange('08:30 AM - 04:30 PM')).toEqual({
      entry: '08:30',
      exit: '16:30',
    });
  });

  it('rango sin guion (diario)', () => {
    expect(parseTimeRange('07:00 AM 02:00 PM')).toEqual({
      entry: '07:00',
      exit: '14:00',
    });
  });

  it('tolera texto pegado después del rango', () => {
    expect(parseTimeRange('07:00 AM 02:00 PM LIMPIEZA')).toEqual({
      entry: '07:00',
      exit: '14:00',
    });
  });

  it('PM/AM edge 12', () => {
    expect(amPmTo24h('12:00 AM')).toBe('00:00');
    expect(amPmTo24h('12:00 PM')).toBe('12:00');
  });
});

describe('mapArea', () => {
  it('LIMPIEZA ENTRE FUNCIONES → SALAS', () => {
    expect(mapArea('LIMPIEZA ENTRE FUNCIONES')).toBe('SALAS');
    expect(mapArea('Limpieza entre funciones')).toBe('SALAS');
  });

  it('APOYO OTRAS AREAS → APOYO', () => {
    expect(mapArea('APOYO OTRAS AREAS')).toBe('APOYO');
    expect(mapArea('APOYO OTRAS ÁREAS')).toBe('APOYO');
  });
});

function makeHorario(shifts: VipHorario['shifts']): VipHorario {
  return {
    type: 'vip_horario',
    version: 1,
    location_code: 'SA1224',
    location_name: 'C. VIP',
    week: 29,
    period_start: '2026-07-18',
    period_end: '2026-07-18',
    generated_at: '2026-07-18T00:00:00',
    dates: ['2026-07-18'],
    shifts,
    warnings: [],
  };
}

describe('mapToEmployees', () => {
  it('filtra por allowedAreas', () => {
    const horario = makeHorario([
      {
        ps: '100001', nombre: 'A', fecha: '2026-07-18',
        entry: '08:30', exit: '16:30', area_raw: 'COCINA', area: 'COCINA',
      },
      {
        ps: '100002', nombre: 'B', fecha: '2026-07-18',
        entry: '09:00', exit: '17:00', area_raw: 'TAQUILLA', area: 'TAQUILLA',
      },
    ]);
    const { employees, result } = mapToEmployees(horario, '2026-07-18', [], ['COCINA']);
    expect(employees).toHaveLength(1);
    expect(employees[0].area).toBe('COCINA');
    expect(result.imported).toBe(1);
  });

  it('warning si ≥6 empleados con la misma entry en un área', () => {
    const shifts = Array.from({ length: 6 }, (_, i) => ({
      ps: String(200000 + i),
      nombre: `Emp ${i}`,
      fecha: '2026-07-18',
      entry: '16:30',
      exit: '23:30',
      area_raw: 'COCINA',
      area: 'COCINA',
    }));
    const horario = makeHorario(shifts);
    const { result } = mapToEmployees(horario, '2026-07-18', []);
    expect(result.imported).toBe(6);
    expect(
      result.warnings.some(w =>
        w.message.includes('COCINA') &&
        w.message.includes('6') &&
        w.message.includes('puede haber solapes'),
      ),
    ).toBe(true);
  });

  it('no warning crowding con 5 en la misma entry', () => {
    const shifts = Array.from({ length: 5 }, (_, i) => ({
      ps: String(300000 + i),
      nombre: `Emp ${i}`,
      fecha: '2026-07-18',
      entry: '08:30',
      exit: '16:30',
      area_raw: 'COCINA',
      area: 'COCINA',
    }));
    const { result } = mapToEmployees(makeHorario(shifts), '2026-07-18', []);
    expect(result.warnings.some(w => w.message.includes('puede haber solapes'))).toBe(false);
  });
});
