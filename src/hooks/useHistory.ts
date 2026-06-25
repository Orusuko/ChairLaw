import { useState } from 'react';

const MAX_HISTORY = 30;

interface HistoryState<T> {
  past: T[];
  current: T;
  future: T[];
}

/**
 * Hook genérico de undo/redo.
 * `set` acepta un valor directo o una función actualizadora (igual que setState).
 */
export function useHistory<T>(initial: T) {
  const [history, setHistory] = useState<HistoryState<T>>({
    past:    [],
    current: initial,
    future:  [],
  });

  function set(next: T | ((prev: T) => T)) {
    setHistory(h => {
      const nextVal = typeof next === 'function'
        ? (next as (prev: T) => T)(h.current)
        : next;
      return {
        past:    [...h.past.slice(-(MAX_HISTORY - 1)), h.current],
        current: nextVal,
        future:  [],
      };
    });
  }

  function undo() {
    setHistory(h => {
      if (h.past.length === 0) return h;
      return {
        past:    h.past.slice(0, -1),
        current: h.past[h.past.length - 1],
        future:  [h.current, ...h.future],
      };
    });
  }

  function redo() {
    setHistory(h => {
      if (h.future.length === 0) return h;
      return {
        past:    [...h.past, h.current],
        current: h.future[0],
        future:  h.future.slice(1),
      };
    });
  }

  return {
    value:   history.current,
    set,
    undo,
    redo,
    canUndo: history.past.length   > 0,
    canRedo: history.future.length > 0,
  };
}
