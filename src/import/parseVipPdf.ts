/**
 * Dispatcher: elige el parser correcto según el tipo de PDF VIP.
 * - Horario Diario → parseVipDailyFragments
 * - Horario semanal (columnas por fecha + PS) → parseVipFragments
 */

import type { ParseResult } from './types';
import type { PdfFragment } from './extractPdfText';
import { isDailyHorario, parseVipDailyFragments } from './parseVipDailyFragments';
import { parseVipFragments } from './parseVipFragments';

export function parseVipPdf(fragments: PdfFragment[]): ParseResult {
  if (isDailyHorario(fragments)) {
    return parseVipDailyFragments(fragments);
  }
  return parseVipFragments(fragments);
}
