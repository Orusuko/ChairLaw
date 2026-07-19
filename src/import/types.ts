/** Tipos para importación de horarios VIP */

export interface VipShift {
  /** Número de PS del empleado (6 dígitos) */
  ps: string;
  /** Nombre completo del empleado */
  nombre: string;
  /** Fecha del turno (YYYY-MM-DD) */
  fecha: string;
  /** Hora de entrada en 24 h (HH:MM) */
  entry: string;
  /** Hora de salida en 24 h (HH:MM) */
  exit: string;
  /** Área tal como aparece en el PDF */
  area_raw: string;
  /** Área normalizada al catálogo de Cine */
  area: string;
}

export interface ImportWarning {
  ps: string;
  fecha: string;
  message: string;
}

/** JSON v1 generado por el parser / CLI */
export interface VipHorario {
  type: 'vip_horario';
  version: 1;
  location_code: string;
  location_name: string;
  week: number;
  period_start: string;
  period_end: string;
  generated_at: string;
  dates: string[];
  shifts: VipShift[];
  warnings: ImportWarning[];
}

/** Resultado de llamar a parseVipText o parseVipJson */
export interface ParseResult {
  ok: boolean;
  horario?: VipHorario;
  /** Error fatal (solo cuando ok=false) */
  error?: string;
}

/** Resultado de importEmployees */
export interface ImportResult {
  imported: number;
  skipped: number;
  warnings: ImportWarning[];
}
