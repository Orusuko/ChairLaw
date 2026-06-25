import { toPng } from 'html-to-image';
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
  scrollSnaps: Array<{ el: HTMLElement; maxHeight: string; overflow: string }>;
}

function prepareTableForCapture(node: HTMLElement): CaptureSnapshot {
  node.classList.add('capturing-export');
  node.style.position = 'static';
  node.style.left     = 'auto';
  node.style.top      = 'auto';

  const scrollEls = Array.from(node.querySelectorAll<HTMLElement>('.table-body-scroll'));
  const scrollSnaps = scrollEls.map(el => ({
    el,
    maxHeight: el.style.maxHeight,
    overflow:  el.style.overflow,
  }));
  for (const { el } of scrollSnaps) {
    el.style.maxHeight = 'none';
    el.style.overflow  = 'visible';
  }

  void node.offsetHeight;

  return {
    position: node.style.position,
    left:     node.style.left,
    top:      node.style.top,
    scrollSnaps,
  };
}

function restoreTableAfterCapture(node: HTMLElement, snap: CaptureSnapshot) {
  node.classList.remove('capturing-export');
  node.style.position = snap.position;
  node.style.left     = snap.left;
  node.style.top      = snap.top;
  for (const { el, maxHeight, overflow } of snap.scrollSnaps) {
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

  const prevPosition = node.style.position;
  const prevLeft     = node.style.left;
  const prevTop      = node.style.top;

  const snap = prepareTableForCapture(node);

  try {
    const dataUrl = await toPng(node, {
      pixelRatio: 2,
      cacheBust:  true,
      filter:     PNG_FILTER,
      height:     node.scrollHeight,
      width:      node.scrollWidth,
    });
    const res  = await fetch(dataUrl);
    const blob = await res.blob();
    downloadBlob(`${baseName}_${timestampForFile()}.png`, blob.type, blob);
  } catch {
    onError('No se pudo generar la imagen.');
  } finally {
    restoreTableAfterCapture(node, {
      ...snap,
      position: prevPosition,
      left:     prevLeft,
      top:      prevTop,
    });
  }
}
