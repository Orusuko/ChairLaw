import { useEffect, useRef, useState } from 'react';
import { shiftBounds, snapToGrid, getLegalWindow, minToTime } from '../algorithm';
import { axisLabelMinToTime } from '../timeFormat';
import { BREAK_COLORS, BREAK_LABEL } from '../types';
import type { BreakSlot, BreakType, ScheduledEmployee, ScheduleMode } from '../types';

interface DragState {
  empId: string;
  type: BreakType;
  duration: number;
  origStart: number;
  /** Coordenada X al pointerdown (para distinguir tap vs drag en móvil) */
  startClientX: number;
  /** true si el dedo se movió más del umbral */
  moved: boolean;
}

/** px de movimiento antes de considerar drag (evita "Fuera del turno" por micro-toques) */
const MOBILE_DRAG_THRESHOLD_PX = 14;

interface Ghost {
  empId: string;
  type: BreakType;
  x1: number;
  x2: number;
  valid: boolean;
}

interface MobileAdjust {
  empId: string;
  type: BreakType;
  empName: string;
  current: number;
  duration: number;
}

interface Props {
  scheduled: ScheduledEmployee[];
  widthAvail: number;
  onBreakOverride: (empId: string, type: BreakType, startMin: number) => void;
  scheduleMode?: ScheduleMode;
}

function useIsMobile() {
  const [mobile, setMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 640 : false,
  );
  useEffect(() => {
    const mql = window.matchMedia('(max-width: 640px)');
    const handler = (e: MediaQueryListEvent) => setMobile(e.matches);
    mql.addEventListener('change', handler);
    setMobile(mql.matches);
    return () => mql.removeEventListener('change', handler);
  }, []);
  return mobile;
}

function lockHostScroll(lock: boolean) {
  const host = document.querySelector('.timeline-host') as HTMLElement | null;
  if (!host) return;
  if (lock) {
    host.dataset.prevOverflow = host.style.overflowX || '';
    host.style.overflowX = 'hidden';
    host.classList.add('timeline-host--dragging');
  } else {
    host.style.overflowX = host.dataset.prevOverflow ?? '';
    delete host.dataset.prevOverflow;
    host.classList.remove('timeline-host--dragging');
  }
}

