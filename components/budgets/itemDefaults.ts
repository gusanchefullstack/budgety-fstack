import type { ItemView } from "@/lib/domain/budgetModel";
import { trimDecimal } from "@/lib/domain/entities";

// An item as the strings ItemForm shows.
export function itemDefaults(item: ItemView): Record<string, string> {
  const s = (value: number | string | null) => (value === null ? "" : String(value));
  return {
    name: item.name,
    categoryId: item.categoryId,
    frequency: item.frequency,
    amount: trimDecimal(item.amount),
    expectedDate: s(item.expectedDate),
    weekday: s(item.weekday),
    dayOfMonth: s(item.dayOfMonth),
    month: s(item.month),
    intervalN: s(item.intervalN),
    intervalUnit: s(item.intervalUnit),
    startDate: item.startDate,
    endDate: item.endDate,
    counterpartyId: s(item.payorId ?? item.providerId),
  };
}
