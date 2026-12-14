import { thumbsCount } from './selectors';
import type { Reaction, TalkSlot } from './types';

export function orderSlots(slots: readonly TalkSlot[], reactions: readonly Reaction[]): TalkSlot[] {
  const thumbs = new Map(slots.map((slot) => [slot.id, thumbsCount(reactions, { slotId: slot.id })]));
  return slots
    .filter((slot) => slot.deleted_at === null)
    .sort((a, b) => {
      if (a.position !== null && b.position !== null) return a.position - b.position;
      if (a.position !== null) return -1;
      if (b.position !== null) return 1;
      return (thumbs.get(b.id) ?? 0) - (thumbs.get(a.id) ?? 0) || a.created_at.localeCompare(b.created_at);
    });
}

export function moveSlot(order: readonly string[], slotId: string, direction: -1 | 1): string[] {
  const index = order.indexOf(slotId);
  const target = index + direction;
  if (index === -1 || target < 0 || target >= order.length) return [...order];
  const next = [...order];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

export function schedule(slots: readonly TalkSlot[]): { offsets: Map<string, number>; totalMinutes: number } {
  const offsets = new Map<string, number>();
  let total = 0;
  for (const slot of slots) {
    offsets.set(slot.id, total);
    total += slot.duration_minutes;
  }
  return { offsets, totalMinutes: total };
}
