/**
 * Parser de horarios C. VIP que trabaja directamente con fragmentos PDF
 * (coordenadas X/Y en puntos) en lugar de texto plano con posiciones de char.
 *
 * Ventaja: el matching por distancia en coordenadas reales es preciso y no
 * depende de la calibración del gap → espacios, eliminando el bug donde todo
 * salía como COCINA y algunos días tenían 0 empleados.
 *
 * Flujo:
 * 1. Detectar la "línea de fechas": la línea con ≥5 tokens YYYY-MM-DD.
 *    Guardar la coordenada X de cada fecha como "columna de referencia".
 * 2. Detectar líneas con PS (6 dígitos al inicio de línea).
 * 3. Para cada bloque PS, agrupar las líneas del bloque y asignar
 *    horarios / áreas a fechas por proximidad de X.
 */

import type { VipHorario, VipShift, ImportWarning } from "./types";
import type { PdfFragment } from "./extractPdfText";
import { parseTimeRange } from "./timeParse";
import { mapArea } from "./areaMap";

// ── Constantes ──────────────────────────────────────────────────────────────

/** Tolerancia vertical (pt) para agrupar fragmentos en la misma línea */
const Y_TOL = 5;

/** Radio horizontal (pt) para asignar un token a una columna de fecha */
const X_RADIUS = 50;

/** Regex de utilidad */
const RE_PS = /^(\d{6})$/;
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RE_TIME_FULL = /^(\d{1,2}:\d{2})\s*(AM|PM)$/i;
const RE_TIME_SEP = /^[-–]$/;

const AREA_KEYWORDS = [
  "LIMPIEZA ENTRE FUNCIONES",
  "LIMPIEZA ENTRE",
  "LIMPIEZA PROFUNDA",
  "APOYO A OTRAS AREAS",
  "APOYO A OTRAS ÁREAS",
  "APOYO OTRAS AREAS",
  "APOYO OTRAS ÁREAS",
  "COMANDEROS",
  "CORREDORES",
  "TAQUILLA",
  "ARQUILLAS",
  "DULCERÍA",
  "DULCERIA",
  "COCINA",
  "SALAS",
  "BAÑOS",
  "BANOS",
  "APOYO",
  "FUNCIONES",
];

// ── Tipos internos ────────────────────────────────────────────────────────

interface PdfLine {
  y: number;
  frags: PdfFragment[];
}

interface ColDef {
  date: string;
  x: number;
}

interface BlockLine {
  y: number;
  frags: PdfFragment[];
}

interface EmployeeBlock {
  ps: string;
  lines: BlockLine[];
}

// ── Helpers ───────────────────────────────────────────────────────────────

