/**
 * Parser del texto generado por `pdftotext -layout` para PDFs C. VIP.
 *
 * Estrategia:
 * 1. Filtrar líneas de footer de paginación.
 * 2. Detectar header de fechas (línea con ≥3 tokens YYYY-MM-DD).
 * 3. Agrupar líneas por bloque de empleado (empieza con PS de 6 dígitos).
 * 4. Dentro del bloque, juntar nombre completo y extraer horarios/áreas
 *    asignando a cada fecha por posición de columna.
 * 5. Ignorar bloques sin PS (Fabiana, Maximiliano y encabezados repetidos).
 */

import type { VipHorario, VipShift, ImportWarning } from "./types";
import { parseTimeRange } from "./timeParse";
import { mapArea } from "./areaMap";

// Regex de utilidad
const RE_PS_LINE = /^\s*(\d{6})\s+/;
const RE_DATE = /\d{4}-\d{2}-\d{2}/g;
const RE_FOOTER = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2},\s*C\.\s*VIP/i;
const RE_PAGE_HEAD = /^\s*PS\s+Nombre/i;
const RE_EMPTY = /^\s*$/;

interface ColPosition {
  date: string;
  /** Posición de carácter aproximada en la línea del header */
  col: number;
}

/** Extrae las posiciones de columna de las fechas desde la línea de header */
function parseDateHeader(line: string): ColPosition[] {
  const result: ColPosition[] = [];
  let match: RegExpExecArray | null;
  const re = /(\d{4}-\d{2}-\d{2})/g;
  while ((match = re.exec(line)) !== null) {
    result.push({ date: match[1], col: match.index });
  }
  return result;
}

interface EmployeeBlock {
  ps: string;
  lines: string[];
}

