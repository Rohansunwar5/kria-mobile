import type { Streak } from '@/api/career';

/**
 * The weekly streak and milestone dates, read in India time (Asia/Kolkata, a
 * fixed +05:30) whatever the phone's own time zone, so every phone agrees
 * with the server. Everything here works on UTC fields after the shift;
 * never the phone's local getters.
 */
const DAY = 86_400_000;
const IST = 330 * 60_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ist = (t: number) => new Date(t + IST);

/** The Monday (India time) of the week `now` falls in, as 'YYYY-MM-DD'. */
export function istWeekStart(now: Date): string {
  const d = ist(now.getTime());
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10);
}

/** The India-time weekday of `now`: 0 Sunday … 6 Saturday. */
export const istWeekday = (now: Date) => ist(now.getTime()).getUTCDay();

/** "14 Sep 2026", the India calendar date of an ISO time. */
export function formatIstDate(iso: string): string {
  const d = ist(Date.parse(iso));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "Week of 19 Oct": the Monday of the strip's first slot, 7 weeks before `weekStart`. */
export function weekOfLabel(weekStart: string): string {
  const d = new Date(Date.parse(weekStart) - 49 * DAY);
  return `Week of ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export type SlotKind = 'run' | 'past' | 'off' | 'cur' | 'open';

/** The current run's cells (it ends at this week if played, else last week); null under 2 cells, which get no pill. */
export function streakRun(weeks: boolean[], current: number): { start: number; end: number } | null {
  const end = weeks[7] ? 7 : 6;
  const len = Math.min(current, end + 1);
  return len < 2 ? null : { start: end - len + 1, end };
}

/** How each of the 8 slots draws, oldest first. */
export function slotKinds(weeks: boolean[], current: number): SlotKind[] {
  const run = streakRun(weeks, current);
  return weeks.map((played, i) => {
    if (i === 7) return played ? 'cur' : 'open';
    if (run && i >= run.start && i <= run.end) return 'run';
    return played ? 'past' : 'off';
  });
}

/** The strip as one accessible element. */
export function slotsLabel(weeks: boolean[]): string {
  return `Played ${weeks.filter(Boolean).length} of the last ${weeks.length} weeks. This week: ${weeks[7] ? 'played' : 'not yet'}.`;
}

export const weeksInARow = (n: number) => `${n === 1 ? 'week' : 'weeks'} in a row`;

/** The line under the Profile strip. */
export function streakLine(s: Streak): string {
  if (s.weeks[7]) return 'This week counts.';
  return s.current >= 1 ? 'This week is open until Sunday.' : 'Play a match this week to start a new streak.';
}
