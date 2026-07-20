import type { Employee, BreakSlot, BreakType, ScheduledEmployee, ScheduleMode } from './types';
import { normalizeArea } from './areas';

export function timeToMin(t: string): number {
  const [h = '0', m = '0'] = t.split(':');
  return parseInt(h) * 60 + parseInt(m);
}

export function minToTime(m: number): string {
  const total = ((m % 1440) + 1440) % 1440;
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Normaliza turnos que cruzan medianoche. Si xm == em, sh = 0 (jornada inválida). */
export function shiftBounds(entry: string, exit: string): [number, number, number] {
  const em = timeToMin(entry);
  let xm = timeToMin(exit);
  if (xm < em) xm += 1440;
  return [em, xm, (xm - em) / 60];
}

/** Snappea un valor al múltiplo de `step` más cercano. */
export function snapToGrid(min: number, step = 5): number {
  return Math.round(min / step) * step;
}

/** Ventana legal de inicio para un break de tipo `type` dado un empleado. */
export function getLegalWindow(
  em: number, xm: number, type: BreakType,
  s1End: number, brEnd: number, duration: number,
): { earliest: number; latest: number } {
  switch (type) {
    case 'silla1': return { earliest: em + 75,  latest: xm - duration };
    case 'break':  return { earliest: s1End,    latest: xm - duration };
    case 'silla2': return { earliest: brEnd > s1End ? brEnd : s1End, latest: xm - duration };
  }
}

/** Minutos de Ley Silla 1 y 2 según duración del turno (misma duración para ambas). */
export function leySillaMinutes(shiftMinutes: number): number | null {
  if (shiftMinutes < 300) return null;       // < 5:00 h — sin ley silla
  if (shiftMinutes > 360) return 15;         // ≥ 6:01 h
  if (shiftMinutes > 300) return 12;         // 5:01 – 6:00 h
  return 10;                                 // exactamente 5:00 h
}

export function getDurations(shiftMinutes: number): { s1: number; br: number | null; s2: number } | null {
  const silla = leySillaMinutes(shiftMinutes);
  if (silla === null) return null;
  const shiftH = shiftMinutes / 60;
  let br: number | null = null;
  if (shiftH >= 7) br = 30;
  else if (shiftH >= 6) br = 20;
  return { s1: silla, br, s2: silla };
}

/**
 * Slot libre más cercano a `preferred`.
 * forwardFirst=true : busca hacia adelante primero (breaks, el 2° emp queda después).
 * forwardFirst=false: busca hacia atrás primero (Silla2, el 2° emp queda antes).
 */
function findSlot(
  earliest: number, latest: number, preferred: number,
  duration: number, occupied: [number, number][],
  forwardFirst = false,
): number | null {
  const isFree = (s: number) => {
    const e = s + duration;
    return occupied.every(([os, oe]) => e <= os || s >= oe);
  };
  if (forwardFirst) {
    for (let s = preferred; s <= latest; s += 5) {
      if (isFree(s)) return s;
    }
    for (let s = preferred - 5; s >= earliest; s -= 5) {
      if (isFree(s)) return s;
    }
  } else {
    for (let s = preferred; s >= earliest; s -= 5) {
      if (isFree(s)) return s;
    }
    for (let s = preferred + 5; s <= latest; s += 5) {
      if (isFree(s)) return s;
    }
  }
  return null;
}

/**
 * Genera el horario de descansos en 3 fases globales:
 *
 *   Fase 1 — Ley Silla 1 para TODOS los empleados (emp1 → empN)
 *   Fase 2 — Break        para todos con jornada >= 6 h (emp1 → empN)
 *   Fase 3 — Ley Silla 2  por ventana legal ~75 min antes de salida, sin cola global
 */
export function generateSchedule(employees: Employee[]): ScheduledEmployee[] {
  const sorted = [...employees].sort((a, b) => timeToMin(a.entry) - timeToMin(b.entry));
  const n = sorted.length;

  const breaksMap: BreakSlot[][]  = Array.from({ length: n }, () => []);
  const s1Ends:    number[]       = new Array(n).fill(0);
  const brEnds:    number[]       = new Array(n).fill(0);
  const hasBreak:  boolean[]      = new Array(n).fill(false);

  const bounds     = sorted.map(e => shiftBounds(e.entry, e.exit));
  const entryMins  = bounds.map(b => b[0]);
  const exitMins   = bounds.map(b => b[1]);
  const shifts     = bounds.map(b => b[2]);
  const shiftMins  = bounds.map(b => b[1] - b[0]);
  const durs       = shiftMins.map(m => getDurations(m));

  let busy = 0;

  // ── Fase 1: Ley Silla 1 ──────────────────────────────────────────────────
  for (let i = 0; i < n; i++) {
    const d = durs[i];
    if (!d || shifts[i] <= 0) continue;
    const s1s = Math.max(entryMins[i] + 75 + (sorted[i].offset ?? 0), busy);
    const s1e = s1s + d.s1;
    breaksMap[i].push({ type: 'silla1', start: s1s, end: s1e, duration: d.s1, conflict: s1e > exitMins[i] });
    busy = s1e;
    s1Ends[i] = s1e;
  }

  // ── Fase 2: Break (solo jornadas >= 6 h) ──────────────────────────────────
  const silla1OccPh2 = new Map<number, [number, number]>();
  for (let k = 0; k < n; k++) {
    const s1 = breaksMap[k].find(b => b.type === 'silla1');
    if (s1) silla1OccPh2.set(k, [s1.start, s1.end]);
  }

  const brAssigned: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const d = durs[i];
    if (!d || shifts[i] <= 0 || d.br === null) continue;
    const brLen = d.br!;
    const occupied: [number, number][] = [...brAssigned];
    silla1OccPh2.forEach(([s1s, s1e], k) => {
      if (entryMins[k] <= entryMins[i]) occupied.push([s1s, s1e]);
    });
    const earliest  = s1Ends[i];
    const latest    = exitMins[i] - brLen;
    const mid       = entryMins[i] + Math.floor((exitMins[i] - entryMins[i]) / 2);
    const ideal     = mid - Math.floor(brLen / 2);
    const preferred = Math.max(earliest, Math.min(ideal, latest));
    const slot = findSlot(earliest, latest, preferred, brLen, occupied, true);
    const bs = slot !== null ? slot : earliest;
    const be = bs + brLen;
    // P0-A: conflict solo fuera de turno; sin slot libre pero dentro del turno → overlap (crowded)
    const conflict = be > exitMins[i];
    const crowded = slot === null && !conflict;
    breaksMap[i].push({
      type: 'break', start: bs, end: be, duration: brLen,
      conflict,
      overlap: crowded || undefined,
    });
    brEnds[i]   = be;
    hasBreak[i] = true;
    brAssigned.push([bs, be]);
  }

  // ── Fase 3: Ley Silla 2 (objetivo: ~75 min antes de salida) ──────────────
  const silla1Occ: [number, number][] = breaksMap
    .flatMap(lst => lst)
    .filter(b => b.type === 'silla1')
    .map(b => [b.start, b.end] as [number, number]);

  const breakOccByIdx = new Map<number, [number, number]>();
  for (let k = 0; k < n; k++) {
    const brk = breaksMap[k].find(b => b.type === 'break');
    if (brk) breakOccByIdx.set(k, [brk.start, brk.end]);
  }

  const s2Assigned: [number, number][] = [];
  const phase3Order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => (exitMins[a] - 75) - (exitMins[b] - 75) || b - a,
  );
  for (const i of phase3Order) {
    const d = durs[i];
    if (!d || shifts[i] <= 0) continue;
    const occupied: [number, number][] = [...silla1Occ, ...s2Assigned];
    for (const [k, brkInterval] of breakOccByIdx) {
      if (entryMins[k] <= entryMins[i]) {
        occupied.push(brkInterval);
      }
    }
    const prev      = hasBreak[i] ? brEnds[i] : s1Ends[i];
    const earliest  = prev;
    const latest    = exitMins[i] - d.s2;
    const ideal     = exitMins[i] - 75;
    const preferred = Math.max(earliest, Math.min(ideal, latest));
    const slot      = findSlot(earliest, latest, preferred, d.s2, occupied);
    // P0-A: conflict solo fuera de turno; sin slot libre pero dentro del turno → overlap (crowded)
    const s2s = slot !== null ? slot : earliest;
    const s2e = s2s + d.s2;
    const conflict = s2e > exitMins[i];
    const crowded = slot === null && !conflict;
    breaksMap[i].push({
      type: 'silla2', start: s2s, end: s2e, duration: d.s2,
      conflict,
      overlap: crowded || undefined,
    });
    s2Assigned.push([s2s, s2e]);
  }

  return sorted.map((emp, i) => ({
    ...emp,
    breaks:      breaksMap[i],
    shiftHours:  shifts[i],
    hasConflict: breaksMap[i].some(b => b.conflict),
    hasOverlap:  breaksMap[i].some(b => b.overlap),
  }));
}

