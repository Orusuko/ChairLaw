/**
 * Punto de entrada del módulo de importación.
 * Expone las funciones que necesita el UI y los tests.
 */

export { parseVipText }      from './parseVipText';
export { parseVipJson }      from './parseVipJson';
export { parseVipFragments } from './parseVipFragments';
export { parseVipDailyFragments, isDailyHorario } from './parseVipDailyFragments';
export { parseVipPdf }       from './parseVipPdf';
export { mapToEmployees }    from './mapToEmployees';
export { amPmTo24h, parseTimeRange } from './timeParse';
export { mapArea }           from './areaMap';
export { extractLayoutTextFromPdf, extractPdfFragments } from './extractPdfText';
export type { PdfFragment }  from './extractPdfText';
export type {
  VipShift,
  VipHorario,
  ImportWarning,
  ParseResult,
  ImportResult,
} from './types';
