/**
 * Convierte shifts de VipHorario a objetos Employee del sistema.
 * Filtra por fecha objetivo; si no se especifica, usa el primer día del horario.
 */

import type { Employee } from '../types';
import type { VipHorario, ImportResult, ImportWarning } from './types';

/** Genera un id determinístico desde PS + fecha */
function makeId(ps: string, fecha: string): string {
  return `vip_${ps}_${fecha.replace(/-/g, '')}`;
}

/**
 * Mapea los shifts de un VipHorario a empleados para la fecha indicada.
 * Si `fecha` es undefined, usa el primer día del periodo.
 *
 * @param horario       VipHorario parseado
 * @param fecha         YYYY-MM-DD a importar
 * @param existing      Lista de Employee ya en el estado (para detectar duplicados)
 * @param allowedAreas  Si se especifica, solo se importan empleados con esas áreas
 * @returns             { employees, result }
 */
export function mapToEmployees(
  horario: VipHorario,
  fecha: string | undefined,
  existing: readonly Employee[],
  allowedAreas?: string[],
): { employees: Employee[]; result: ImportResult } {
  const targetDate = fecha ?? horario.dates[0] ?? '';

  let shiftsForDate = horario.shifts.filter(s => s.fecha === targetDate);

  if (allowedAreas && allowedAreas.length > 0) {
    shiftsForDate = shiftsForDate.filter(s => allowedAreas.includes(s.area));
  }

  const warnings: ImportWarning[] = [...horario.warnings];
  let imported = 0;
  let skipped  = 0;

  // P2: avisar si un área tiene ≥6 empleados con la misma hora de entrada
  const byAreaEntry = new Map<string, number>();
  for (const s of shiftsForDate) {
    const key = `${s.area}|${s.entry}`;
    byAreaEntry.set(key, (byAreaEntry.get(key) ?? 0) + 1);
  }
  for (const [key, count] of byAreaEntry) {
    if (count < 6) continue;
    const [area, entry] = key.split('|');
    warnings.push({
      ps: '—',
      fecha: targetDate,
      message: `${area}: ${count} empleados a las ${entry} — puede haber solapes.`,
    });
  }

  const employees: Employee[] = [];

  for (const shift of shiftsForDate) {
    const extId = makeId(shift.ps, shift.fecha);

    // Saltar si ya existe
    const duplicate = existing.find(e => (e as Employee & { externalId?: string }).externalId === extId);
    if (duplicate) {
      skipped++;
      warnings.push({
        ps:      shift.ps,
        fecha:   shift.fecha,
        message: `Empleado PS ${shift.ps} ya importado, se omitió.`,
      });
      continue;
    }

    if (!shift.entry || !shift.exit) {
      warnings.push({
        ps:      shift.ps,
        fecha:   shift.fecha,
        message: `Sin horario definido para ${shift.ps} el ${shift.fecha}.`,
      });
      skipped++;
      continue;
    }

    const emp: Employee & { externalId?: string } = {
      id:         extId,
      name:       shift.nombre,
      entry:      shift.entry,
      exit:       shift.exit,
      offset:     0,
      area:       shift.area || 'APOYO',
      externalId: extId,
    };

    employees.push(emp);
    imported++;
  }

  return {
    employees,
    result: { imported, skipped, warnings },
  };
}
