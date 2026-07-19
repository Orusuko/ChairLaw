export type BreakType = 'silla1' | 'break' | 'silla2';
export type ScheduleMode = 'individual' | 'mass';

export interface Employee {
  id: string;
  name: string;
  entry: string;   // "HH:MM" (vacío si needsHours)
  exit: string;    // "HH:MM" (vacío si needsHours)
  offset: number;  // minutos de retraso manual (-60 a +120)
  area?: string;   // obligatorio en modo masivo
  /** Override manual de inicio (minutos desde medianoche) por tipo de break. null = usar algoritmo */
  breakOverrides?: Partial<Record<BreakType, number>>;
  /** ID externo del sistema VIP (PS + fecha). Presente solo en empleados importados. */
  externalId?: string;
  /** Precargado desde CinemaQuote: falta capturar entrada/salida. */
  needsHours?: boolean;
}

export interface BreakSlot {
  type: BreakType;
  start: number;    // minutos desde medianoche
  end: number;
  duration: number;
  conflict: boolean;
  /** True si la posición viene de un override manual, no del algoritmo */
  isOverride?: boolean;
  /** True si este break se solapa con el mismo tipo de break de otro empleado (mismo área en modo masivo) */
  overlap?: boolean;
}

export interface ScheduledEmployee extends Employee {
  breaks: BreakSlot[];
  shiftHours: number;
  hasConflict: boolean;
  /** True si al menos un break tiene overlap con otro empleado */
  hasOverlap?: boolean;
}

export const BREAK_LABEL: Record<BreakType, string> = {
  silla1: 'Silla 1',
  break:  'Break',
  silla2: 'Silla 2',
};

export const BREAK_COLORS: Record<BreakType, string> = {
  silla1: 'var(--break-s1)',
  break:  'var(--break-br)',
  silla2: 'var(--break-s2)',
};
