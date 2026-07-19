import { forwardRef } from 'react';
import type { ScheduledEmployee, ScheduleMode } from '../types';
import { BREAK_COLORS, BREAK_LABEL } from '../types';
import { formatSlotAmPm, timeStrAmPm } from '../timeFormat';
import { slotByType } from '../utils/scheduleHelpers';

const IND_HEADERS = ['Empleado', 'Entrada', 'Salida', 'Ley Silla 1', 'Break', 'Ley Silla 2', 'Horas'] as const;
const MASS_HEADERS = ['Área', 'Empleado', 'Entrada', 'Salida', 'Ley Silla 1', 'Break', 'Ley Silla 2', 'Horas'] as const;

export interface ScheduleTableRefs {
  tableRef: React.RefObject<HTMLDivElement>;
  cardsRef: React.RefObject<HTMLDivElement>;
}

interface Props {
  scheduled: ScheduledEmployee[];
  refs: ScheduleTableRefs;
  scheduleMode: ScheduleMode;
}

export const ScheduleTable = forwardRef<HTMLDivElement, Props>(({ scheduled, refs, scheduleMode }, _ref) => {
  const { tableRef, cardsRef } = refs;
  const isMass = scheduleMode === 'mass';

  type TRow = { zebra: boolean; conflict: boolean; overlap: boolean; cells: string[]; area?: string };

  const tableRows: TRow[] = [];
  scheduled.forEach((emp, rowIdx) => {
    let nombre = emp.name;
    if (emp.offset !== 0) {
      nombre = `${emp.name} (${emp.offset > 0 ? '+' : ''}${emp.offset}m)`;
    }
    const ent = emp.entry ? timeStrAmPm(emp.entry) : '—';
    const sal = emp.exit  ? timeStrAmPm(emp.exit)  : '—';
    const base = [nombre, ent, sal];

    const noBreaks = !emp.breaks.length;
    const s1 = slotByType(emp.breaks, 'silla1');
    const bk = slotByType(emp.breaks, 'break');
    const s2 = slotByType(emp.breaks, 'silla2');
    const breakCells = noBreaks
      ? ['—', '—', '—', emp.shiftHours.toFixed(1) + ' h']
      : [formatSlotAmPm(s1), bk ? formatSlotAmPm(bk) : '—', formatSlotAmPm(s2), emp.shiftHours.toFixed(1) + ' h'];

    const cells = isMass
      ? [emp.area ?? '—', ...base, ...breakCells]
      : [...base, ...breakCells];

    tableRows.push({ zebra: rowIdx % 2 === 1, conflict: emp.hasConflict, overlap: !!emp.hasOverlap, cells, area: emp.area });
  });

  const headers = isMass ? MASS_HEADERS : IND_HEADERS;
  // In mass mode conflict col is index 7 (Horas), in individual it's index 6
  const horasColIdx = isMass ? 7 : 6;

  return (
    <>
      {/* ── Desktop table ── */}
      <div ref={tableRef} className="table-outer" role="region" aria-label="Tabla de horarios">
        <div className="table-accent-top" />
        <div className={`table-head-grid${isMass ? ' mass-mode' : ''}`} role="row">
          {headers.map((h, i) => (
            <div key={h} className={`th-cell th-c${i}${isMass && i === 0 ? ' th-area' : ''}`} role="columnheader">{h}</div>
          ))}
        </div>
        <div className="table-accent-bot" />
        <div className="table-body-scroll" role="rowgroup">
          {tableRows.map((row, ri) => (
            <div key={ri} className={`gui-table-row${isMass ? ' mass-mode' : ''}`} role="row">
              {row.cells.map((cell, ci) => {
                const est = ci === horasColIdx && row.conflict ? 'est-bad' : '';
                const isAreaCol = isMass && ci === 0;
                return (
                  <div
                    key={ci}
                    role="cell"
                    className={[
                      'gui-td',
                      `col-${ci}`,
                      isAreaCol ? 'col-area' : '',
                      row.zebra ? 'zebra-alt' : '',
                      row.conflict ? 'row-conflict' : (row.overlap ? 'row-overlap' : ''),
                      est,
                    ].filter(Boolean).join(' ')}
                  >
                    <span className="gui-td-inner">{cell}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* ── Mobile cards (visible only < 640 px via CSS) ── */}
      <div ref={cardsRef} className="schedule-cards" role="list" aria-label="Horarios (vista móvil)">
        {scheduled.map(emp => {
          const s1 = slotByType(emp.breaks, 'silla1');
          const bk = slotByType(emp.breaks, 'break');
          const s2 = slotByType(emp.breaks, 'silla2');
          return (
            <div
              key={emp.id}
              className={`sc-card${
                emp.hasConflict ? ' sc-card--conflict' : emp.hasOverlap ? ' sc-card--overlap' : ''
              }`}
              role="listitem"
            >
              <div className="sc-card-head">
                <span className="sc-card-name">{emp.name}</span>
                <span className="sc-card-hours">{emp.shiftHours.toFixed(1)} h</span>
              </div>
              {isMass && emp.area && (
                <div className="sc-card-area">{emp.area}</div>
              )}
              <div className="sc-card-times mono">
                {timeStrAmPm(emp.entry)} → {timeStrAmPm(emp.exit)}
              </div>
              {emp.breaks.length > 0 && (
                <div className="sc-card-breaks">
                  {s1 && <div className="sc-break" style={{ borderLeftColor: BREAK_COLORS.silla1 }}>
                    <span className="sc-break-lbl">{BREAK_LABEL.silla1}</span>
                    <span className="sc-break-time mono">{formatSlotAmPm(s1)}</span>
                  </div>}
                  {bk && <div className="sc-break" style={{ borderLeftColor: BREAK_COLORS.break }}>
                    <span className="sc-break-lbl">{BREAK_LABEL.break}</span>
                    <span className="sc-break-time mono">{formatSlotAmPm(bk)}</span>
                  </div>}
                  {s2 && <div className="sc-break" style={{ borderLeftColor: BREAK_COLORS.silla2 }}>
                    <span className="sc-break-lbl">{BREAK_LABEL.silla2}</span>
                    <span className="sc-break-time mono">{formatSlotAmPm(s2)}</span>
                  </div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
});

ScheduleTable.displayName = 'ScheduleTable';