/**
 * Aplica los overrides manuales de posición a una lista ya calculada.
 */
function applyOverrides(base: ScheduledEmployee[]): ScheduledEmployee[] {
  return base.map(emp => {
    const overrides = emp.breakOverrides;
    if (!overrides || Object.keys(overrides).length === 0) return emp;

    const [, exitMin] = shiftBounds(emp.entry, emp.exit);

    const breaks = emp.breaks.map(brk => {
      const overrideStart = overrides[brk.type];
      if (overrideStart === undefined) return brk;

      const newEnd = overrideStart + brk.duration;
      return {
        ...brk,
        start: overrideStart,
        end:   newEnd,
        conflict: newEnd > exitMin,
        isOverride: true,
      };
    });

    return {
      ...emp,
      breaks,
      hasConflict: breaks.some(b => b.conflict),
    };
  });
}

/**
 * Genera el horario base con `generateSchedule` y luego aplica los overrides manuales
 * de posición de break que cada empleado pueda tener en `breakOverrides`.
 */
export function applyScheduleWithOverrides(employees: Employee[]): ScheduledEmployee[] {
  return applyOverrides(generateSchedule(employees));
}

/**
 * Agrupa empleados por área y luego por **ola** (turnos que se solapan entre sí)
 * y corre `generateSchedule` por cada (área × ola).
 *
 * P0-B: Dos empleados están en olas distintas si sus turnos NO se solapan.
 * Esto evita que matutinos (08:30–16:30) y vespertinos (16:30–23:30)
 * compitan por los mismos slots, eliminando falsos conflictos de crowding.
 */
