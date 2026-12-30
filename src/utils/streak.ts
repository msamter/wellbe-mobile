import { MoodEntry } from '../types/wellbe';
import { toLocalDateKey } from '../data/wellbeData';

/**
 * Computes the user's consecutive-day check-in streak anchored at local noon
 * so DST 23h/25h transitions never skip or duplicate a calendar day.
 */
export function computeActiveStreak(entries: MoodEntry[], todayKey?: string): number {
  if (entries.length === 0) return 0;
  const uniqueDates = new Set(entries.map((e) => e.dateKey));
  let streak = 0;
  let cursor: Date;
  if (todayKey && /^\d{4}-\d{2}-\d{2}$/.test(todayKey)) {
    const [y, m, d] = todayKey.split('-').map(Number);
    cursor = new Date(y, m - 1, d, 12, 0, 0, 0);
  } else {
    cursor = new Date();
    cursor.setHours(12, 0, 0, 0);
  }
  if (!uniqueDates.has(toLocalDateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (uniqueDates.has(toLocalDateKey(cursor)) && streak < 3650) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
