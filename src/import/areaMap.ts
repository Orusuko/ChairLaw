import { AREAS } from "../areas";

/**
 * Mapeo de nombres de área en el PDF → id de área en el catálogo de Cine.
 * Claves en mayúsculas sin espacios extra.
 */
const AREA_MAP: Record<string, string> = {
  COCINA: "COCINA",
  COMANDEROS: "COMANDEROS",
  CORREDORES: "CORREDORES",
  DULCERIA: "DULCERIA",
  DULCERÍA: "DULCERIA",
  TAQUILLA: "TAQUILLA",
  ARQUILLAS: "ARQUILLAS",
  BAÑOS: "BAÑOS",
  BANOS: "BAÑOS",
  "LIMPIEZA PROFUNDA": "LIMPIEZA PROFUNDA",
  SALAS: "SALAS",
  // "Limpieza entre funciones" en el PDF = área SALAS en el sistema
  "LIMPIEZA ENTRE FUNCIONES": "SALAS",
  "LIMPIEZA ENTRE  FUNCIONES": "SALAS",
  "LIMPIEZA ENTRE": "SALAS",
  // "Apoyo a otras áreas" en el PDF = área APOYO en el sistema
  "APOYO A OTRAS AREAS": "APOYO",
  "APOYO OTRAS AREAS": "APOYO",
  APOYO: "APOYO",
};

/** Mayúsculas, sin acentos (conserva Ñ) y espacios colapsados. */
export function normalizeAreaText(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/Ñ/g, "\u0000")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0000/g, "Ñ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Apoyo a otras áreas" (completo o partido en varias líneas). */
export function isApoyoHeader(raw: string): boolean {
  return /^APOYO(?: A)?(?: OTRAS)?(?: AREAS)?$/.test(normalizeAreaText(raw));
}

/**
 * Mapea el nombre de área del PDF al catálogo de Cine.
 * Retorna null si no hay coincidencia.
 */
export function mapArea(raw: string): string | null {
  const key = normalizeAreaText(raw);
  if (!key) return null;
  if (AREA_MAP[key]) return AREA_MAP[key];
  if (isApoyoHeader(key)) return "APOYO";

  // Coincidencia parcial: buscar si alguna clave empieza con la cadena
  for (const [k, v] of Object.entries(AREA_MAP)) {
    if (k.startsWith(key) || key.startsWith(k)) return v;
  }

  // Intento directo contra el catálogo
  const canonical = (AREAS as readonly string[]).find(
    (a) => a === key || a.replace(/\s+/g, " ") === key,
  );
  return canonical ?? null;
}
