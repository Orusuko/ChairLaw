import { describe, expect, it } from 'vitest';
import {
  shiftBounds,
  timeToMin,
  leySillaMinutes,
  getDurations,
  generateSchedule,
  generateMassSchedule,
  applyScheduleWithOverrides,
  wouldBreakOverlap,
  annotateOverlaps,
  getLegalWindow,
} from '../algorithm';
import type { Employee, ScheduledEmployee } from '../types';
import { COCINA_11, COCINA_EVENING, COCINA_MORNING } from './fixtures/cocina';

describe('shiftBounds', () => {
  it('turno normal mismo día', () => {
    const [em, xm, h] = shiftBounds('08:30', '16:30');
    expect(em).toBe(timeToMin('08:30'));
    expect(xm).toBe(timeToMin('16:30'));
    expect(h).toBe(8);
  });

  it('turno que cruza medianoche (xm < em → +1440)', () => {
    const [em, xm, h] = shiftBounds('22:00', '06:00');
    expect(em).toBe(timeToMin('22:00'));
    expect(xm).toBe(timeToMin('06:00') + 1440);
    expect(h).toBe(8);
  });
});

describe('leySillaMinutes / getDurations', () => {
  it('< 5:00 h → sin ley silla', () => {
    expect(leySillaMinutes(299)).toBeNull();
    expect(getDurations(299)).toBeNull();
  });

  it('exactamente 5:00 h → 10 min silla, sin break', () => {
    expect(leySillaMinutes(300)).toBe(10);
    expect(getDurations(300)).toEqual({ s1: 10, br: null, s2: 10 });
  });

  it('5:01 – 6:00 h → 12 min silla', () => {
    expect(leySillaMinutes(301)).toBe(12);
    expect(leySillaMinutes(360)).toBe(12);
    expect(getDurations(360)).toEqual({ s1: 12, br: 20, s2: 12 });
  });

  it('≥ 6:01 h → 15 min silla', () => {
    expect(leySillaMinutes(361)).toBe(15);
    expect(getDurations(361)?.s1).toBe(15);
  });

  it('break: ≥6h → 20 min; ≥7h → 30 min', () => {
    expect(getDurations(360)?.br).toBe(20); // 6:00
    expect(getDurations(420)?.br).toBe(30); // 7:00
    expect(getDurations(480)?.br).toBe(30); // 8:00
  });
});

describe('generateSchedule — semántica conflict / overlap', () => {
  it('regresión: slot null pero dentro del turno NO marca conflict (sí puede overlap)', () => {
    // 6 vespertinos saturan Silla2 → findSlot null, pero breaks caben en 16:30–23:30
    const scheduled = generateSchedule(COCINA_EVENING);
    const conflicts = scheduled.filter(e => e.hasConflict);
    const withOverlap = scheduled.filter(e =>
      e.breaks.some(b => b.overlap) || e.hasOverlap,
    );

    expect(conflicts).toHaveLength(0);
    // Si alguien vuelve a poner conflict=true cuando slot===null, esto falla
    for (const emp of scheduled) {
      for (const brk of emp.breaks) {
        if (brk.conflict) {
          expect(brk.end).toBeGreaterThan(timeToMin(emp.exit));
        }
      }
    }
    expect(withOverlap.length).toBeGreaterThan(0);
  });

  it('un solo empleado 8h no tiene conflict ni overlap', () => {
    const [emp] = generateSchedule([COCINA_MORNING[0]]);
    expect(emp.hasConflict).toBe(false);
    expect(emp.breaks.some(b => b.conflict || b.overlap)).toBe(false);
    expect(emp.breaks.find(b => b.type === 'break')?.duration).toBe(30);
    expect(emp.breaks.find(b => b.type === 'silla1')?.duration).toBe(15);
  });
});

describe('generateMassSchedule — olas Cocina 11', () => {
  it('5 matutinos + 6 vespertinos → 0 hasConflict', () => {
    const scheduled = generateMassSchedule(COCINA_11);
    expect(scheduled).toHaveLength(11);
    expect(scheduled.filter(e => e.hasConflict)).toHaveLength(0);
  });

  it('matutinos y vespertinos no compiten (olas distintas): Silla1 vespertina no empieza en cola matutina', () => {
    const scheduled = generateMassSchedule(COCINA_11);
    const morningIds = new Set(COCINA_MORNING.map(e => e.id));
    const evening = scheduled.filter(e => !morningIds.has(e.id));
    const morning = scheduled.filter(e => morningIds.has(e.id));

    const lastMorningS1 = Math.max(
      ...morning.map(e => e.breaks.find(b => b.type === 'silla1')?.end ?? 0),
    );
    const firstEveningS1 = Math.min(
      ...evening.map(e => e.breaks.find(b => b.type === 'silla1')?.start ?? Infinity),
    );

    // Vespertinos empiezan Silla1 ~17:45 (16:30+75), no encadenados tras matutinos ~11:00
    expect(firstEveningS1).toBeGreaterThanOrEqual(timeToMin('16:30') + 75);
    expect(lastMorningS1).toBeLessThan(timeToMin('16:30'));
  });
});