/** Separa el texto en bloques por PS */
function splitIntoBlocks(lines: string[]): EmployeeBlock[] {
  const blocks: EmployeeBlock[] = [];
  let current: EmployeeBlock | null = null;

  for (const line of lines) {
    // Filtrar footers y headers repetidos
    if (
      RE_FOOTER.test(line) ||
      RE_PAGE_HEAD.test(line) ||
      RE_EMPTY.test(line)
    ) {
      continue;
    }

    const psMatch = RE_PS_LINE.exec(line);
    if (psMatch) {
      if (current) blocks.push(current);
      current = { ps: psMatch[1], lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);
  return blocks;
}

/** Extrae todos los rangos horarios (HH:MM AM/PM - HH:MM AM/PM) de una línea */
function extractTimeRanges(line: string): { text: string; index: number }[] {
  const results: { text: string; index: number }[] = [];
  const re = /\d{1,2}:\d{2}\s*(?:AM|PM)\s*-\s*\d{1,2}:\d{2}\s*(?:AM|PM)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    results.push({ text: m[0], index: m.index });
  }
  return results;
}

/**
 * Para una lista de rangos horarios encontrados en una línea y una lista
 * de posiciones de columna de fechas, asigna cada rango a la fecha más
 * cercana. Tolerancia: 40 caracteres.
 */
function assignTimesToDates(
  timeRanges: { text: string; index: number }[],
  cols: ColPosition[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const tr of timeRanges) {
    let best: ColPosition | null = null;
    let bestDist = Infinity;
    for (const c of cols) {
      const dist = Math.abs(tr.index - c.col);
      if (dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    if (best && bestDist <= 60) {
      map.set(best.date, tr.text);
    }
  }
  return map;
}

/**
 * Extrae los tokens de área de una línea de áreas.
 * Retorna array de { text, col } para asignar por columna.
 * Áreas multipalabra conocidas se buscan primero.
 */
const AREA_PATTERNS = [
  "LIMPIEZA ENTRE FUNCIONES",
  "LIMPIEZA ENTRE",
  "LIMPIEZA PROFUNDA",
  "APOYO A OTRAS AREAS",
  "APOYO A OTRAS ÁREAS",
  "APOYO OTRAS AREAS",
  "APOYO OTRAS ÁREAS",
  // 'FUNCIONES' suelto eliminado — falso positivo cuando aparece en 2ª línea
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
];

/**
 * Cuando el PDF parte "LIMPIEZA ENTRE" en una línea y "FUNCIONES" en la
 * siguiente (ambas sin horarios), fusiona esas dos líneas en una sola para
 * que extractAreaTokens detecte "LIMPIEZA ENTRE FUNCIONES" completo.
 * Solo fusiona si la segunda línea contiene exclusivamente palabras de
 * continuación de área y ningún horario ni PS.
 */
function mergeAreaContinuations(lines: string[]): string[] {
  const CONTINUATIONS = ["FUNCIONES"];
  const result: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const upper = line.trim().toUpperCase();
    const isContinuation =
      CONTINUATIONS.some(
        (c) =>
          upper === c ||
          upper
            .split(/\s+/)
            .every((tok) => CONTINUATIONS.includes(tok) || tok === ""),
      ) &&
      !/\d{1,2}:\d{2}/.test(line) &&
      !RE_PS_LINE.test(line);

    if (isContinuation && result.length > 0) {
      // Fusionar con la línea anterior
      result[result.length - 1] = result[result.length - 1] + " " + line.trim();
    } else {
      result.push(line);
    }
    i++;
  }
  return result;
}

interface AreaToken {
  text: string;
  col: number;
}

function extractAreaTokens(line: string): AreaToken[] {
  const upper = line.toUpperCase();
  const found: AreaToken[] = [];
  const used = new Set<number>();

  // Buscar patrones multipalabra de mayor a menor
  for (const pat of AREA_PATTERNS) {
    let pos = 0;
    while (true) {
      const idx = upper.indexOf(pat, pos);
      if (idx === -1) break;
      // Verificar que el rango no ya fue marcado
      const overlap = [...used].some((u) => Math.abs(u - idx) < pat.length);
      if (!overlap) {
        found.push({ text: pat, col: idx });
        for (let i = idx; i < idx + pat.length; i++) used.add(i);
      }
      pos = idx + 1;
    }
  }

  return found.sort((a, b) => a.col - b.col);
}

/** Asigna áreas a fechas por proximidad de columna */
function assignAreasToDates(
  areas: AreaToken[],
  cols: ColPosition[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const area of areas) {
    let best: ColPosition | null = null;
    let bestDist = Infinity;
    for (const c of cols) {
      const dist = Math.abs(area.col - c.col);
      if (dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    if (best && bestDist <= 60) {
      const current = map.get(best.date);
      // Si ya hay un área asignada, preferir la más específica (más larga)
      if (!current || area.text.length > current.length) {
        map.set(best.date, area.text);
      }
    }
  }
  return map;
}

/**
 * Extrae el nombre completo desde las líneas del bloque.
 * Línea 0: PS + apellido(s); línea 1 (si empieza con letras): nombre(s).
 */
function extractName(block: EmployeeBlock): string {
  const firstLine = block.lines[0];
  // Quitar el PS y extraer apellidos
  const afterPs = firstLine.replace(/^\s*\d{6}\s+/, "").trim();

  // Tomar solo la parte antes del primer horario
  const timeIdx = afterPs.search(/\d{1,2}:\d{2}\s*(?:AM|PM)/i);
  const apellidos = (timeIdx > 0 ? afterPs.slice(0, timeIdx) : afterPs).trim();

  // La línea 1 puede contener el nombre y/o áreas
  let nombre = "";
  if (block.lines.length > 1) {
    const l1 = block.lines[1].trim();
    // Si empieza con letras (no con área conocida), es parte del nombre
    const isAreaLine = AREA_PATTERNS.some((p) =>
      l1.toUpperCase().startsWith(p),
    );
    if (!isAreaLine && /^[A-ZÁÉÍÓÚÑÜ\s]+$/i.test(l1.split(/\s{3,}/)[0])) {
      const fragment = l1.split(/\s{3,}/)[0].trim();
      if (fragment && !RE_DATE.test(fragment)) {
        nombre = fragment;
      }
    }
  }

  return nombre ? `${apellidos} ${nombre}`.trim() : apellidos;
}

/**
 * Parsea el texto plano de pdftotext -layout y retorna un VipHorario.
 */
export function parseVipText(text: string): {
  ok: boolean;
  horario?: VipHorario;
  error?: string;
} {
  const allLines = text.split("\n");

  // ── 1. Detectar header con fechas ────────────────────────────────────────
  let cols: ColPosition[] = [];
  for (const line of allLines) {
    const matches = [...line.matchAll(/\d{4}-\d{2}-\d{2}/g)];
    if (matches.length >= 5) {
      cols = parseDateHeader(line);
      break;
    }
  }

  if (cols.length === 0) {
    return {
      ok: false,
      error: "No se encontró la línea de fechas en el texto.",
    };
  }

  const dates = cols.map((c) => c.date);

  // ── 2. Metadatos ─────────────────────────────────────────────────────────
  let locationName = "C. VIP";
  let locationCode = "";
  let week = 0;
  let periodStart = dates[0] ?? "";
  let periodEnd = dates[dates.length - 1] ?? "";
  let generatedAt = new Date().toISOString().slice(0, 19);

  for (const line of allLines) {
    // Título de sucursal
    if (/C\.\s*VIP/i.test(line) && /GALER/i.test(line)) {
      locationName = line.trim().replace(/^##\s*/, "");
    }
    // Código + semana: "26, 2026-06-25 - 2026-07-01"
    const weekMatch = line.match(
      /(\d{1,2}),\s*(\d{4}-\d{2}-\d{2})\s*-\s*(\d{4}-\d{2}-\d{2})/,
    );
    if (weekMatch) {
      week = parseInt(weekMatch[1], 10);
      periodStart = weekMatch[2];
      periodEnd = weekMatch[3];
    }
    // Footer con timestamp
    const tsMatch = line.match(
      /(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}),\s*C\.\s*VIP.*?([A-Z]{2}\d{4})/i,
    );
    if (tsMatch) {
      generatedAt = tsMatch[1].replace(" ", "T");
      locationCode = tsMatch[2].toUpperCase();
    }
    // Código en línea de semana
    const codeMatch = line.match(/([A-Z]{2}\d{4})/);
    if (codeMatch && !locationCode) {
      locationCode = codeMatch[1];
    }
  }

  // ── 3. Separar bloques por PS ─────────────────────────────────────────────
  const blocks = splitIntoBlocks(allLines);

  const shifts: VipShift[] = [];
  const warnings: ImportWarning[] = [];

  for (const block of blocks) {
    const ps = block.ps;
    const name = extractName(block);

    // Mapear horarios a fechas (usando columnas del header como referencia)
    // Los horarios en las líneas del bloque están alineados con las mismas columnas del header
    const timeByDate = new Map<string, string>();
    for (const line of block.lines) {
      const trs = extractTimeRanges(line);
      const lineTimeMap = assignTimesToDates(trs, cols);
      lineTimeMap.forEach((val, key) => {
        if (!timeByDate.has(key)) timeByDate.set(key, val);
      });
    }

    // Mapear áreas a fechas
    // Antes de extraer, fusionar líneas donde "LIMPIEZA ENTRE" y "FUNCIONES"
    // aparecen en líneas consecutivas (caso frecuente en el PDF real)
    const mergedLines = mergeAreaContinuations(block.lines);
    const areaByDate = new Map<string, string>();
    for (const line of mergedLines) {
      const areas = extractAreaTokens(line);
      const lineAreaMap = assignAreasToDates(areas, cols);
      lineAreaMap.forEach((val, key) => {
        const cur = areaByDate.get(key);
        if (!cur || val.length > cur.length) areaByDate.set(key, val);
      });
    }

    // Construir shifts por fecha
    for (const date of dates) {
      const timeRaw = timeByDate.get(date);
      if (!timeRaw) continue; // sin turno este día

      const parsed = parseTimeRange(timeRaw);
      if (!parsed) {
        warnings.push({
          ps,
          fecha: date,
          message: `Hora no parseable: "${timeRaw}"`,
        });
        continue;
      }

      // Validar que el turno es coherente
      const entH =
        parseInt(parsed.entry.split(":")[0], 10) * 60 +
        parseInt(parsed.entry.split(":")[1], 10);
      const extH =
        parseInt(parsed.exit.split(":")[0], 10) * 60 +
        parseInt(parsed.exit.split(":")[1], 10);
      let exitAdj = extH;
      if (exitAdj < entH) exitAdj += 1440; // turno nocturno
      if (exitAdj - entH <= 0) {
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
          message: `Área no reconocida: "${areaRaw}"`,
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
