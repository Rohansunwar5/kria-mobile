import { formatIstDate, istWeekStart, slotKinds, slotsLabel, streakLine, streakRun, weekOfLabel, weeksInARow } from '@/lib/streakView';
import { streakNudge } from '@/lib/homeView';

// India time whatever the phone's zone: any read of the phone's local clock fails here.
// (A TZ override can't reach jest's sandboxed process.env, and this machine is in India anyway.)
const LOCAL = ['getDate', 'getDay', 'getMonth', 'getFullYear', 'getHours', 'getMinutes', 'getTimezoneOffset', 'toLocaleDateString', 'toLocaleString'] as const;
beforeAll(() => {
  for (const m of LOCAL) jest.spyOn(Date.prototype, m).mockImplementation(() => { throw new Error(`local-time getter ${m} used`); });
});
afterAll(() => jest.restoreAllMocks());

const T = true, F = false;
const stk = (current: number, thisWeek: boolean, weekStart = '2026-12-07') =>
  ({ current, best: 9, weeks: [T, T, F, T, T, T, T, thisWeek], weekStart });

test('dates read as the India calendar date', () => {
  expect(formatIstDate('2026-09-14T04:30:00.000Z')).toBe('14 Sep 2026');
  expect(formatIstDate('2026-09-13T18:30:00.000Z')).toBe('14 Sep 2026');
  expect(formatIstDate('2026-09-13T18:29:59.000Z')).toBe('13 Sep 2026');
});

test('week starts and the strip label', () => {
  expect(istWeekStart(new Date('2026-12-06T18:30:00Z'))).toBe('2026-12-07');
  expect(istWeekStart(new Date('2026-12-06T18:29:59Z'))).toBe('2026-11-30');
  expect(weekOfLabel('2026-12-07')).toBe('Week of 19 Oct');
});

test('slot kinds and the run', () => {
  expect(slotKinds(stk(5, T).weeks, 5)).toEqual(['past', 'past', 'off', 'run', 'run', 'run', 'run', 'cur']);
  expect(streakRun(stk(5, T).weeks, 5)).toEqual({ start: 3, end: 7 });
  expect(slotKinds(stk(4, F).weeks, 4)).toEqual(['past', 'past', 'off', 'run', 'run', 'run', 'run', 'open']);
  expect(streakRun(stk(4, F).weeks, 4)).toEqual({ start: 3, end: 6 });
  expect(slotKinds([T, T, T, T, T, F, F, F], 0)).toEqual(['past', 'past', 'past', 'past', 'past', 'off', 'off', 'open']);
  expect(streakRun([F, F, F, F, F, F, F, T], 1)).toBeNull();
  expect(slotKinds([F, F, F, F, F, F, F, T], 1)).toEqual(['off', 'off', 'off', 'off', 'off', 'off', 'off', 'cur']);
  expect(slotKinds([F, F, F, F, F, F, T, F], 1)).toEqual(['off', 'off', 'off', 'off', 'off', 'off', 'past', 'open']);
  expect(streakRun([T, T, T, T, T, T, T, T], 12)).toEqual({ start: 0, end: 7 });
});

test('labels and lines', () => {
  expect(slotsLabel(stk(5, T).weeks)).toBe('Played 7 of the last 8 weeks. This week: played.');
  expect(slotsLabel(stk(4, F).weeks)).toBe('Played 6 of the last 8 weeks. This week: not yet.');
  expect(weeksInARow(1)).toBe('week in a row');
  expect(weeksInARow(5)).toBe('weeks in a row');
  expect(streakLine(stk(5, T))).toBe('This week counts.');
  expect(streakLine(stk(4, F))).toBe('This week is open until Sunday.');
  expect(streakLine({ ...stk(0, F), current: 0 })).toBe('Play a match this week to start a new streak.');
});

describe('streakNudge', () => {
  const line = 'Play by Sunday to make it 5 weeks in a row.';
  it('stays quiet Monday to Thursday', () => expect(streakNudge(stk(4, F), new Date('2026-12-10T06:30:00Z'))).toBeNull());
  it('shows from Friday 00:00 India time', () => expect(streakNudge(stk(4, F), new Date('2026-12-10T18:30:00Z'))).toBe(line));
  it('shows late on Sunday', () => expect(streakNudge(stk(4, F), new Date('2026-12-13T17:30:00Z'))).toBe(line));
  it('hides when the profile is from last week', () => expect(streakNudge(stk(4, F), new Date('2026-12-13T19:00:00Z'))).toBeNull());
  it('hides once this week is played', () => expect(streakNudge(stk(5, T), new Date('2026-12-11T06:30:00Z'))).toBeNull());
  it('hides with no run to extend', () => expect(streakNudge({ ...stk(0, F), current: 0 }, new Date('2026-12-11T06:30:00Z'))).toBeNull());
  it('hides with no streak', () => expect(streakNudge(null, new Date('2026-12-11T06:30:00Z'))).toBeNull());
});
