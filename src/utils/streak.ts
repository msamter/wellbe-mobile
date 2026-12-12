import { MoodEntry } from '../types/wellbe';
import { toLocalDateKey } from '../data/wellbeData';

/**
 * Computes the user's consecutive-day check-in streak anchored at local noon
 * so DST 23h/25h transitions never skip or duplicate a calendar day.
 */
export function computeActiveStreak(entries: MoodEntry[]): number {
  if (entries.length === 0) return 0;
  const uniqueDates = new Set(entries.map((e) => e.dateKey));
  let streak = 0;
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  if (!uniqueDates.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (uniqueDates.has(toLocalDateKey(cursor)) && streak < 3650) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
