#!/usr/bin/env node
/**
 * parse-vip-pdf.mjs
 * =================
 * CLI para convertir un PDF de horario C. VIP en JSON estructurado.
 *
 * Prerequisito: tener `pdftotext` en el PATH (parte de poppler-utils).
 *   • Linux/Mac: sudo apt install poppler-utils  /  brew install poppler
 *   • Windows  : https://github.com/oschwartz10612/poppler-windows/releases
 *
 * Uso:
 *   node scripts/parse-vip-pdf.mjs <ruta-al-pdf> [--out <archivo.json>] [--date <YYYY-MM-DD>]
 *
 * Ejemplos:
 *   node scripts/parse-vip-pdf.mjs horario_semana26.pdf
 *   node scripts/parse-vip-pdf.mjs horario_semana26.pdf --out semana26.json
 *   node scripts/parse-vip-pdf.mjs horario_semana26.pdf --date 2026-06-30
 *
 * El JSON resultante puede pegarse directamente en la UI (modo JSON CLI).
 */

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, basename, extname } from "node:path";
import { parseArgs } from "node:util";

// ── Parsear argumentos ────────────────────────────────────────────────────
const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  options: {
    out: { type: "string", short: "o" },
    date: { type: "string", short: "d" },
    txt: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
  allowPositionals: true,
});

if (values.help || positionals.length === 0) {
  console.log(`
Uso: node scripts/parse-vip-pdf.mjs <archivo.pdf|archivo.txt> [opciones]

Opciones:
  --out,  -o <archivo.json>   Ruta de salida del JSON. Default: <nombre>.json
  --date, -d <YYYY-MM-DD>     Fecha a importar (para filtrar). Default: primer día
  --txt                       Tratar la entrada como texto ya extraído (no invocar pdftotext)
  --help, -h                  Mostrar esta ayuda

Prerequisito (solo para .pdf): pdftotext de poppler-utils en el PATH.
`);
  process.exit(0);
}

const inputPath = resolve(positionals[0]);
if (!existsSync(inputPath)) {
  console.error(`Error: No se encontró el archivo "${inputPath}"`);
  process.exit(1);
}

// ── Extraer texto ──────────────────────────────────────────────────────────
let text = "";
const isPdf = extname(inputPath).toLowerCase() === ".pdf" && !values.txt;

if (isPdf) {
  // Verificar que pdftotext está disponible
  try {
    execSync("pdftotext -v", { stdio: "pipe" });
  } catch {
    console.error(
      "Error: pdftotext no está en el PATH.\n" +
        "Instala poppler-utils o usa --txt con un archivo de texto ya extraído.",
    );
    process.exit(1);
  }

  try {
    console.log(`Extrayendo texto de: ${inputPath}`);
    text = execSync(`pdftotext -layout -enc UTF-8 "${inputPath}" -`, {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    });
    console.log(`Texto extraído: ${text.split("\n").length} líneas.`);
  } catch (e) {
    console.error("Error al ejecutar pdftotext:", e.message);
    process.exit(1);
  }
} else {
  text = readFileSync(inputPath, "utf8");
  console.log(`Texto leído: ${text.split("\n").length} líneas.`);
}

// ── Parsear el texto con parseVipText ────────────────────────────────────
// Importamos el módulo de TypeScript a través del transpilador integrado en Node ≥22
// o de forma compatible con node >= 18 usando require/jiti si está disponible.
// Para compatibilidad máxima hacemos un import dinámico con tsx/jiti si existen,
// o re-implementamos las funciones críticas aquí.

/* ── Implementación inline del parser ─────────────────────────────────────
   (copia simplificada de src/import/parseVipText.ts para no necesitar transpilación)
*/

const RE_PS_LINE = /^\s*(\d{6})\s+/;
const RE_DATE_FIND = /(\d{4}-\d{2}-\d{2})/g;
const RE_FOOTER = /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2},\s*C\.\s*VIP/i;
const RE_PAGE_HEAD = /^\s*PS\s+Nombre/i;

function parseDateHeader(line) {
  const cols = [];
  let m;
  const re = /(\d{4}-\d{2}-\d{2})/g;
  while ((m = re.exec(line)) !== null) cols.push({ date: m[1], col: m.index });
  return cols;
}

function amPmTo24h(raw) {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2];
  const suf = m[3].toUpperCase();
  if (suf === "AM") {
    if (h === 12) h = 0;
  } else {
    if (h !== 12) h += 12;
  }
  return `${String(h).padStart(2, "0")}:${min}`;
}

