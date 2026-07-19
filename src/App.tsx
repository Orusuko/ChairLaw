import { useEffect, useRef, useState } from 'react';
import { applySchedule } from './algorithm';
import type { BreakType } from './types';
import { BREAK_COLORS, BREAK_LABEL } from './types';
import { useTheme } from './hooks/useTheme';
import { useEmployees } from './hooks/useEmployees';
import { useScheduleMode } from './hooks/useScheduleMode';
import { AppHeader } from './components/AppHeader';
import { EmployeeForm } from './components/EmployeeForm';
import { EmployeeList } from './components/EmployeeList';
import { ScheduleTable } from './components/ScheduleTable';
import { Timeline } from './components/Timeline';
import { ImportSchedulePanel } from './components/ImportSchedulePanel';
import { buildCsv, downloadBlob, timestampForFile, exportPngExpanded } from './utils/export';
import { consumirSeedCinemaQuote, seedToEmployees } from './import/cinemaquoteSeed';
// Estilos importados desde main.tsx → styles/index.css

export default function App() {
  const { theme, setTheme } = useTheme();
  const { scheduleMode, setScheduleMode } = useScheduleMode();
  const {
    employees, editingId,
    addEmployee, removeEmployee, nudgeOffset,
    startEdit, cancelEdit, saveEdit,
    seedFromCinemaQuote,
    setBreakOverride, clearBreakOverrides,
    duplicateEmployee, importEmployees, undo, redo, canUndo, canRedo,
  } = useEmployees();

  const isMass = scheduleMode === 'mass';
  const scheduled = applySchedule(employees, scheduleMode);
  const conflicts  = scheduled.filter(e => e.hasConflict);
  const overlaps   = scheduled.filter(e => e.hasOverlap);
  const withBreaks = scheduled.filter(e => e.breaks.length > 0).length;
  const totalBreakMin = scheduled.reduce((s, e) => s + e.breaks.reduce((a, b) => a + b.duration, 0), 0);
  const pendingHours = employees.filter(e => e.needsHours);

  const timelineHostRef = useRef<HTMLDivElement>(null);
  const [timelineInnerW, setTimelineInnerW] = useState(900);
  const captureWideRef  = useRef<HTMLDivElement>(null);
  const captureTableRef = useRef<HTMLDivElement>(null!);
  const captureCardsRef = useRef<HTMLDivElement>(null!);
  const [exportErr, setExportErr] = useState<string | null>(null);
  const [seedInfo, setSeedInfo] = useState<{ fecha: string; area: string; n: number } | null>(null);

  /* Precarga desde CinemaQuote (hash #cq_seed= o localStorage) — una sola vez al montar */
  useEffect(() => {
    const seed = consumirSeedCinemaQuote();
    if (!seed) return;
    seedFromCinemaQuote(seedToEmployees(seed), true);
    setScheduleMode('mass');
    setSeedInfo({ fecha: seed.fecha, area: seed.area, n: seed.empleados.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tableRefs = { tableRef: captureTableRef, cardsRef: captureCardsRef };

  useEffect(() => {
    const el = timelineHostRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTimelineInnerW(Math.max(el.clientWidth, 400)));
    ro.observe(el);
    setTimelineInnerW(Math.max(el.clientWidth, 400));
    return () => ro.disconnect();
  }, []);

  // Atajos de teclado para Undo/Redo
  const undoRef = useRef(undo);
  const redoRef = useRef(redo);
  useEffect(() => { undoRef.current = undo; redoRef.current = redo; });
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const inInput = e.target instanceof HTMLInputElement
        || e.target instanceof HTMLTextAreaElement
        || e.target instanceof HTMLSelectElement;
      if (inInput) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z') {
        e.preventDefault();
        undoRef.current();
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) {
        e.preventDefault();
        redoRef.current();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const hasEmployees = employees.length > 0;
  const onErr = (msg: string) => setExportErr(msg);

  const missingArea = isMass ? employees.filter(e => !e.area) : [];

  return (
    <div className="app">
      <AppHeader
        employeeCount={employees.length}
        withBreaks={withBreaks}
        conflictCount={conflicts.length}
        overlapCount={overlaps.length}
        totalBreakMin={totalBreakMin}
        theme={theme}
        onThemeChange={setTheme}
        scheduleMode={scheduleMode}
        onScheduleModeChange={setScheduleMode}
      />

      <div className="app-body">
        <aside className="left-panel no-screenshot" aria-label="Panel de empleados">
          <div className="left-form">
            <div className="left-form-top">
              <p className="left-section-label" id="add-emp-label">NUEVO EMPLEADO</p>
              <div className="history-btns" aria-label="Historial">
                <button
                  type="button"
                  className="btn-history"
                  disabled={!canUndo}
                  onClick={undo}
                  aria-label="Deshacer (Ctrl+Z)"
                  title="Deshacer (Ctrl+Z)"
                >↶</button>
                <button
                  type="button"
                  className="btn-history"
                  disabled={!canRedo}
                  onClick={redo}
                  aria-label="Rehacer (Ctrl+Y)"
                  title="Rehacer (Ctrl+Y)"
                >↷</button>
              </div>
            </div>
            <EmployeeForm
              scheduleMode={scheduleMode}
              onSubmit={data => addEmployee(data, scheduleMode)}
            />
          </div>
          <div className="left-divider" />
          <ImportSchedulePanel
            onImport={(horario, fecha, replace, allowedAreas) =>
              importEmployees(horario, fecha, { replace, allowedAreas })
            }
            onImportComplete={() => setScheduleMode('mass')}
          />
          <div className="left-divider" />
          <EmployeeList
            employees={employees}
            scheduled={scheduled}
            editingId={editingId}
            scheduleMode={scheduleMode}
            onRemove={removeEmployee}
            onNudgeOffset={nudgeOffset}
            onStartEdit={startEdit}
            onCancelEdit={cancelEdit}
            onSaveEdit={(id, data) => saveEdit(id, data, scheduleMode)}
            onClearOverrides={clearBreakOverrides}
            onDuplicate={duplicateEmployee}
          />
        </aside>

        <main className="right-panel">
          {conflicts.length > 0 && (
            <div className="alert-bar" role="alert" aria-live="assertive">
              <strong>Descanso fuera de turno:</strong>{' '}
              {conflicts.map(e => e.name).join(', ')}
              {'  ·  '}Ajusta el offset o arrastra el break
            </div>
          )}

          {overlaps.length > 0 && (
            <div className="alert-bar alert-bar--overlap" role="alert" aria-live="polite">
              <strong>Traslape entre empleados:</strong>{' '}
              {overlaps.map(e => e.name).join(', ')}
              {'  ·  '}Arrastra para ajustar la posición
            </div>
          )}

          {isMass && missingArea.length > 0 && (
            <div className="alert-bar alert-bar--warn" role="alert">
              <strong>Sin área asignada:</strong>{' '}
              {missingArea.map(e => e.name).join(', ')}
              {'  ·  '}Edita cada empleado para asignarles área
            </div>
          )}

          {seedInfo && (
            <div className="alert-bar alert-bar--info" role="status">
              <strong>Desde Cuotas Propinas:</strong>{' '}
              {seedInfo.n} empleado{seedInfo.n !== 1 ? 's' : ''} · {seedInfo.area} · {seedInfo.fecha}
              {'  ·  '}
              {pendingHours.length > 0
                ? `Completa entrada/salida de ${pendingHours.length} pendiente${pendingHours.length !== 1 ? 's' : ''} (✎ en cada tarjeta).`
                : 'Todas las horas capturadas. Ya puedes revisar descansos.'}
              <button type="button" className="alert-close" onClick={() => setSeedInfo(null)} aria-label="Cerrar">✕</button>
            </div>
          )}

          {exportErr && (
            <div className="alert-bar alert-bar--warn" role="alert">
              {exportErr}
              <button type="button" className="alert-close" onClick={() => setExportErr(null)} aria-label="Cerrar">✕</button>
            </div>
          )}

          <div ref={captureWideRef} className="capture-wide">
            <div className="schedule-block-head">
              <h2 className="block-title">
                Horario Generado
                {isMass && <span className="block-title-badge">Masivo</span>}
              </h2>
              <div className="export-btns">
                <button type="button" className="btn-exp btn-exp--muted"
                  onClick={() => downloadBlob(`horarios_${timestampForFile()}.csv`, 'text/csv;charset=utf-8', buildCsv(scheduled, isMass))}>
                  Exportar CSV
                </button>
                <button type="button" className="btn-exp btn-exp--blue"
                  onClick={() => exportPngExpanded(captureWideRef.current, 'horarios_pc', hasEmployees, onErr)}>
                  Imagen PC / HD
                </button>
                <button type="button" className="btn-exp btn-exp--green"
                  onClick={() => exportPngExpanded(captureTableRef.current, 'horarios_tabla_movil', hasEmployees, onErr)}>
                  Tabla · teléfono
                </button>
                <button type="button" className="btn-exp btn-exp--wa"
                  onClick={() => exportPngExpanded(captureWideRef.current, 'horarios_whatsapp', hasEmployees, onErr)}>
                  Imagen WhatsApp
                </button>
              </div>
            </div>

            <ScheduleTable refs={tableRefs} scheduled={scheduled} scheduleMode={scheduleMode} />

            <div className="timeline-block-head">
              <h2 className="block-title">Timeline de Descansos</h2>
              <div className="timeline-legend" aria-label="Leyenda">
                {(['silla1', 'break', 'silla2'] as BreakType[]).map(t => (
                  <div key={t} className="tl-leg-item">
                    <span className="tl-dot" style={{ background: BREAK_COLORS[t] }} aria-hidden="true" />
                    <span>{BREAK_LABEL[t]}</span>
                  </div>
                ))}
              </div>
            </div>

            <div ref={timelineHostRef} className="timeline-host">
              <Timeline
                scheduled={scheduled}
                widthAvail={timelineInnerW}
                onBreakOverride={setBreakOverride}
                scheduleMode={scheduleMode}
              />
            </div>
          </div>

          <div className="print-footer no-screenshot">
            <button type="button" className="btn-print-bottom" onClick={() => window.print()}>
              Imprimir / PDF
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