export function generateMassSchedule(employees: Employee[]): ScheduledEmployee[] {
  // Paso 1: agrupar por área normalizada
  const groups = new Map<string, Employee[]>();
  for (const emp of employees) {
    const key = normalizeArea(emp.area);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(emp);
  }

  const all: ScheduledEmployee[] = [];

  for (const group of groups.values()) {
    // Paso 2: subdividir el grupo en olas de turnos solapados
    const waves = splitIntoWaves(group);
    for (const wave of waves) {
      all.push(...generateSchedule(wave));
    }
  }

  return all.sort((a, b) =>
    (a.area ?? '').localeCompare(b.area ?? '') ||
    timeToMin(a.entry) - timeToMin(b.entry) ||
    a.name.localeCompare(b.name),
  );
}

/**
 * Divide un grupo de empleados en olas donde los turnos de cada ola
 * se solapan entre sí. Dos empleados van a la misma ola si sus turnos
 * se intersectan; si no, van a olas distintas.
 *
 * Algoritmo: para cada empleado, buscar una ola existente con la que
 * su turno se solape; si la encuentra, unirse; si no, crear ola nueva.
 */
function splitIntoWaves(employees: Employee[]): Employee[][] {
  // waveBounds[i] = [minEntry, maxExit] del merge de turnos en ola i
  const waves: Employee[][] = [];
  const waveBounds: [number, number][] = [];

  // Ordenar por entrada para agrupación estable
  const sorted = [...employees].sort((a, b) => timeToMin(a.entry) - timeToMin(b.entry));

  for (const emp of sorted) {
    const [em, xm] = shiftBounds(emp.entry, emp.exit);
    let placed = false;
    for (let w = 0; w < waves.length; w++) {
      const [wMin, wMax] = waveBounds[w];
      // Se solapan si em < wMax && xm > wMin
      if (em < wMax && xm > wMin) {
        waves[w].push(emp);
        // Extender bounds de la ola
        waveBounds[w] = [Math.min(wMin, em), Math.max(wMax, xm)];
        placed = true;
        break;
      }
    }
    if (!placed) {
      waves.push([emp]);
      waveBounds.push([em, xm]);
    }
  }

  return waves;
}