function parseTimeRange(raw) {
  const m = raw.match(
    /(\d{1,2}:\d{2}\s*(?:AM|PM))\s*[-–]\s*(\d{1,2}:\d{2}\s*(?:AM|PM))/i,
  );
  if (!m) return null;
  const entry = amPmTo24h(m[1]);
  const exit = amPmTo24h(m[2]);
  return entry && exit ? { entry, exit } : null;
}

const AREA_MAP = {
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
  // "Limpieza entre funciones" en el PDF = SALAS en el sistema
  "LIMPIEZA ENTRE FUNCIONES": "SALAS",
  "LIMPIEZA ENTRE  FUNCIONES": "SALAS",
  "LIMPIEZA ENTRE": "SALAS",
  // "Apoyo a otras áreas" en el PDF = APOYO en el sistema
  "APOYO A OTRAS AREAS": "APOYO",
  "APOYO A OTRAS ÁREAS": "APOYO",
  "APOYO OTRAS AREAS": "APOYO",
  "APOYO OTRAS ÁREAS": "APOYO",
  APOYO: "APOYO",
};

const AREA_PATTERNS = [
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
  "DULCERÍA",
  "DULCERIA",
  "COCINA",
  "SALAS",
  "BAÑOS",
  "BANOS",
  "APOYO",
];

function mapArea(raw) {
  const key = raw.trim().toUpperCase().replace(/\s+/g, " ");
  if (AREA_MAP[key]) return AREA_MAP[key];
  for (const [k, v] of Object.entries(AREA_MAP)) {
    if (k.startsWith(key) || key.startsWith(k)) return v;
  }
  return null;
}

function extractTimeRanges(line) {
  const results = [];
  const re = /\d{1,2}:\d{2}\s*(?:AM|PM)\s*-\s*\d{1,2}:\d{2}\s*(?:AM|PM)/gi;
  let m;
  while ((m = re.exec(line)) !== null)
    results.push({ text: m[0], index: m.index });
  return results;
}

