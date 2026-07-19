/**
 * Conversión de horas AM/PM del PDF a formato 24 h (HH:MM).
 * Ejemplos de entrada: "08:30 AM", "04:30 PM", "11:30 PM"
 */

/** Convierte "hh:mm AM/PM" → "HH:MM" (24 h). Lanza si el formato no coincide. */
export function amPmTo24h(raw: string): string {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) throw new Error(`Hora inválida: "${raw}"`);
  let h = parseInt(m[1], 10);
  const min = m[2];
  const suf = m[3].toUpperCase();
  if (suf === 'AM') {
    if (h === 12) h = 0;
  } else {
    if (h !== 12) h += 12;
  }
  return `${String(h).padStart(2, '0')}:${min}`;
}

/**
 * Extrae entry y exit de una cadena tipo:
 *   "08:30 AM - 04:30 PM"  (semanal, con guion)
 *   "07:00 AM 02:00 PM"    (diario, sin guion)
 * También tolera texto pegado después (ej. "07:00 AM 02:00 PM LIMPIEZA").
 * Retorna null si no puede parsear.
 */
export function parseTimeRange(raw: string): { entry: string; exit: string } | null {
  const m = raw.trim().match(
    /(\d{1,2}:\d{2}\s*(?:AM|PM))\s*[-–]?\s+(\d{1,2}:\d{2}\s*(?:AM|PM))/i,
  );
  if (!m) return null;
  try {
    return { entry: amPmTo24h(m[1]), exit: amPmTo24h(m[2]) };
  } catch {
    return null;
  }
}
