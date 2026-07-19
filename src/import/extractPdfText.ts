/**
 * Extrae fragmentos de texto con coordenadas reales del PDF usando pdf.js.
 * No requiere backend — compatible con GitHub Pages.
 *
 * A diferencia de la versión anterior, NO convierte a texto plano.
 * Devuelve PdfFragment[] por página, preservando coordenadas X/Y en puntos.
 * Esto permite que el parser haga matching por distancia real, evitando los
 * errores de calibración del enfoque "texto con espacios".
 */

import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

export interface PdfFragment {
  /** Texto del fragmento tal como aparece en el PDF */
  str: string;
  /** Coordenada X en puntos (desde esquina inferior-izquierda de la página) */
  x: number;
  /** Coordenada Y en puntos (Y grande = parte superior de la página) */
  y: number;
  /** Ancho del fragmento en puntos */
  width: number;
  /** Página (1-indexed) */
  page: number;
}

/**
 * Extrae todos los fragmentos de texto del PDF con sus coordenadas reales.
 * Usa lazy import de pdfjs-dist para no penalizar el bundle inicial.
 */
export async function extractPdfFragments(file: File): Promise<PdfFragment[]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({
    data,
    disableFontFace: true,
    useSystemFonts: false,
  }).promise;

  const allFragments: PdfFragment[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const { str, transform, width } = item as {
        str: string;
        transform: number[];
        width: number;
      };
      const trimmed = str.trim();
      if (!trimmed) continue;

      allFragments.push({
        str: trimmed,
        x: transform[4],
        y: transform[5],
        width: width > 0 ? width : trimmed.length * 5,
        page: p,
      });
    }
  }

  return allFragments;
}

/**
 * Agrupa fragmentos por línea visual (Y similar) y los ordena de arriba
 * a abajo, luego de izquierda a derecha dentro de cada línea.
 * Útil para debug o para el modo Texto (mantiene compatibilidad).
 */
export function fragmentsToText(
  fragments: PdfFragment[],
  yTolerance = 4,
  spaceFactor = 6,
): string {
  if (fragments.length === 0) return '';

  // Agrupar por Y
  const lineMap = new Map<number, PdfFragment[]>();
  for (const frag of fragments) {
    let bucket = -1;
    for (const key of lineMap.keys()) {
      if (Math.abs(key - frag.y) <= yTolerance) { bucket = key; break; }
    }
    if (bucket === -1) { bucket = frag.y; lineMap.set(bucket, []); }
    lineMap.get(bucket)!.push(frag);
  }

  const sortedYs = [...lineMap.keys()].sort((a, b) => b - a);
  const lines: string[] = [];

  for (const y of sortedYs) {
    const frags = lineMap.get(y)!.sort((a, b) => a.x - b.x);
    let line = '';
    let prevRight = -1;
    for (const frag of frags) {
      if (prevRight >= 0) {
        const gap = frag.x - prevRight;
        const spaces = Math.max(1, Math.min(20, Math.round(gap / spaceFactor)));
        if (gap > 3) line += ' '.repeat(spaces);
      }
      line += frag.str;
      prevRight = frag.x + frag.width;
    }
    const trimmed = line.trimEnd();
    if (trimmed) lines.push(trimmed);
  }

  return lines.join('\n');
}

/**
 * Compatibilidad con el modo Texto del panel:
 * extrae el PDF y devuelve texto plano (menos preciso que fragmentsToText).
 */
export async function extractLayoutTextFromPdf(file: File): Promise<string> {
  const fragments = await extractPdfFragments(file);
  return fragmentsToText(fragments);
}
