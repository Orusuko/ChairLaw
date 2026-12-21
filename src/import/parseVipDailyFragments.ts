/**
 * Parser de "Horario Diario" C. VIP.
 *
 * Formato distinto al semanal:
 * - Un solo día: "Día: Sabado - 2026-07-18"
 * - Secciones por área (encabezados): LIMPIEZA PROFUNDA, BAÑOS, COCINA, …
 * - Filas: Nombre | Entrada Salida | Estación | Duración | $
 * - Sin número PS (se genera un id sintético estable por nombre)
 */

import type { VipHorario, VipShift, ImportWarning } from "./types";
import type { PdfFragment } from "./extractPdfText";
import { parseTimeRange } from "./timeParse";
import { isApoyoHeader, mapArea, normalizeAreaText } from "./areaMap";

const Y_TOL = 4;

/** Encabezados de sección de área (tal como aparecen en el PDF) */
const SECTION_HEADERS = [
  "LIMPIEZA ENTRE FUNCIONES",
  "LIMPIEZA PROFUNDA",
  "COMANDEROS",
  "CORREDORES",
  "TAQUILLA",
  "ARQUILLAS",
  "DULCERIA",
  "DULCERÍA",
  "COCINA",
  "BAÑOS",
  "BANOS",
  "SALAS",
  "APOYO",
] as const;

const SKIP_LINE =
  /^(horario diario|fijos|apoyos|posmovil|nombre|horas totales|sueldo total|generado:|c\.\s*vip|día:)/i;

interface PdfLine {
  page: number;
  y: number;
  frags: PdfFragment[];
  text: string;
}

/** Agrupa por página y luego por Y — crítico: no mezclar páginas. */
function groupIntoLines(frags: PdfFragment[]): PdfLine[] {
  const byPage = new Map<number, PdfFragment[]>();
  for (const frag of frags) {
    if (!byPage.has(frag.page)) byPage.set(frag.page, []);
    byPage.get(frag.page)!.push(frag);
  }

  const lines: PdfLine[] = [];
  for (const page of [...byPage.keys()].sort((a, b) => a - b)) {
    const map = new Map<number, PdfFragment[]>();
    for (const frag of byPage.get(page)!) {
      let bucket = -1;
      for (const key of map.keys()) {
        if (Math.abs(key - frag.y) <= Y_TOL) {
          bucket = key;
          break;
        }
      }
      if (bucket === -1) {
        bucket = frag.y;
        map.set(bucket, []);
      }
      map.get(bucket)!.push(frag);
    }
    const pageLines = [...map.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([y, f]) => {
        const sorted = f.sort((a, b) => a.x - b.x);
        return {
          page,
          y,
          frags: sorted,
          text: sorted
            .map((x) => x.str)
            .join(" ")
            .trim(),
        };
      });
    lines.push(...pageLines);
  }
  return lines;
}

/** Id sintético de 6 dígitos estable a partir del nombre */
function syntheticPs(name: string): string {
  let h = 2166136261;
  const s = name.toUpperCase().replace(/\s+/g, " ").trim();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return String((h >>> 0) % 1_000_000).padStart(6, "0");
}

function matchSectionHeader(text: string): string | null {
  const upper = normalizeAreaText(text);
  if (isApoyoHeader(upper)) return "APOYO";
  for (const h of SECTION_HEADERS) {
    if (upper === normalizeAreaText(h)) return h;
  }
  return null;
}

function isEmployeeLine(text: string): boolean {
  return /\d{1,2}:\d{2}\s*(?:AM|PM)/i.test(text);
}

