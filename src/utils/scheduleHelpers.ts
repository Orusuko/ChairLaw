import type { BreakSlot, BreakType } from '../types';

export function slotByType(brks: BreakSlot[], t: BreakType): BreakSlot | undefined {
  return brks.find(b => b.type === t);
}
