import { useState } from 'react';
import type { Employee, BreakType, ScheduleMode } from '../types';
import { normalizeArea } from '../areas';
import { validateEmployeeData } from '../utils/validateEmployee';
import { useHistory } from './useHistory';
import type { VipHorario, ImportResult } from '../import/types';
import { mapToEmployees } from '../import/mapToEmployees';

export interface EmployeeFormData {
  name: string;
  entry: string;
  exit: string;
  area?: string;
}

export type FormFieldErr = 'name' | 'entry' | 'exit' | 'area' | null;

export function useEmployees() {
  const {
    value: employees,
    set: setEmployees,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useHistory<Employee[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);

  function addEmployee(data: EmployeeFormData, mode: ScheduleMode = 'individual'): FormFieldErr {
    const err = validateEmployeeData(data, mode);
    if (err) return err;

    setEmployees(prev => [
      ...prev,
      {
        id: crypto.randomUUID(),
        name: data.name.trim(),
        entry: data.entry,
        exit: data.exit,
        offset: 0,
        area: mode === 'mass' ? normalizeArea(data.area) : undefined,
      },
    ]);
    return null;
  }

  function removeEmployee(id: string) {
    setEmployees(prev => prev.filter(e => e.id !== id));
    if (editingId === id) setEditingId(null);
  }

  function nudgeOffset(id: string, delta: number) {
    setEmployees(prev =>
      prev.map(e =>
        e.id === id
          ? { ...e, offset: Math.max(-60, Math.min(120, e.offset + delta)) }
          : e,
      ),
    );
  }

  function startEdit(id: string) {
    setEditingId(id);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  function saveEdit(id: string, data: EmployeeFormData, mode: ScheduleMode = 'individual'): FormFieldErr {
    const err = validateEmployeeData(data, mode);
    if (err) return err;

    setEmployees(prev =>
      prev.map(e =>
        e.id === id
          ? {
              ...e,
              name: data.name.trim(),
              entry: data.entry,
              exit: data.exit,
              area: mode === 'mass' ? normalizeArea(data.area) : e.area,
              breakOverrides: {},
              needsHours: false,
            }
          : e,
      ),
    );
    setEditingId(null);
    return null;
  }

  /** Precarga desde CinemaQuote (nombres listos; horas pendientes). */
  function seedFromCinemaQuote(list: Employee[], replace = true) {
    if (list.length === 0) return;
    if (replace) setEmployees(() => list);
    else setEmployees(prev => [...prev, ...list]);
  }

  function setBreakOverride(empId: string, type: BreakType, startMin: number) {
    setEmployees(prev =>
      prev.map(e =>
        e.id === empId
          ? { ...e, breakOverrides: { ...e.breakOverrides, [type]: startMin } }
          : e,
      ),
    );
  }

  function clearBreakOverrides(empId: string) {
    setEmployees(prev =>
      prev.map(e =>
        e.id === empId ? { ...e, breakOverrides: {} } : e,
      ),
    );
  }

  /**
   * Importa empleados desde un VipHorario para la fecha indicada.
   * @param replace      true → reemplaza la lista completa; false (default) → agrega omitiendo duplicados
   * @param allowedAreas Si se especifica, solo importa empleados con esas áreas
   */
  function importEmployees(
    horario: VipHorario,
    fecha?: string,
    options: { replace?: boolean; allowedAreas?: string[] } = {},
  ): ImportResult {
    const { employees: newEmps, result } = mapToEmployees(
      horario,
      fecha,
      options.replace ? [] : employees,
      options.allowedAreas,
    );
    if (newEmps.length > 0) {
      if (options.replace) {
        setEmployees(() => newEmps);
      } else {
        setEmployees(prev => [...prev, ...newEmps]);
      }
    }
    return result;
  }

  function duplicateEmployee(id: string) {
    setEmployees(prev => {
      const emp = prev.find(e => e.id === id);
      if (!emp) return prev;
      const copy: Employee = {
        ...emp,
        id: crypto.randomUUID(),
        name: emp.name.endsWith(' (copia)') ? emp.name : `${emp.name} (copia)`,
        breakOverrides: {},
      };
      const idx = prev.findIndex(e => e.id === id);
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)];
    });
  }

  return {
    employees,
    editingId,
    addEmployee,
    removeEmployee,
    nudgeOffset,
    startEdit,
    cancelEdit,
    saveEdit,
    seedFromCinemaQuote,
    setBreakOverride,
    clearBreakOverrides,
    duplicateEmployee,
    importEmployees,
    undo,
    redo,
    canUndo,
    canRedo,
  };
}