describe('wouldBreakOverlap / annotateOverlaps (mass)', () => {
  it('solo detecta solape del mismo tipo en la misma área', () => {
    const a: ScheduledEmployee = {
      id: 'a', name: 'A', entry: '08:30', exit: '16:30', offset: 0, area: 'COCINA',
      shiftHours: 8, hasConflict: false,
      breaks: [{ type: 'silla1', start: 600, end: 615, duration: 15, conflict: false }],
    };
    const b: ScheduledEmployee = {
      id: 'b', name: 'B', entry: '08:30', exit: '16:30', offset: 0, area: 'COCINA',
      shiftHours: 8, hasConflict: false,
      breaks: [{ type: 'silla1', start: 605, end: 620, duration: 15, conflict: false }],
    };
    const otherArea: ScheduledEmployee = {
      id: 'c', name: 'C', entry: '08:30', exit: '16:30', offset: 0, area: 'TAQUILLA',
      shiftHours: 8, hasConflict: false,
      breaks: [{ type: 'silla1', start: 600, end: 615, duration: 15, conflict: false }],
    };

    expect(wouldBreakOverlap([a, b], 'mass', 'b', 'silla1', 605, 15)).toBe(true);
    expect(wouldBreakOverlap([a, otherArea], 'mass', 'c', 'silla1', 600, 15)).toBe(false);

    const annotated = annotateOverlaps([a, b], 'mass');
    expect(annotated.every(e => e.hasOverlap)).toBe(true);
    expect(annotated.every(e => e.breaks[0].overlap)).toBe(true);
  });
});

describe('applyScheduleWithOverrides', () => {
  it('override dentro del turno no marca conflict', () => {
    const base = generateSchedule([COCINA_MORNING[0]])[0];
    const s1 = base.breaks.find(b => b.type === 'silla1')!;
    const emp: Employee = {
      ...COCINA_MORNING[0],
      breakOverrides: { silla1: s1.start + 10 },
    };
    const [out] = applyScheduleWithOverrides([emp]);
    const ovr = out.breaks.find(b => b.type === 'silla1')!;
    expect(ovr.isOverride).toBe(true);
    expect(ovr.conflict).toBe(false);
    expect(out.hasConflict).toBe(false);
  });

  it('override que termina después de la salida marca conflict', () => {
    const exitMin = timeToMin('16:30');
    const emp: Employee = {
      ...COCINA_MORNING[0],
      breakOverrides: { silla2: exitMin - 5 }, // 15 min silla → termina 10 min después de salida
    };
    const [out] = applyScheduleWithOverrides([emp]);
    const s2 = out.breaks.find(b => b.type === 'silla2')!;
    expect(s2.conflict).toBe(true);
    expect(out.hasConflict).toBe(true);
  });
});

describe('getLegalWindow (drops timeline)', () => {
  it('silla1 no puede empezar antes de entry+75', () => {
    const em = timeToMin('08:30');
    const xm = timeToMin('16:30');
    const { earliest, latest } = getLegalWindow(em, xm, 'silla1', 0, 0, 15);
    expect(earliest).toBe(em + 75);
    expect(latest).toBe(xm - 15);
  });

  it('posición dentro de ventana es válida; fuera no', () => {
    const em = timeToMin('16:30');
    const xm = timeToMin('23:30');
    const s1End = em + 75 + 15;
    const brEnd = s1End + 30;
    const win = getLegalWindow(em, xm, 'silla2', s1End, brEnd, 15);
    const inWindow = (start: number) =>
      start >= win.earliest && start + 15 <= xm && start <= win.latest;

    expect(inWindow(win.earliest)).toBe(true);
    expect(inWindow(win.latest)).toBe(true);
    expect(inWindow(em)).toBe(false);
    expect(inWindow(xm - 10)).toBe(false);
  });
});