/** Agrupa fragmentos en líneas por Y similar */
function groupIntoLines(frags: PdfFragment[]): PdfLine[] {
  const map = new Map<number, PdfFragment[]>();
  for (const frag of frags) {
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
  return [...map.entries()]
    .sort((a, b) => b[0] - a[0]) // arriba a abajo
    .map(([y, f]) => ({ y, frags: f.sort((a, b) => a.x - b.x) }));
}

/** Devuelve el texto completo de una línea (fragmentos separados por espacio) */
function lineText(line: PdfLine): string {
  return line.frags.map((f) => f.str).join(" ");
}

/** Asigna X de un fragmento a la columna de fecha más cercana dentro del radio */
function nearestCol(x: number, cols: ColDef[]): ColDef | null {
  let best: ColDef | null = null;
  let bestDist = Infinity;
  for (const c of cols) {
    const d = Math.abs(x - c.x);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best && bestDist <= X_RADIUS ? best : null;
}

/**
 * Dado un conjunto de fragmentos de una línea, detecta rangos horarios
 * "08:30 AM - 04:30 PM" usando fragmentos adyacentes.
 * Devuelve Map<fecha, rango_raw>.
 */
function extractTimesFromLine(
  frags: PdfFragment[],
  cols: ColDef[],
): Map<string, string> {
  const result = new Map<string, string>();
  // Buscar patrones: [h:mm] [AM|PM] [-] [h:mm] [AM|PM]
  // Los fragmentos pueden estar separados o juntos según el PDF
  for (let i = 0; i < frags.length; i++) {
    // Caso 1: un solo fragmento contiene el rango completo "08:30 AM - 04:30 PM"
    const full =
      /(\d{1,2}:\d{2}\s*(?:AM|PM))\s*[-–]\s*(\d{1,2}:\d{2}\s*(?:AM|PM))/i.exec(
        frags[i].str,
      );
    if (full) {
      const col = nearestCol(frags[i].x, cols);
      if (col) result.set(col.date, frags[i].str.trim());
      continue;
    }

    // Caso 2: fragmentos separados: "08:30" + "AM" + "-" + "04:30" + "PM"
    // o "08:30 AM" + "-" + "04:30 PM"
    const t1 = /(\d{1,2}:\d{2})\s*(AM|PM)?$/i.exec(frags[i].str.trim());
    if (!t1) continue;

    // Intentar recoger los siguiente 1–4 fragmentos para completar el rango
    let timeParts = frags[i].str.trim();
    let lastIdx = i;
    let foundSep = false;

    for (let j = i + 1; j < Math.min(i + 6, frags.length); j++) {
      const gap = frags[j].x - (frags[lastIdx].x + frags[lastIdx].width);
      // Fragmentos demasiado separados → pertenecen a otra columna
      if (gap > 40) break;
      timeParts += " " + frags[j].str.trim();
      lastIdx = j;
      if (RE_TIME_SEP.test(frags[j].str.trim())) foundSep = true;
      // Verificar si ya tenemos un rango completo
      if (
        /(\d{1,2}:\d{2}\s*(?:AM|PM))\s*[-–]\s*(\d{1,2}:\d{2}\s*(?:AM|PM))/i.test(
          timeParts,
        )
      ) {
        const col = nearestCol(frags[i].x, cols);
        if (col && !result.has(col.date))
          result.set(col.date, timeParts.trim());
        i = lastIdx; // avanzar el cursor
        break;
      }
    }
    void foundSep;
  }
  return result;
}

/**
 * Detecta tokens de área en una línea y los asigna a fechas por X.
 * Maneja áreas multipalabra que pueden estar distribuidas en varios fragmentos.
 */
function extractAreasFromLine(
  frags: PdfFragment[],
  cols: ColDef[],
): Map<string, string> {
  const result = new Map<string, string>();
  if (frags.length === 0) return result;

  // Intentar agrupar fragmentos adyacentes (gap < 30pt) en frases
  interface PhraseGroup {
    text: string;
    x: number;
    width: number;
  }
  const phrases: PhraseGroup[] = [];
  let cur: PhraseGroup = {
    text: frags[0].str,
    x: frags[0].x,
    width: frags[0].width,
  };

  for (let i = 1; i < frags.length; i++) {
    const gap = frags[i].x - (cur.x + cur.width);
    if (gap < 30) {
      cur = {
        text: cur.text + " " + frags[i].str,
        x: cur.x,
        width: frags[i].x + frags[i].width - cur.x,
      };
    } else {
      phrases.push(cur);
      cur = { text: frags[i].str, x: frags[i].x, width: frags[i].width };
    }
  }
  phrases.push(cur);

  for (const phrase of phrases) {
    const upper = phrase.text.toUpperCase().replace(/\s+/g, " ").trim();
    // Buscar la coincidencia más larga
    const matched = AREA_KEYWORDS.find(
      (k) => upper === k || upper.startsWith(k) || k.startsWith(upper),
    );
    if (!matched) continue;

    // "FUNCIONES" suelto es continuación de "LIMPIEZA ENTRE"
    const areaText =
      matched === "FUNCIONES" ? "LIMPIEZA ENTRE FUNCIONES" : upper;

    const col = nearestCol(phrase.x, cols);
    if (!col) continue;

    const current = result.get(col.date);
    if (!current || areaText.length > current.length) {
      result.set(col.date, areaText);
    }
  }

  return result;
}

/** Determina si una línea es de "continución de área" (ej. solo "FUNCIONES") */
function isAreaContinuationLine(line: PdfLine): boolean {
  const text = lineText(line).trim().toUpperCase();
  return (
    (text === "FUNCIONES" || /^(FUNCIONES\s+)+$/.test(text)) &&
    !/\d{1,2}:\d{2}/.test(text)
  );
}

// ── Parser principal ──────────────────────────────────────────────────────

export function parseVipFragments(fragments: PdfFragment[]): {
  ok: boolean;
  horario?: VipHorario;
  error?: string;
} {
  if (fragments.length === 0) {
    return { ok: false, error: "El PDF no contiene texto reconocible." };
  }

  const lines = groupIntoLines(fragments);

  // ── 1. Detectar línea de fechas ─────────────────────────────────────────
  let cols: ColDef[] = [];
  for (const line of lines) {
    const dateCols = line.frags
      .filter((f) => RE_DATE.test(f.str.trim()))
      .map((f) => ({ date: f.str.trim(), x: f.x }));
    if (dateCols.length >= 5) {
      cols = dateCols;
      break;
    }
  }

  if (cols.length === 0) {
    return { ok: false, error: "No se encontró la línea de fechas en el PDF." };
  }

  const dates = cols.map((c) => c.date);

  // ── 2. Metadatos ──────────────────────────────────────────────────────────
  let locationName = "C. VIP";
  let locationCode = "";
  let week = 0;
  const periodStart = dates[0] ?? "";
  const periodEnd = dates[dates.length - 1] ?? "";
  const generatedAt = new Date().toISOString().slice(0, 19);

  for (const line of lines) {
    const text = lineText(line);
    if (/C\.\s*VIP/i.test(text) && /GALER/i.test(text))
      locationName = text.trim();
    const weekM = text.match(
      /(\d{1,2}),\s*\d{4}-\d{2}-\d{2}\s*[-–]\s*\d{4}-\d{2}-\d{2}/,
    );
    if (weekM) week = parseInt(weekM[1], 10);
    const codeM = text.match(/([A-Z]{2}\d{4})/);
    if (codeM && !locationCode) locationCode = codeM[1];
  }

  // ── 3. Separar en bloques por PS ─────────────────────────────────────────
  const blocks: EmployeeBlock[] = [];
  let current: EmployeeBlock | null = null;

  for (const line of lines) {
    // Ignorar header de fechas y footers
    if (cols.length > 0 && line.frags.some((f) => RE_DATE.test(f.str.trim()))) {
      const dateFrags = line.frags.filter((f) => RE_DATE.test(f.str.trim()));
      if (dateFrags.length >= 5) continue; // es el header
    }
    const text = lineText(line);
    if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}.*C\.\s*VIP/i.test(text))
      continue; // footer
    if (/^\s*PS\s+Nombre/i.test(text)) continue; // repetición de header

    // Detectar línea de PS
    const psMatch = line.frags.find((f) => RE_PS.test(f.str.trim()));
    if (psMatch && line.frags[0] && RE_PS.test(line.frags[0].str.trim())) {
      if (current) blocks.push(current);
      current = {
        ps: psMatch.str.trim(),
        lines: [{ y: line.y, frags: line.frags }],
      };
    } else if (current) {
      current.lines.push({ y: line.y, frags: line.frags });
    }
  }
  if (current) blocks.push(current);

  // ── 4. Procesar cada bloque ───────────────────────────────────────────────
  const shifts: VipShift[] = [];
  const warnings: ImportWarning[] = [];

  for (const block of blocks) {
    const ps = block.ps;

    // Extraer nombre: todos los fragmentos de texto de la primera línea
    // que no sean el PS, no sean fechas, no sean horarios, ni áreas
    const nameLine = block.lines[0];
    const nameParts = nameLine.frags
      .filter((f) => {
        const u = f.str.trim().toUpperCase();
        return (
          !RE_PS.test(u) &&
          !RE_DATE.test(u) &&
          !/\d{1,2}:\d{2}/.test(u) &&
          !RE_TIME_FULL.test(u) &&
          !RE_TIME_SEP.test(u) &&
          !AREA_KEYWORDS.includes(u) &&
          u.length > 0
        );
      })
      .map((f) => f.str.trim());

    // Añadir segunda línea si contiene texto puro (parte del nombre)
    if (block.lines.length > 1) {
      const l2 = block.lines[1];
      const l2text = lineText(l2).trim().toUpperCase();
      const isAreaLine = AREA_KEYWORDS.some((k) => l2text.startsWith(k));
      const isTimeLine = /\d{1,2}:\d{2}/.test(l2text);
      if (!isAreaLine && !isTimeLine && /^[A-ZÁÉÍÓÚÑÜ\s]+$/.test(l2text)) {
        const nameFrag = l2.frags
          .filter((f) => /^[A-ZÁÉÍÓÚÑÜ]+$/i.test(f.str.trim()))
          .map((f) => f.str.trim());
        nameParts.push(...nameFrag);
      }
    }

    const name = nameParts.join(" ").trim() || `PS ${ps}`;

    // Extraer horarios (todas las líneas del bloque)
    const timeByDate = new Map<string, string>();
    for (const line of block.lines) {
      const timeMap = extractTimesFromLine(line.frags, cols);
      timeMap.forEach((val, date) => {
        if (!timeByDate.has(date)) timeByDate.set(date, val);
      });
    }

    // Fusionar líneas de continuación de área ("FUNCIONES" suelto)
    // con la línea anterior del bloque
    const mergedLines: BlockLine[] = [];
    for (let i = 0; i < block.lines.length; i++) {
      const pdfLine: PdfLine = {
        y: block.lines[i].y,
        frags: block.lines[i].frags,
      };
      if (isAreaContinuationLine(pdfLine) && mergedLines.length > 0) {
        // Agregar fragmentos al bloque anterior con X corregida
        const prev = mergedLines[mergedLines.length - 1];
        const merged: BlockLine = {
          y: prev.y,
          frags: [
            ...prev.frags,
            ...block.lines[i].frags.map((f) => ({
              ...f,
              // Si "FUNCIONES" está en X parecida a "LIMPIEZA ENTRE", ya está OK;
              // si no, lo dejamos como está para que nearestCol haga su trabajo
            })),
          ],
        };
        mergedLines[mergedLines.length - 1] = merged;
      } else {
        mergedLines.push(block.lines[i]);
      }
    }

    // Extraer áreas (líneas fusionadas)
    const areaByDate = new Map<string, string>();
    for (const line of mergedLines) {
      const areaMap = extractAreasFromLine(line.frags, cols);
      areaMap.forEach((val, date) => {
        const cur = areaByDate.get(date);
        if (!cur || val.length > cur.length) areaByDate.set(date, val);
      });
    }

    // Construir shifts
    for (const date of dates) {
      const timeRaw = timeByDate.get(date);
      if (!timeRaw) continue;

      const parsed = parseTimeRange(timeRaw);
      if (!parsed) {
        warnings.push({
          ps,
          fecha: date,
          message: `Hora no parseable: "${timeRaw}"`,
        });
        continue;
      }

      const entMin =
        parseInt(parsed.entry.split(":")[0], 10) * 60 +
        parseInt(parsed.entry.split(":")[1], 10);
      const extMin =
        parseInt(parsed.exit.split(":")[0], 10) * 60 +
        parseInt(parsed.exit.split(":")[1], 10);
      const exitAdj = extMin < entMin ? extMin + 1440 : extMin;
      if (exitAdj - entMin <= 0) {
        warnings.push({
          ps,
          fecha: date,
          message: `Turno inválido entry=${parsed.entry} exit=${parsed.exit}`,
        });
        continue;
      }

      const areaRaw = areaByDate.get(date) ?? "";
      const area = mapArea(areaRaw) ?? "";

      if (!area) {
        warnings.push({
          ps,
          fecha: date,
          message: `Área no reconocida: "${areaRaw || "vacío"}"`,
        });
      }

      shifts.push({
        ps,
        nombre: name,
        fecha: date,
        entry: parsed.entry,
        exit: parsed.exit,
        area_raw: areaRaw,
        area: area || "APOYO",
      });
    }
  }

  const horario: VipHorario = {
    type: "vip_horario",
    version: 1,
    location_code: locationCode || "UNKNOWN",
    location_name: locationName,
    week,
    period_start: periodStart,
    period_end: periodEnd,
    generated_at: generatedAt,
    dates,
    shifts,
    warnings,
  };

  return { ok: true, horario };
}