function extractName(line: PdfLine): string {
  // Nombre suele estar en el primer fragmento (x ≈ 36)
  const first = line.frags[0]?.str.trim() ?? "";
  if (first && !/\d{1,2}:\d{2}/.test(first) && !/^\$/.test(first)) {
    return first.replace(/\s+/g, " ").trim();
  }
  // Fallback: todo lo que está antes del primer horario
  const m = line.text.match(/^(.*?)\s+(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
  return (m?.[1] ?? line.text).replace(/\s+/g, " ").trim();
}

function extractTimeRaw(line: PdfLine): string | null {
  // Preferir el fragmento de horarios (x ≈ 200)
  for (const f of line.frags) {
    if (/\d{1,2}:\d{2}\s*(?:AM|PM)/i.test(f.str)) {
      const parsed = parseTimeRange(f.str);
      if (parsed) return f.str;
    }
  }
  // Fallback sobre la línea completa
  const m = line.text.match(
    /(\d{1,2}:\d{2}\s*(?:AM|PM)\s*[-–]?\s*\d{1,2}:\d{2}\s*(?:AM|PM))/i,
  );
  return m?.[1] ?? null;
}

/** Detecta si los fragmentos corresponden a un Horario Diario */
export function isDailyHorario(fragments: PdfFragment[]): boolean {
  const sample = fragments
    .slice(0, 80)
    .map((f) => f.str)
    .join(" ");
  return (
    /Horario\s+Diario/i.test(sample) ||
    /D[ií]a:\s*\w+\s*-\s*\d{4}-\d{2}-\d{2}/i.test(sample)
  );
}

export function parseVipDailyFragments(fragments: PdfFragment[]): {
  ok: boolean;
  horario?: VipHorario;
  error?: string;
} {
  if (fragments.length === 0) {
    return { ok: false, error: "El PDF no contiene texto reconocible." };
  }

  const lines = groupIntoLines(fragments);

  // Fecha del día
  let fecha = "";
  let locationName = "C. VIP";
  let locationCode = "";
  let week = 0;

  for (const line of lines) {
    const dayM = line.text.match(/D[ií]a:\s*\w+\s*-\s*(\d{4}-\d{2}-\d{2})/i);
    if (dayM) fecha = dayM[1];

    if (
      /C\.\s*VIP/i.test(line.text) &&
      /GALER/i.test(line.text) &&
      !/PAG\./i.test(line.text)
    ) {
      locationName = line.text.replace(/\s+/g, " ").trim();
    }

    const footM = line.text.match(
      /C\.\s*VIP[^\d]*([A-Z]{2}\d{4}).*?SEMANA\s+(\d+)/i,
    );
    if (footM) {
      locationCode = footM[1];
      week = parseInt(footM[2], 10);
    }
  }

  if (!fecha) {
    return {
      ok: false,
      error:
        'No se encontró la fecha del día (formato: "Día: Sabado - YYYY-MM-DD").',
    };
  }

  const shifts: VipShift[] = [];
  const warnings: ImportWarning[] = [];
  let currentAreaRaw = "";
  const seen = new Set<string>();

  for (const line of lines) {
    const text = line.text;
    if (!text) continue;
    if (SKIP_LINE.test(text)) continue;
    if (/PAG\.\s*\d+/i.test(text)) continue;
    if (/^\$?[\d.,]+$/.test(text)) continue;

    const section = matchSectionHeader(text);
    if (section && !isEmployeeLine(text)) {
      currentAreaRaw = section;
      continue;
    }

    if (!isEmployeeLine(text)) continue;

    const name = extractName(line);
    if (!name || name.length < 2) continue;

    const timeRaw = extractTimeRaw(line);
    if (!timeRaw) {
      warnings.push({
        ps: syntheticPs(name),
        fecha,
        message: `Sin horario parseable para "${name}"`,
      });
      continue;
    }

    const parsed = parseTimeRange(timeRaw);
    if (!parsed) {
      warnings.push({
        ps: syntheticPs(name),
        fecha,
        message: `Hora no parseable: "${timeRaw}"`,
      });
      continue;
    }

    if (!currentAreaRaw) {
      warnings.push({
        ps: syntheticPs(name),
        fecha,
        message: `Sin sección de área para "${name}"`,
      });
    }

    const area = mapArea(currentAreaRaw) ?? "APOYO";
    const ps = syntheticPs(name);
    const key = `${ps}|${fecha}|${parsed.entry}|${parsed.exit}|${area}`;
    if (seen.has(key)) continue;
    seen.add(key);

    shifts.push({
      ps,
      nombre: name,
      fecha,
      entry: parsed.entry,
      exit: parsed.exit,
      area_raw: currentAreaRaw,
      area,
    });
  }

  if (shifts.length === 0) {
    return {
      ok: false,
      error: "No se encontraron empleados con horario en el PDF diario.",
    };
  }

  const horario: VipHorario = {
    type: "vip_horario",
    version: 1,
    location_code: locationCode || "UNKNOWN",
    location_name: locationName,
    week,
    period_start: fecha,
    period_end: fecha,
    generated_at: new Date().toISOString().slice(0, 19),
    dates: [fecha],
    shifts,
    warnings,
  };

  return { ok: true, horario };
}
