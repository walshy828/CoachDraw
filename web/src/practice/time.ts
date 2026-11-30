import type { PracticeItem } from '../../../shared/types';

/** "18:00" + 75 → "19:15" (wraps past midnight). */
export function addMinutes(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/** 24h → "6:15 PM" for coaches and parents. */
export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export const totalMinutes = (items: PracticeItem[]) => items.reduce((s, i) => s + (i.minutes || 0), 0);

/** Start time of each slot when the practice has a start time. */
export function slotTimes(start: string, items: PracticeItem[]): string[] | null {
  if (!start) return null;
  let at = 0;
  return items.map((i) => {
    const t = addMinutes(start, at);
    at += i.minutes || 0;
    return t;
  });
}

export function longDate(ymd: string): string {
  if (!ymd) return '';
  const d = new Date(`${ymd}T12:00:00`);
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