function extractAreaTokens(line) {
  const upper = line.toUpperCase();
  const found = [];
  const used = new Set();
  for (const pat of AREA_PATTERNS) {
    let pos = 0;
    while (true) {
      const idx = upper.indexOf(pat, pos);
      if (idx === -1) break;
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

function assignToDate(items, cols, radiusChars = 60) {
  const map = new Map();
  for (const item of items) {
    let best = null,
      bestDist = Infinity;
    for (const c of cols) {
      const dist = Math.abs(item.index - c.col);
      if (dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    if (best && bestDist <= radiusChars) {
      const cur = map.get(best.date);
      const better =
        !cur || (item.text && item.text.length > (cur.text || cur).length);
      if (better) map.set(best.date, item.text ?? item);
    }
  }
  return map;
}

function assignAreasToDates(areas, cols) {
  const map = new Map();
  for (const area of areas) {
    let best = null,
      bestDist = Infinity;
    for (const c of cols) {
      const dist = Math.abs(area.col - c.col);
      if (dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    if (best && bestDist <= 60) {
      const cur = map.get(best.date);
      if (!cur || area.text.length > cur.length) map.set(best.date, area.text);
    }
  }
  return map;
}

function parseVipTextInline(text) {
  const allLines = text.split("\n");

  let cols = [];
  for (const line of allLines) {
    const matches = [...line.matchAll(/\d{4}-\d{2}-\d{2}/g)];
    if (matches.length >= 5) {
      cols = parseDateHeader(line);
      break;
    }
  }
  if (cols.length === 0)
    return { ok: false, error: "No se encontró la línea de fechas." };

  const dates = cols.map((c) => c.date);

  let locationName = "C. VIP",
    locationCode = "",
    week = 0;
  let periodStart = dates[0] ?? "",
    periodEnd = dates[dates.length - 1] ?? "";
  let generatedAt = new Date().toISOString().slice(0, 19);

  for (const line of allLines) {
    if (/C\.\s*VIP/i.test(line) && /GALER/i.test(line))
      locationName = line.trim();
    const weekMatch = line.match(
      /(\d{1,2}),\s*(\d{4}-\d{2}-\d{2})\s*-\s*(\d{4}-\d{2}-\d{2})/,
    );
    if (weekMatch) {
      week = parseInt(weekMatch[1], 10);
      periodStart = weekMatch[2];
      periodEnd = weekMatch[3];
    }
    const tsMatch = line.match(
      /(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}),\s*C\.\s*VIP.*?([A-Z]{2}\d{4})/i,
    );
    if (tsMatch) {
      generatedAt = tsMatch[1].replace(" ", "T");
      locationCode = tsMatch[2].toUpperCase();
    }
    const codeMatch = line.match(/([A-Z]{2}\d{4})/);
    if (codeMatch && !locationCode) locationCode = codeMatch[1];
  }

  // Separar en bloques por PS
  const blocks = [];
  let current = null;
  for (const line of allLines) {
    if (RE_FOOTER.test(line) || RE_PAGE_HEAD.test(line) || /^\s*$/.test(line))
      continue;
    const psMatch = RE_PS_LINE.exec(line);
    if (psMatch) {
      if (current) blocks.push(current);
      current = { ps: psMatch[1], lines: [line] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  const shifts = [];
  const warnings = [];

  for (const block of blocks) {
    const { ps, lines } = block;

    // Nombre
    const firstLine = lines[0];
    const afterPs = firstLine.replace(/^\s*\d{6}\s+/, "").trim();
    const timeIdx = afterPs.search(/\d{1,2}:\d{2}\s*(?:AM|PM)/i);
    const apellidos = (
      timeIdx > 0 ? afterPs.slice(0, timeIdx) : afterPs
    ).trim();
    let nombre = apellidos;
    if (lines.length > 1) {
      const l1 = lines[1].trim();
      const isArea = AREA_PATTERNS.some((p) => l1.toUpperCase().startsWith(p));
      if (!isArea && /^[A-ZÁÉÍÓÚÑÜ\s]+$/i.test(l1.split(/\s{3,}/)[0])) {
        const frag = l1.split(/\s{3,}/)[0].trim();
        if (frag && !/\d{4}-\d{2}-\d{2}/.test(frag))
          nombre = `${apellidos} ${frag}`.trim();
      }
    }

    // Horarios y áreas por fecha
    const timeByDate = new Map();
    const areaByDate = new Map();

    for (const line of lines) {
      const trs = extractTimeRanges(line);
      const areas = extractAreaTokens(line);

      for (const tr of trs) {
        let best = null,
          bestDist = Infinity;
        for (const c of cols) {
          const dist = Math.abs(tr.index - c.col);
          if (dist < bestDist) {
            bestDist = dist;
            best = c;
          }
        }
        if (best && bestDist <= 60 && !timeByDate.has(best.date)) {
          timeByDate.set(best.date, tr.text);
        }
      }

      for (const area of areas) {
        let best = null,
          bestDist = Infinity;
        for (const c of cols) {
          const dist = Math.abs(area.col - c.col);
          if (dist < bestDist) {
            bestDist = dist;
            best = c;
          }
        }
        if (best && bestDist <= 60) {
          const cur = areaByDate.get(best.date);
          if (!cur || area.text.length > cur.length)
            areaByDate.set(best.date, area.text);
        }
      }
    }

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
      const areaRaw = areaByDate.get(date) ?? "";
      const area = mapArea(areaRaw) ?? "APOYO";
      if (!mapArea(areaRaw))
        warnings.push({
          ps,
          fecha: date,
          message: `Área no reconocida: "${areaRaw}"`,
        });
      shifts.push({
        ps,
        nombre,
        fecha: date,
        entry: parsed.entry,
        exit: parsed.exit,
        area_raw: areaRaw,
        area,
      });
    }
  }

  return {
    ok: true,
    horario: {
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
    },
  };
}

// ── Ejecutar parser ────────────────────────────────────────────────────────
const result = parseVipTextInline(text);

if (!result.ok) {
  console.error(`Error al parsear: ${result.error}`);
  process.exit(1);
}

const { horario } = result;
console.log(`\nHorario parseado:`);
console.log(
  `  Sucursal  : ${horario.location_name} (${horario.location_code})`,
);
console.log(
  `  Semana    : ${horario.week}  (${horario.period_start} → ${horario.period_end})`,
);
console.log(`  Fechas    : ${horario.dates.join(", ")}`);
console.log(`  Turnos    : ${horario.shifts.length}`);
if (horario.warnings.length > 0) {
  console.warn(`  Advertencias: ${horario.warnings.length}`);
  horario.warnings.forEach((w) =>
    console.warn(`    [${w.ps}/${w.fecha}] ${w.message}`),
  );
}

// ── Filtrar por fecha si --date ────────────────────────────────────────────
if (values.date) {
  const targetDate = values.date;
  const filtered = horario.shifts.filter((s) => s.fecha === targetDate);
  console.log(`\nFiltrado por --date ${targetDate}: ${filtered.length} turnos`);
  horario.shifts = filtered;
}

// ── Escribir JSON ──────────────────────────────────────────────────────────
const defaultOut = basename(inputPath).replace(/\.[^.]+$/, "") + ".json";
const outPath = resolve(values.out ?? defaultOut);

writeFileSync(outPath, JSON.stringify(horario, null, 2), "utf8");
console.log(`\nJSON guardado en: ${outPath}`);
console.log('Listo. Puedes importar el JSON en la UI (botón "Importar VIP").');
