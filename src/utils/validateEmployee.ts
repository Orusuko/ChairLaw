import type { ScheduleMode } from '../types';
import { shiftBounds } from '../algorithm';
import { validTime } from '../timeFormat';
import { isValidArea } from '../areas';
import type { EmployeeFormData, FormFieldErr } from '../hooks/useEmployees';

export function validateEmployeeData(
  data: EmployeeFormData,
  mode: ScheduleMode = 'individual',
): FormFieldErr {
  const { name, entry, exit, area } = data;
  if (!name.trim()) return 'name';
  if (!validTime(entry)) return 'entry';
  if (!validTime(exit)) return 'exit';
  if (shiftBounds(entry, exit)[2] <= 0) return 'exit';
  if (mode === 'mass' && !isValidArea(area)) return 'area';
  return null;
}