export function Timeline({ scheduled, widthAvail, onBreakOverride, scheduleMode = 'individual' }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [mobileAdjust, setMobileAdjust] = useState<MobileAdjust | null>(null);
  const [dropHint, setDropHint] = useState<string | null>(null);
  const isMobile = useIsMobile();

  useEffect(() => {
    if (!dropHint) return;
    const t = window.setTimeout(() => setDropHint(null), 2800);
    return () => window.clearTimeout(t);
  }, [dropHint]);

  useEffect(() => () => lockHostScroll(false), []);

  if (scheduled.length === 0) return null;

  const all = scheduled.flatMap(e => {
    const [em, xm] = shiftBounds(e.entry, e.exit);
    return [em, xm, ...e.breaks.flatMap(b => [b.start, b.end])];
  });
  const minT = Math.min(...all);
  const maxT = Math.max(...all);
  const range = Math.max(maxT - minT, 60);

  const LABEL_W = isMobile ? 90 : 150;
  const MARGIN = isMobile ? 8 : 20;
  const MIN_TL = isMobile ? 280 : 480;
  const TL_W = Math.max(MIN_TL, Math.min(widthAvail - LABEL_W - MARGIN * 2, 920));
  const dx = Math.max(MARGIN / 2, Math.floor((widthAvail - LABEL_W - TL_W) / 2));

  // Hits ≥ 44px: fila más alta en móvil
  const ROW_H = isMobile ? 52 : 44;
  const BREAK_PAD = isMobile ? 4 : 4;
  const BREAK_H = ROW_H - BREAK_PAD * 2;
  const AXIS_H = 34;
  const PAD_TOP = 12;

  const toX = (m: number) => dx + LABEL_W + ((m - minT) / range) * TL_W;
  const toMin = (svgX: number) => minT + ((svgX - dx - LABEL_W) / TL_W) * range;
  const totalH = PAD_TOP + scheduled.length * ROW_H + AXIS_H;

  const tickStart = Math.ceil(minT / 60) * 60;
  // En móvil, espaciar etiquetas para que no se solapen (rango ~8–16 h en pantalla estrecha)
  const pxPerHour = TL_W / Math.max(range / 60, 1);
  const labelStepMin = !isMobile ? 60
    : pxPerHour < 22 ? 180
    : pxPerHour < 36 ? 120
    : 60;
  const ticks: number[] = [];
  for (let t = tickStart; t <= maxT; t += 60) ticks.push(t);
  const labelTicks = ticks.filter(t => (t - tickStart) % labelStepMin === 0);

  function openMobileSheet(d: DragState) {
    const emp = scheduled.find(emp => emp.id === d.empId);
    if (!emp) return;
    setMobileAdjust({
      empId: d.empId,
      type: d.type,
      empName: emp.name,
      current: d.origStart,
      duration: d.duration,
    });
  }

  function isInShift(empId: string, type: BreakType, newStart: number): boolean {
    const emp = scheduled.find(e => e.id === empId);
    if (!emp) return false;
    const brk = emp.breaks.find(b => b.type === type);
    if (!brk) return false;
    const [em, xm] = shiftBounds(emp.entry, emp.exit);
    const s1End = emp.breaks.find(b => b.type === 'silla1')?.end ?? em + 75;
    const brEnd = emp.breaks.find(b => b.type === 'break')?.end ?? s1End;
    const { earliest, latest } = getLegalWindow(em, xm, type, s1End, brEnd, brk.duration);
    return newStart >= earliest && newStart + brk.duration <= xm && newStart <= latest;
  }

  function handlePointerDown(e: React.PointerEvent<SVGRectElement>, emp: ScheduledEmployee, brk: BreakSlot) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    lockHostScroll(true);
    setDropHint(null);
    dragRef.current = {
      empId: emp.id,
      type: brk.type,
      duration: brk.duration,
      origStart: brk.start,
      startClientX: e.clientX,
      moved: false,
    };
  }

  function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const d = dragRef.current;
    if (!d) return;
    e.preventDefault();

    const dist = Math.abs(e.clientX - d.startClientX);
    if (isMobile && !d.moved && dist < MOBILE_DRAG_THRESHOLD_PX) {
      return; // aún es un tap — no crear ghost ni intentar drop
    }
    d.moved = true;

    const svgEl = svgRef.current;
    if (!svgEl) return;
    const rect = svgEl.getBoundingClientRect();
    const svgX = e.clientX - rect.left;
    const rawMin = toMin(svgX);
    const snapped = snapToGrid(rawMin - d.duration / 2);
    const x1 = toX(snapped);
    const x2 = toX(snapped + d.duration);
    const inShift = isInShift(d.empId, d.type, snapped);
    setGhost({ empId: d.empId, type: d.type, x1, x2, valid: inShift });
  }

  function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
    const d = dragRef.current;
    dragRef.current = null;
    lockHostScroll(false);
    if (!d) { setGhost(null); return; }

    // Móvil: tap (o micro-movimiento) → controles ±5 (forma fiable de ajustar)
    if (isMobile && !d.moved) {
      openMobileSheet(d);
      setGhost(null);
      return;
    }

    const svgEl = svgRef.current;
    if (svgEl) {
      const rect = svgEl.getBoundingClientRect();
      const svgX = e.clientX - rect.left;
      const rawMin = toMin(svgX);
      const snapped = snapToGrid(rawMin - d.duration / 2);
      if (isInShift(d.empId, d.type, snapped)) {
        onBreakOverride(d.empId, d.type, snapped);
      } else if (isMobile) {
        // Drag fallido en móvil: abrir sheet en lugar de solo el error
        openMobileSheet(d);
        setDropHint('Usa ±5 min para ajustar con precisión');
      } else {
        setDropHint('Fuera del turno — no se guardó');
      }
    }
    setGhost(null);
  }

  function handleMobileNudge(delta: number) {
    if (!mobileAdjust) return;
    const newStart = mobileAdjust.current + delta;
    if (isInShift(mobileAdjust.empId, mobileAdjust.type, newStart)) {
      onBreakOverride(mobileAdjust.empId, mobileAdjust.type, newStart);
      setMobileAdjust(prev => prev ? { ...prev, current: newStart } : null);
      setDropHint(null);
    } else {
      setDropHint('Límite del turno o del orden de descansos');
    }
  }

  const truncName = (name: string, max: number) =>
    name.length > max ? name.slice(0, max - 1) + '…' : name;

  return (
    <div className="timeline-canvas-wrap">
      <svg
        ref={svgRef}
        width={dx + LABEL_W + TL_W + MARGIN}
        height={totalH}
        className="timeline-svg"
        style={{ display: 'block', minWidth: dx + LABEL_W + TL_W, touchAction: ghost ? 'none' : 'manipulation' }}
        role="img"
        aria-label="Timeline de descansos"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {scheduled.map((_, i) => (
          <rect
            key={i}
            x={dx + LABEL_W} y={PAD_TOP + i * ROW_H}
            width={TL_W} height={ROW_H}
            style={{ fill: i % 2 === 0 ? 'var(--tl-row-even)' : 'var(--tl-row-odd)' }}
          />
        ))}

        {ticks.map(t => (
          <line key={`v${t}`}
            x1={toX(t)} y1={PAD_TOP} x2={toX(t)} y2={PAD_TOP + scheduled.length * ROW_H}
            style={{ stroke: 'var(--tl-grid)' }} strokeWidth={1}
          />
        ))}

        {labelTicks.map(t => (
          <g key={`a${t}`}>
            <line
              x1={toX(t)} y1={PAD_TOP + scheduled.length * ROW_H}
              x2={toX(t)} y2={PAD_TOP + scheduled.length * ROW_H + 6}
              style={{ stroke: 'var(--tl-axis-tick)' }} strokeWidth={1}
            />
            <text
              x={toX(t)} y={PAD_TOP + scheduled.length * ROW_H + 22}
              textAnchor="middle" fontSize={isMobile ? 9 : 10} fontFamily="var(--font-sans)"
              style={{ fill: 'var(--tl-axis-label)' }}
            >
              {axisLabelMinToTime(t)}
            </text>
          </g>
        ))}

        <line
          x1={dx + LABEL_W} y1={PAD_TOP + scheduled.length * ROW_H}
          x2={dx + LABEL_W + TL_W} y2={PAD_TOP + scheduled.length * ROW_H}
          style={{ stroke: 'var(--tl-axis)' }} strokeWidth={1}
        />

        {scheduled.map((emp, i) => {
          const y = PAD_TOP + i * ROW_H;
          const cy = y + ROW_H / 2;
          const areaPrefix = scheduleMode === 'mass' && emp.area
            ? `${emp.area.slice(0, 3)} · `
            : '';
          const nameRaw = `${areaPrefix}${emp.name}`;
          const maxChars = isMobile ? 12 : 22;
          const lbl = truncName(nameRaw, maxChars);
          const [emPx, xmPx] = shiftBounds(emp.entry, emp.exit);
          const ex = toX(emPx);
          const sx = toX(xmPx);

          return (
            <g key={emp.id}>
              <text
                x={dx + LABEL_W - 4} y={cy + 4}
                textAnchor="end" fontSize={isMobile ? 10 : 12} fontFamily="var(--font-sans)" fontWeight={400}
                style={{ fill: emp.hasConflict ? 'var(--red)' : emp.hasOverlap ? 'var(--amber)' : 'var(--tl-emp-label)' }}
              >
                {lbl}
              </text>
              {!isMobile && emp.offset !== 0 && (
                <text
                  x={dx + LABEL_W - 8} y={cy + 16}
                  textAnchor="end" fontSize={9} fontFamily="var(--font-mono)"
                  style={{ fill: 'var(--tl-offset)' }}
                >
                  {emp.offset > 0 ? `+${emp.offset}` : emp.offset}m
                </text>
              )}

              <rect
                x={ex} y={y + ROW_H * 0.36}
                width={Math.max(sx - ex, 2)} height={ROW_H * 0.28}
                style={{ fill: 'var(--tl-shift-bar)' }}
              />

              {emp.breaks.map((brk, j) => {
                const isDragging = ghost?.empId === emp.id && ghost.type === brk.type;
                const x1 = toX(brk.start);
                const x2 = Math.max(toX(brk.end), x1 + 4);
                const col = brk.conflict ? 'var(--red)' : BREAK_COLORS[brk.type];
                const hitW = Math.max(x2 - x1, isMobile ? 44 : x2 - x1);
                const hitX = x1 - Math.max(0, (hitW - (x2 - x1)) / 2);
                return (
                  <g key={j}>
                    {isMobile && hitW > x2 - x1 && (
                      <rect
                        x={hitX} y={y + BREAK_PAD}
                        width={hitW} height={BREAK_H}
                        fill="transparent"
                        style={{ touchAction: 'none' }}
                        onPointerDown={ev => handlePointerDown(ev, emp, brk)}
                      />
                    )}
                    <rect
                      x={x1} y={y + BREAK_PAD}
                      width={x2 - x1} height={BREAK_H}
                      style={{
                        fill: col,
                        cursor: 'grab',
                        opacity: isDragging ? 0.4 : 1,
                        touchAction: 'none',
                      }}
                      role="slider"
                      aria-label={`${brk.type} de ${emp.name}`}
                      aria-valuenow={brk.start}
                      onPointerDown={ev => handlePointerDown(ev, emp, brk)}
                    />
                    {brk.isOverride && (
                      <rect
                        x={x1} y={y + BREAK_PAD}
                        width={x2 - x1} height={BREAK_H}
                        fill="none"
                        stroke="rgba(255,255,255,0.55)"
                        strokeWidth={1.5}
                        strokeDasharray="3 2"
                        style={{ pointerEvents: 'none' }}
                      />
                    )}
                    {brk.conflict && (
                      <rect
                        x={x1} y={y + BREAK_PAD}
                        width={x2 - x1} height={BREAK_H}
                        fill="none"
                        style={{ stroke: 'var(--red)', pointerEvents: 'none' }}
                        strokeWidth={2}
                      />
                    )}
                    {brk.overlap && !brk.conflict && (
                      <rect
                        x={x1} y={y + BREAK_PAD}
                        width={x2 - x1} height={BREAK_H}
                        fill="none"
                        stroke="var(--amber)"
                        strokeWidth={2}
                        strokeDasharray="4 2"
                        style={{ pointerEvents: 'none' }}
                      />
                    )}
                    {x2 - x1 > 32 && (
                      <text
                        x={(x1 + x2) / 2} y={cy + 4}
                        textAnchor="middle" fontSize={10} fontWeight={700}
                        fontFamily="var(--font-sans)"
                        style={{ fill: 'var(--tl-break-text)', pointerEvents: 'none' }}
                      >
                        {brk.duration}m
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}

        {ghost && (() => {
          const empIdx = scheduled.findIndex(e => e.id === ghost.empId);
          if (empIdx < 0) return null;
          const y = PAD_TOP + empIdx * ROW_H;
          const col = ghost.valid ? BREAK_COLORS[ghost.type] : 'var(--red)';
          return (
            <rect
              x={ghost.x1} y={y + BREAK_PAD}
              width={Math.max(ghost.x2 - ghost.x1, 4)} height={BREAK_H}
              style={{ fill: col, opacity: 0.65, pointerEvents: 'none' }}
            />
          );
        })()}
      </svg>

      {dropHint && (
        <p className="tl-drop-hint" role="status" aria-live="polite">{dropHint}</p>
      )}

      {mobileAdjust && (
        <div className="tl-mobile-adjust" role="dialog" aria-label="Ajustar descanso">
          <div className="tl-ma-head">
            <span className="tl-ma-title">
              {BREAK_LABEL[mobileAdjust.type]} · {mobileAdjust.empName.length > 18
                ? mobileAdjust.empName.slice(0, 17) + '…'
                : mobileAdjust.empName}
            </span>
            <button type="button" className="tl-ma-close" onClick={() => setMobileAdjust(null)} aria-label="Cerrar">✕</button>
          </div>
          <div className="tl-ma-time mono">
            {minToTime(mobileAdjust.current)} – {minToTime(mobileAdjust.current + mobileAdjust.duration)}
          </div>
          <div className="tl-ma-btns">
            <button
              type="button"
              className="tl-ma-btn"
              onClick={() => handleMobileNudge(-5)}
              disabled={!isInShift(mobileAdjust.empId, mobileAdjust.type, mobileAdjust.current - 5)}
              aria-label="Mover 5 minutos antes"
            >
              −5 min
            </button>
            <button
              type="button"
              className="tl-ma-btn"
              onClick={() => handleMobileNudge(5)}
              disabled={!isInShift(mobileAdjust.empId, mobileAdjust.type, mobileAdjust.current + 5)}
              aria-label="Mover 5 minutos después"
            >
              +5 min
            </button>
          </div>
          <p className="tl-ma-hint">En teléfono: toca un descanso y usa ±5 min</p>
        </div>
      )}
    </div>
  );
}