/**
 * Versión masiva con overrides aplicados.
 */
export function applyScheduleWithOverridesMass(employees: Employee[]): ScheduledEmployee[] {
  return applyOverrides(generateMassSchedule(employees));
}

function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && aEnd > bStart;
}

/**
 * Indica si colocar un break en `newStart` solaparía con otro empleado
 * del mismo tipo (misma área en modo masivo). Usado en drag y annotateOverlaps.
 */
export function wouldBreakOverlap(
  scheduled: ScheduledEmployee[],
  mode: ScheduleMode,
  empId: string,
  type: BreakType,
  newStart: number,
  duration: number,
): boolean {
  const emp = scheduled.find(e => e.id === empId);
  if (!emp) return false;
  const newEnd = newStart + duration;

  return scheduled.some(peer => {
    if (peer.id === empId) return false;
    if (mode === 'mass' && normalizeArea(peer.area) !== normalizeArea(emp.area)) return false;
    return peer.breaks.some(pb =>
      pb.type === type &&
      intervalsOverlap(newStart, newEnd, pb.start, pb.end),
    );
  });
}

/**
 * Marca los breaks que se solapan temporalmente con el mismo tipo de break
 * de otro empleado. En modo masivo, solo compara dentro de la misma área.
 * Se invoca post-overrides para detectar solapamientos introducidos manualmente.
 */
export function annotateOverlaps(
  scheduled: ScheduledEmployee[],
  mode: ScheduleMode,
): ScheduledEmployee[] {
  return scheduled.map(emp => {
    let changed = false;
    const breaks = emp.breaks.map(brk => {
      const peerOverlap = wouldBreakOverlap(
        scheduled, mode, emp.id, brk.type, brk.start, brk.duration,
      );
      if (!peerOverlap) return brk;
      if (brk.overlap) return brk;
      changed = true;
      return { ...brk, overlap: true };
    });

    const hasOverlap = breaks.some(b => b.overlap) || !!emp.hasOverlap;
    if (!changed && hasOverlap === !!emp.hasOverlap) return emp;
    return { ...emp, breaks, hasOverlap };
  });
}

/**
 * Punto de entrada unificado según el modo.
 */
function hasValidShift(emp: Employee): boolean {
  if (emp.needsHours) return false;
  if (!emp.entry || !emp.exit) return false;
  const [, , hours] = shiftBounds(emp.entry, emp.exit);
  return hours > 0;
}

export function applySchedule(
  employees: Employee[],
  mode: ScheduleMode,
): ScheduledEmployee[] {
  const listos = employees.filter(hasValidShift);
  const pendientes = employees.filter(e => !hasValidShift(e));

  const base = mode === 'mass'
    ? applyScheduleWithOverridesMass(listos)
    : applyScheduleWithOverrides(listos);

  const porId = new Map(base.map(e => [e.id, e]));
  const pendientesProg: ScheduledEmployee[] = pendientes.map(e => ({
    ...e,
    breaks: [],
    shiftHours: 0,
    hasConflict: false,
  }));

  /* Conservar orden original de la lista */
  const merged = employees.map(e => porId.get(e.id) ?? pendientesProg.find(p => p.id === e.id)!);
  return annotateOverlaps(merged.filter(Boolean), mode);
}
