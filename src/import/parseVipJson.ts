/**
 * Valida y normaliza un objeto JSON que pretende ser VipHorario v1.
 * Útil cuando el usuario pega/sube el JSON generado por el CLI.
 */

import type { VipHorario, ParseResult } from './types';
import { mapArea } from './areaMap';

export function parseVipJson(raw: unknown): ParseResult {
  if (typeof raw !== 'object' || raw === null) {
    return { ok: false, error: 'El JSON no es un objeto válido.' };
  }

  const obj = raw as Record<string, unknown>;

  if (obj['type'] !== 'vip_horario') {
    return { ok: false, error: 'El JSON no tiene type "vip_horario".' };
  }
  if (obj['version'] !== 1) {
    return { ok: false, error: `Versión de JSON no soportada: ${obj['version']}` };
  }

  if (!Array.isArray(obj['shifts'])) {
    return { ok: false, error: 'El JSON no contiene el array "shifts".' };
  }

  // Normalizar áreas en cada shift
  const shifts = (obj['shifts'] as Record<string, unknown>[]).map(s => {
    const areaRaw = String(s['area_raw'] ?? s['area'] ?? '');
    const area    = mapArea(areaRaw) ?? String(s['area'] ?? 'APOYO');
    return { ...s, area_raw: areaRaw, area } as VipHorario['shifts'][number];
  });

  const horario: VipHorario = {
    type:           'vip_horario',
    version:        1,
    location_code:  String(obj['location_code'] ?? ''),
    location_name:  String(obj['location_name'] ?? 'C. VIP'),
    week:           Number(obj['week'] ?? 0),
    period_start:   String(obj['period_start'] ?? ''),
    period_end:     String(obj['period_end'] ?? ''),
    generated_at:   String(obj['generated_at'] ?? new Date().toISOString()),
    dates:          Array.isArray(obj['dates']) ? (obj['dates'] as string[]) : [],
    shifts,
    warnings:       Array.isArray(obj['warnings']) ? (obj['warnings'] as VipHorario['warnings']) : [],
  };

  return { ok: true, horario };
}
