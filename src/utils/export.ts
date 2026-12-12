import { toPng, getFontEmbedCSS } from 'html-to-image';
import type { ScheduledEmployee } from '../types';
import { timeStrAmPm, formatSlotAmPm } from '../timeFormat';
import { slotByType } from './scheduleHelpers';

export function escapeCsvCell(v: string): string {
  if (/[",\n\r]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

export function buildCsv(scheduled: ScheduledEmployee[], isMass: boolean): string {
  const BOM = '\uFEFF';
  const header = isMass
    ? ['Área','Empleado','Entrada (24 h)','Salida (24 h)','Entrada (AM/PM)','Salida (AM/PM)','Ley Silla 1','Break','Ley Silla 2','Horas']
    : ['Empleado','Entrada (24 h)','Salida (24 h)','Entrada (AM/PM)','Salida (AM/PM)','Ley Silla 1','Break','Ley Silla 2','Horas'];
  const lines: string[] = [header.map(escapeCsvCell).join(',')];
  for (const emp of scheduled) {
    const s1 = slotByType(emp.breaks, 'silla1');
    const bk = slotByType(emp.breaks, 'break');
    const s2 = slotByType(emp.breaks, 'silla2');
    const row = isMass
      ? [
          emp.area ?? '—', emp.name, emp.entry, emp.exit,
          emp.entry ? timeStrAmPm(emp.entry) : '',
          emp.exit  ? timeStrAmPm(emp.exit)  : '',
          formatSlotAmPm(s1), bk ? formatSlotAmPm(bk) : '—',
          formatSlotAmPm(s2), emp.shiftHours.toFixed(1) + ' h',
        ]
      : [
          emp.name, emp.entry, emp.exit,
          emp.entry ? timeStrAmPm(emp.entry) : '',
          emp.exit  ? timeStrAmPm(emp.exit)  : '',
          formatSlotAmPm(s1), bk ? formatSlotAmPm(bk) : '—',
          formatSlotAmPm(s2), emp.shiftHours.toFixed(1) + ' h',
        ];
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return BOM + lines.join('\r\n');
}

export function downloadBlob(filename: string, mime: string, content: string | Blob) {
  const blob = typeof content === 'string' ? new Blob([content], { type: mime }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

export function timestampForFile(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const PNG_FILTER = (n: Element) => !n.classList?.contains('no-screenshot');

interface CaptureSnapshot {
  position: string;
  left: string;
  top: string;
  expandedElements: Array<{
    el: HTMLElement;
    width: string;
    maxWidth: string;
    height: string;
    maxHeight: string;
    overflow: string;
  }>;
}

function prepareTableForCapture(node: HTMLElement): CaptureSnapshot {
  const position = node.style.position;
  const left     = node.style.left;
  const top      = node.style.top;

  node.classList.add('capturing-export');
  node.style.position = 'static';
  node.style.left     = 'auto';
  node.style.top      = 'auto';

  const tableEls = [
    ...(node.matches('.table-outer') ? [node] : []),
    ...Array.from(node.querySelectorAll<HTMLElement>('.table-outer')),
  ];
  const bodyEls = Array.from(node.querySelectorAll<HTMLElement>('.table-body-scroll'));
  const expandedElements = [...tableEls, ...bodyEls].map(el => ({
    el,
    width: el.style.width,
    maxWidth: el.style.maxWidth,
    height: el.style.height,
    maxHeight: el.style.maxHeight,
    overflow:  el.style.overflow,
  }));

  for (const { el } of expandedElements) {
    if (el.classList.contains('table-outer')) {
      el.style.width = 'max-content';
      el.style.maxWidth = 'none';
      el.style.height = 'auto';
    }
    el.style.maxHeight = 'none';
    el.style.overflow  = 'visible';
  }

  void node.offsetHeight;

  return {
    position,
    left,
    top,
    expandedElements,
  };
}

function restoreTableAfterCapture(node: HTMLElement, snap: CaptureSnapshot) {
  node.classList.remove('capturing-export');
  node.style.position = snap.position;
  node.style.left     = snap.left;
  node.style.top      = snap.top;
  for (const { el, width, maxWidth, height, maxHeight, overflow } of snap.expandedElements) {
    el.style.width = width;
    el.style.maxWidth = maxWidth;
    el.style.height = height;
    el.style.maxHeight = maxHeight;
    el.style.overflow  = overflow;
  }
}

/**
 * Exporta un nodo como PNG expandiendo el scroll interno de la tabla
 * para que la imagen incluya todas las filas, sin importar cuántas haya.
 * Maneja también el caso de la tabla off-screen en móvil (position: absolute).
 */
export async function exportPngExpanded(
  node: HTMLElement | null,
  baseName: string,
  hasEmployees: boolean,
  onError: (msg: string) => void,
): Promise<void> {
  if (!node || !hasEmployees) {
    onError('Añade empleados antes de exportar.');
    return;
  }

  const snap = prepareTableForCapture(node);

  try {
    // Asegura que las fuentes web (Google Fonts) estén cargadas y se incrusten
    // en la imagen; si no, se usa una fuente de respaldo más ancha (Courier, etc.)
    // y los textos se desacomodan.
    if (document.fonts?.ready) await document.fonts.ready;
    let fontEmbedCSS: string | undefined;
    try {
      fontEmbedCSS = await getFontEmbedCSS(node, { cacheBust: true });
    } catch {
      fontEmbedCSS = undefined;
    }

    const opts = {
      pixelRatio: 2,
      cacheBust:  true,
      filter:     PNG_FILTER,
      height:     node.scrollHeight,
      width:      node.scrollWidth,
      fontEmbedCSS,
    };
    // Safari/iOS dibuja el SVG antes de decodificar las fuentes incrustadas en
    // la primera pasada; una pasada previa de "calentamiento" lo evita.
    await toPng(node, opts).catch(() => undefined);
    const dataUrl = await toPng(node, opts);
    const res  = await fetch(dataUrl);
    const blob = await res.blob();
    downloadBlob(`${baseName}_${timestampForFile()}.png`, blob.type, blob);
  } catch {
    onError('No se pudo generar la imagen.');
  } finally {
    restoreTableAfterCapture(node, snap);
  }
}
