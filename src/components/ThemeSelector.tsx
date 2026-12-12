import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { THEMES } from "../themes";
import type { ThemeId } from "../themes";

interface Props {
  theme: ThemeId;
  onChange: (id: ThemeId) => void;
}

export function ThemeSelector({ theme, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelStyle, setPanelStyle] = useState<React.CSSProperties>({});
  const current = THEMES.find((t) => t.id === theme) ?? THEMES[0];

  // P0-E: calcular posición del panel portal desde el trigger
  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const isMobile = window.innerWidth <= 640;

    if (isMobile) {
      // Bottom-sheet estable en móvil
      setPanelStyle({
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        top: "auto",
        borderRadius: "var(--radius-md) var(--radius-md) 0 0",
        maxHeight: "70vh",
        minWidth: "unset",
        zIndex: 500,
      });
    } else {
      // Desktop: posicionar debajo del trigger alineado a la derecha
      setPanelStyle({
        position: "fixed",
        top: rect.bottom + 6,
        right: Math.max(8, window.innerWidth - rect.right),
        left: "auto",
        bottom: "auto",
        borderRadius: "var(--radius-md)",
        maxHeight: "420px",
        minWidth: "min(340px, calc(100vw - 16px))",
        zIndex: 500,
      });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    function handleScroll(e: Event) {
      // Si el scroll ocurre dentro del panel de temas, permitirlo libremente
      if (
        panelRef.current &&
        (e.target === panelRef.current ||
          panelRef.current.contains(e.target as Node))
      ) {
        return;
      }
      // Si el scroll ocurre en la página externa, actualizar la posición para mantenerlo anclado
      updatePosition();
    }

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [open, updatePosition]);

  // Cerrar al click fuera del panel o trigger
  useEffect(() => {
    if (!open) return;
    function handleOutside(e: PointerEvent) {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      )
        return;
      setOpen(false);
    }
    document.addEventListener("pointerdown", handleOutside);
    return () => document.removeEventListener("pointerdown", handleOutside);
  }, [open]);

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") setOpen(false);
  }

  const panel = open
    ? createPortal(
        <div
          ref={panelRef}
          className="theme-panel"
          role="listbox"
          aria-label="Seleccionar tema"
          aria-activedescendant={`theme-opt-${theme}`}
          style={panelStyle}
          onKeyDown={handleKey}
        >
          <div className="theme-grid">
            {THEMES.map((t) => (
              <button
                key={t.id}
                id={`theme-opt-${t.id}`}
                type="button"
                className={`theme-card${t.id === theme ? " theme-card--active" : ""}`}
                role="option"
                aria-selected={t.id === theme}
                onClick={() => {
                  onChange(t.id as ThemeId);
                  setOpen(false);
                }}
              >
                <div className="theme-card-swatches" aria-hidden="true">
                  {t.swatches.map((c, i) => (
                    <span
                      key={i}
                      className="theme-card-strip"
                      style={{ background: c }}
                    />
                  ))}
                </div>
                <span className="theme-card-name">{t.label}</span>
              </button>
            ))}
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="theme-selector no-screenshot" onKeyDown={handleKey}>
      <button
        ref={triggerRef}
        type="button"
        className="theme-trigger"
        aria-label={`Tema actual: ${current.label}. Abrir selector de temas`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="theme-trigger-swatches" aria-hidden="true">
          {current.swatches.slice(0, 3).map((c, i) => (
            <span
              key={i}
              className="theme-swatch-dot"
              style={{ background: c }}
            />
          ))}
        </span>
        <span className="theme-trigger-label">{current.label}</span>
        <span className="theme-trigger-arrow" aria-hidden="true">
          {open ? "▲" : "▼"}
        </span>
      </button>
      {panel}
    </div>
  );
}
