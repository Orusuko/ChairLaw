import type { Employee } from '../types';
import { normalizeArea } from '../areas';

/** Misma clave que CinemaQuote (`frontend/src/lib/cineHorarios.ts`). */
export const CINEMQUOTE_SEED_KEY = 'cinemaquote_cine_seed_v1';

export interface CinemaQuoteSeedEmpleado {
  numero: string;
  nombre: string;
  area: string;
}

export interface CinemaQuoteSeed {
  source: 'cinemaquote';
  version: 1;
  fecha: string;
  area: string;
  empleados: CinemaQuoteSeedEmpleado[];
}

function decodeUtf8Base64(b64url: string): string {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function parseSeedJson(raw: string): CinemaQuoteSeed | null {
  try {
    const data = JSON.parse(raw) as CinemaQuoteSeed;
    if (data?.source !== 'cinemaquote' || data.version !== 1) return null;
    if (!Array.isArray(data.empleados) || data.empleados.length === 0) return null;
    return data;
  } catch {
    return null;
  }
}

/** Lee seed desde hash `#cq_seed=` o localStorage; limpia ambos tras leer. */
export function consumirSeedCinemaQuote(): CinemaQuoteSeed | null {
  let raw: string | null = null;

  const hash = window.location.hash;
  const m = hash.match(/[#&]cq_seed=([^&]+)/);
  if (m?.[1]) {
    try {
      raw = decodeUtf8Base64(decodeURIComponent(m[1]));
    } catch {
      raw = null;
    }
    /* Quitar el seed del hash sin recargar */
    const limpio = hash
      .replace(/#?cq_seed=[^&]+&?/, '#')
      .replace(/#$/, '')
      .replace(/#&/, '#');
    history.replaceState(null, '', `${window.location.pathname}${window.location.search}${limpio === '#' ? '' : limpio}`);
  }

  if (!raw) {
    try {
      raw = localStorage.getItem(CINEMQUOTE_SEED_KEY);
      localStorage.removeItem(CINEMQUOTE_SEED_KEY);
    } catch {
      raw = null;
    }
  } else {
    try {
      localStorage.removeItem(CINEMQUOTE_SEED_KEY);
    } catch {
      /* ignore */
    }
  }

  return raw ? parseSeedJson(raw) : null;
}

/** Empleados sin horas válidas: el admin las completa en Cine. */
export function seedToEmployees(seed: CinemaQuoteSeed): Employee[] {
  return seed.empleados.map(e => ({
    id: crypto.randomUUID(),
    name: e.nombre.trim(),
    entry: '',
    exit: '',
    offset: 0,
    area: normalizeArea(e.area || seed.area),
    needsHours: true,
    externalId: e.numero ? `cq-${e.numero}` : undefined,
    breakOverrides: {},
  }));
}
