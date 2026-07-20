import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AREAS } from '../areas';
import type { VipHorario, ImportResult, ParseResult } from '../import/types';
import { extractPdfFragments } from '../import/extractPdfText';
import { parseVipPdf }         from '../import/parseVipPdf';
import { parseVipJson }        from '../import/parseVipJson';
import { parseVipText }        from '../import/parseVipText';

interface Props {
  onImport: (horario: VipHorario, fecha: string, replace: boolean, allowedAreas?: string[]) => ImportResult;
  onImportComplete?: () => void;
}

type Mode   = 'pdf' | 'text' | 'json';
type Status = 'idle' | 'loading' | 'parsed' | 'done' | 'error';

const ALL_AREAS = AREAS as unknown as readonly string[];

export function ImportSchedulePanel({ onImport, onImportComplete }: Props) {
  const [open, setOpen]             = useState(false);
  const [mode, setMode]             = useState<Mode>('pdf');
  const [raw, setRaw]               = useState('');
  const [parsed, setParsed]         = useState<VipHorario | null>(null);
  const [fecha, setFecha]           = useState('');
  const [replace, setReplace]       = useState(false);
  const [selAreas, setSelAreas]     = useState<string[]>([]);
  const [status, setStatus]         = useState<Status>('idle');
  const [error, setError]           = useState<string | null>(null);
  const [result, setResult]         = useState<ImportResult | null>(null);
  const fileRef                     = useRef<HTMLInputElement>(null);

  function reset() {
    setRaw(''); setParsed(null); setFecha('');
    setStatus('idle'); setError(null); setResult(null);
    setSelAreas([]); setReplace(false);
    if (fileRef.current) fileRef.current.value = '';
  }

  function applyParseResult(res: ParseResult) {
    if (!res.ok || !res.horario) {
      setError(res.error ?? 'No se pudo leer el horario. Verifica que sea un PDF de C. VIP.');
      setStatus('error');
      return;
    }
    setParsed(res.horario);
    setFecha(res.horario.dates[0] ?? res.horario.period_start ?? '');
    // Opt-in: ninguna área seleccionada al inicio (rojo → usuario marca en verde)
    setSelAreas([]);
    setStatus('parsed');
  }

  async function handlePdfFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsed(null); setError(null); setResult(null);
    setStatus('loading');
    try {
      const fragments = await extractPdfFragments(file);
      applyParseResult(parseVipPdf(fragments));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Error al leer el PDF: ${msg}`);
      setStatus('error');
    }
  }

  function handleTextFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      setRaw((ev.target?.result as string) ?? '');
      setParsed(null); setError(null); setResult(null); setStatus('idle');
    };
    reader.readAsText(file, 'utf-8');
  }

  function handleManualParse() {
    setError(null); setResult(null);
    try {
      const res = mode === 'json'
        ? parseVipJson(JSON.parse(raw))
        : parseVipText(raw);
      applyParseResult(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(`Error al parsear: ${msg}`);
      setStatus('error');
    }
  }

  function handleImport() {
    if (!parsed || selAreas.length === 0) return;
    const res = onImport(parsed, fecha, replace, selAreas);
    setResult(res);
    setStatus('done');
    if (res.imported > 0) onImportComplete?.();
  }

  function toggleArea(area: string) {
    setSelAreas(prev =>
      prev.includes(area) ? prev.filter(a => a !== area) : [...prev, area],
    );
  }

  function toggleAll(available: string[]) {
    setSelAreas(prev =>
      available.every(a => prev.includes(a)) ? [] : [...available],
    );
  }

  // Áreas disponibles en la fecha seleccionada
  const areasEnFecha = parsed
    ? [...new Set(parsed.shifts.filter(s => s.fecha === fecha).map(s => s.area))]
        .filter(a => ALL_AREAS.includes(a))
        .sort()
    : [];

  const countForFecha = parsed
    ? parsed.shifts.filter(s => s.fecha === fecha && selAreas.includes(s.area)).length
    : 0;

  function closeModal() {
    reset();
    setOpen(false);
  }

  // Portal a body: evita que backdrop-filter/transform del left-panel
  // (Y2K, Glass, etc.) rompan position:fixed y descentren el modal.
  const modal = open ? createPortal(
    <>
      <div
        className="import-backdrop"
        aria-hidden="true"
        onClick={closeModal}
      />
      <div className="import-panel" role="dialog" aria-modal="true" aria-label="Importar horario VIP">

        {/* Header */}
        <div className="import-panel__header">
          <h3 className="import-panel__title">Importar Horario VIP</h3>
          <button
            type="button"
            className="import-panel__close"
            onClick={closeModal}
            aria-label="Cerrar"
          >✕</button>
        </div>

        <div className="import-panel__body">

          {/* Tabs */}
          <div className="import-mode-tabs" role="tablist">
            {(['pdf', 'text', 'json'] as Mode[]).map(m => (
              <button
                key={m}
                role="tab"
                type="button"
                className={`import-tab${mode === m ? ' import-tab--active' : ''}`}
                aria-selected={mode === m}
                onClick={() => { setMode(m); reset(); }}
              >
                {m === 'pdf' ? 'PDF' : m === 'text' ? 'Texto' : 'JSON'}
              </button>
            ))}
          </div>

          {/* ── Modo PDF ───────────────────────────────────────────────────── */}
          {mode === 'pdf' && (
            <div className="import-input-area">
              <label className="import-label" htmlFor="import-pdf-file">
                Sube el PDF del horario C. VIP:
              </label>
              <input
                ref={fileRef}
                id="import-pdf-file"
                type="file"
                accept=".pdf,application/pdf"
                className="import-file-input"
                onChange={handlePdfFile}
                disabled={status === 'loading'}
              />
              {status === 'loading' && (
                <div className="import-spinner" aria-live="polite">
                  <span className="import-spinner__dot" aria-hidden="true" />
                  Leyendo PDF…
                </div>
              )}
            </div>
          )}

          {/* ── Modo Texto ─────────────────────────────────────────────────── */}
          {mode === 'text' && (
            <div className="import-input-area">
              <label className="import-label" htmlFor="import-txt-file">
                Sube el .txt (pdftotext -layout) o pega el texto:
              </label>
              <input
                ref={fileRef}
                id="import-txt-file"
                type="file"
                accept=".txt,text/plain"
                className="import-file-input"
                onChange={handleTextFile}
              />
              <textarea
                className="import-textarea"
                value={raw}
                onChange={e => { setRaw(e.target.value); setStatus('idle'); setError(null); }}
                placeholder="Pega el texto del horario aquí..."
                rows={6}
                aria-label="Texto del horario"
              />
              <button
                type="button"
                className="btn-imp btn-imp--parse"
                disabled={!raw.trim()}
                onClick={handleManualParse}
              >Parsear</button>
            </div>
          )}

          {/* ── Modo JSON ──────────────────────────────────────────────────── */}
          {mode === 'json' && (
            <div className="import-input-area">
              <label className="import-label" htmlFor="import-json-file">
                Sube el JSON generado por el CLI o pégalo:
              </label>
              <input
                ref={fileRef}
                id="import-json-file"
                type="file"
                accept=".json,application/json"
                className="import-file-input"
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const r = new FileReader();
                  r.onload = ev => { setRaw((ev.target?.result as string) ?? ''); setStatus('idle'); setError(null); };
                  r.readAsText(f, 'utf-8');
                }}
              />
              <textarea
                className="import-textarea"
                value={raw}
                onChange={e => { setRaw(e.target.value); setStatus('idle'); setError(null); }}
                placeholder='{ "type": "vip_horario", "version": 1, ... }'
                rows={6}
                aria-label="JSON del horario"
              />
              <button
                type="button"
                className="btn-imp btn-imp--parse"
                disabled={!raw.trim()}
                onClick={handleManualParse}
              >Parsear</button>
            </div>
          )}

          {/* Error */}
          {error && <p className="import-error" role="alert">{error}</p>}

          {/* Info + configuración de importación */}
          {parsed && (status === 'parsed' || status === 'done') && (
            <div className="import-parsed-info">
              <p>
                <strong>{parsed.location_name}</strong>
                {parsed.week > 0 && <> — Semana {parsed.week}</>}
                <br />
                <span className="import-parsed-count">
                  {parsed.shifts.length} turno{parsed.shifts.length !== 1 ? 's' : ''} totales en el periodo
                </span>
              </p>

              {status === 'parsed' && (
                <>
                  {/* Selector de fecha */}
                  <label className="import-label" htmlFor="import-fecha">Día a importar:</label>
                  <select
                    id="import-fecha"
                    className="import-select"
                    value={fecha}
                    onChange={e => setFecha(e.target.value)}
                  >
                    {parsed.dates.map(d => {
                      const total = parsed.shifts.filter(s => s.fecha === d).length;
                      return (
                        <option key={d} value={d}>
                          {d}  ({total} empleado{total !== 1 ? 's' : ''})
                        </option>
                      );
                    })}
                  </select>

                  {/* Filtro por área */}
                  {areasEnFecha.length > 0 && (
                    <div className="import-area-filter">
                      <div className="import-area-filter__head">
                        <span className="import-label" style={{ margin: 0 }}>
                          Elige áreas
                          <span className="import-area-hint">rojo = no · verde = sí</span>
                          <span className="import-area-count">
                            {countForFecha} empleado{countForFecha !== 1 ? 's' : ''}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="import-area-toggle-all"
                          onClick={() => toggleAll(areasEnFecha)}
                        >
                          {areasEnFecha.every(a => selAreas.includes(a)) ? 'Ninguna' : 'Todas'}
                        </button>
                      </div>
                      <div className="import-area-grid">
                        {areasEnFecha.map(area => {
                          const cnt = parsed.shifts.filter(s => s.fecha === fecha && s.area === area).length;
                          const checked = selAreas.includes(area);
                          return (
                            <label
                              key={area}
                              className={`import-area-chip${checked ? ' import-area-chip--on' : ' import-area-chip--off'}`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleArea(area)}
                                className="import-area-chip__input"
                              />
                              <span className="import-area-chip__label">{area}</span>
                              <span className="import-area-chip__count">{cnt}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Checkbox reemplazar */}
                  <label className="import-checkbox-label">
                    <input
                      type="checkbox"
                      checked={replace}
                      onChange={e => setReplace(e.target.checked)}
                    />
                    Reemplazar empleados actuales
                  </label>
                </>
              )}

              {/* Advertencias del parser */}
              {parsed.warnings.length > 0 && (
                <details className="import-warnings">
                  <summary>{parsed.warnings.length} advertencia{parsed.warnings.length !== 1 ? 's' : ''} del parser</summary>
                  <ul>
                    {parsed.warnings.map((w, i) => (
                      <li key={i}><strong>PS {w.ps}</strong> ({w.fecha}): {w.message}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}

          {/* Resultado */}
          {result && status === 'done' && (
            <div className="import-result" role="status">
              <p>
                ✓ <strong>{result.imported}</strong> empleado{result.imported !== 1 ? 's' : ''} importado{result.imported !== 1 ? 's' : ''}{result.skipped > 0 ? ` · ${result.skipped} omitido${result.skipped !== 1 ? 's' : ''}` : ''}.
              </p>
              {result.warnings.length > 0 && (
                <details className="import-warnings">
                  <summary>{result.warnings.length} advertencia{result.warnings.length !== 1 ? 's' : ''}</summary>
                  <ul>
                    {result.warnings.map((w, i) => (
                      <li key={i}><strong>PS {w.ps}</strong> ({w.fecha}): {w.message}</li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="import-panel__footer">
          {status === 'parsed' && (
            <button
              type="button"
              className="btn-imp btn-imp--import"
              disabled={!fecha || selAreas.length === 0}
              onClick={handleImport}
            >
              Generar descansos
              {selAreas.length > 0 && selAreas.length < areasEnFecha.length
                ? ` (${selAreas.length} área${selAreas.length !== 1 ? 's' : ''})`
                : ''}
            </button>
          )}
          {status === 'done' && (
            <button type="button" className="btn-imp btn-imp--reset" onClick={reset}>
              Importar otro
            </button>
          )}
          <button
            type="button"
            className="btn-imp btn-imp--cancel"
            onClick={closeModal}
          >
            Cerrar
          </button>
        </div>
      </div>
    </>,
    document.body,
  ) : null;

  return (
    <>
      <button
        type="button"
        className="btn-import-trigger"
        onClick={() => setOpen(true)}
        aria-label="Importar horarios desde PDF"
        title="Importar horario C. VIP"
        aria-expanded={open}
      >
        ↑ Importar VIP
      </button>
      {modal}
    </>
  );
}
