# Milestone ladder and weekly streak Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn career milestones into dated ladders and add a weekly play streak, from the server's participation ledger through Awards, the award sheet, Profile, the result moment and Home.

**Architecture:**
- **Server.** On a profile-cache miss, the server reads the player's participation rows once. From them it derives:
  - the distinct India-time week starts;
  - each tier's `earnedAt`.

  It caches both with the existing profile. The streak is derived from the cached week list on every read, so it follows the calendar.
- **App.** The app renders only what the server sends:
  - pure helpers in `src/lib/streakView.ts` handle the dates and slot logic;
  - one `StreakSlots` component serves Profile, the result moment and Home;
  - the award ladder is a view over the existing milestone awards.

**Tech Stack:**
- **Server:** Express and Mongoose, tested with vitest against an in-memory Mongo and an in-memory Redis mock.
- **App:** Expo SDK 57 and React Native 0.86, with Reanimated 4.5, Jest (jest-expo) and RNTL.

**Spec:** `d:\kria\mobile\docs\superpowers\specs\2026-12-08-streak-ladder-design.md`, approved 8 Dec 2026.
- The approved preview is saved beside it: `2026-12-08-streak-ladder-preview/index.html`. It uses sample data.
- For any spacing or type size this plan doesn't state, match the preview and use the theme tokens.

## Global Constraints

- **Real data only.** Never fake a streak, date, count or tier. Show only what `GET /player/career/:id` returned.
- **What a week is.**
  - A week runs Monday 00:00 to Sunday 23:59:59, Asia/Kolkata, a fixed +05:30.
  - Compute it with UTC arithmetic on `getTime() + 5.5h`. Never use the phone's local time getters.
  - A week counts with at least one participation row (won, lost, tied or no_result).
- **`current` stays alive until this week ends.** If this week isn't played, `current` is the run that ended last week.
- **Achievement ids, labels and order** are exactly:

  | id | label |
  |---|---|
  | `matches-10` | Play 10 matches |
  | `matches-50` | Play 50 matches |
  | `matches-100` | Play 100 matches |
  | `matches-250` | Play 250 matches |
  | `wins-10` | Win 10 matches |
  | `wins-50` | Win 50 matches |
  | `wins-100` | Win 100 matches |
  | `sports-2` | Play 2 different sports |

  `wins-25` is removed.
- **Copy, verbatim.** Use these strings exactly:
  - "Weekly streak"
  - "weeks in a row" / "week in a row"
  - "Best N weeks"
  - "This week counts."
  - "This week is open until Sunday."
  - "Play a match this week to start a new streak."
  - "Week of 19 Oct"
  - "This week"
  - "Play by Sunday to make it N weeks in a row."
  - "Career milestone" / "Next milestone"
  - "Counted from every match you play."
  - "Quick matches count the same as tournament ones."
  - "Earned"
  - "Progress"
  - "Next: 100 matches"
  - "62 of 100"
  - "38 more matches."
  - "Top of the ladder."
  - The date format: "14 Sep 2026"

  No exclamation marks, no praise and no guilt.
- **Motion.**
  - Reanimated 4 on the UI thread, using `.set()`/`.get()`.
  - Every motion has an opacity-only path for reduced motion.
  - A tap lands the final state.
  - Animate only with transforms and opacity.
- **One solid orange per viewport.**
  - This week's played slot is the streak's only solid accent.
  - The run uses `accentTint`.
  - Milestones stay silver.
- **Lint:** eslint-plugin-react-hooks 7. Don't call setState inside an effect; use the render-time "previous value" pattern instead.
- **No commits, branches, stashes or checkouts. The user commits.** Every task ends with "No commit".
- **No new dependencies.**

## Review Focus

These are the failure modes most likely to reach a person. Each has a test in the task that owns the code.

1. **A cached profile written before Monday 00:00 India time and read after it.**
   - Expected: the streak moves to the new week. `weeks[7]` is false and `current` counts from last week.
   - Test: Task 2.
2. **A phone set to a time zone other than India.**
   - Expected: dates, the "Week of" label and the Home reminder's Friday-to-Sunday window still use India time.
   - Test: Task 3, which runs with `TZ=America/Los_Angeles`.
3. **One match that is both the 10th match and the 10th win.**
   - Expected: the moment is valid and mints `matches-10`, the first in server order. `wins-10` waits as New for its reveal.
   - Test: Task 4.
4. **An earned tier with no `earnedAt`,** because the two server reads raced.
   - Expected: the caption reads "Earned" and the sheet has no Earned row.
   - Test: Tasks 7 and 8.
5. **A participation row dated after now,** from server clock skew.
   - Expected: it never appears in `weeks` and never extends `current`.
   - Test: Task 1.

---

### Task 1: Server: ladder, `earnedAt` and streak helpers (pure)

**Files:**
- Modify: `d:\kria\server\src\services\careerStats.service.ts`. Change the `Achievement` type and `ACHIEVEMENTS` (lines 92–151), and add new exports next to `deriveAchievements`.
- Modify: `d:\kria\server\test\careerAchievements.test.ts`.
- Create: `d:\kria\server\test\careerStreak.test.ts`.

**Interfaces:**
- Consumes: nothing.
- Produces, all exported from `careerStats.service.ts`:
  - `type Achievement` gains `earnedAt?: string`.
  - `type Streak = { current: number; best: number; weeks: boolean[]; weekStart: string }`.
  - `istWeekStart(d: Date): string` returns `'YYYY-MM-DD'`, the Monday in India time.
  - `deriveStreak(weeks: string[], now: Date): Streak`. `weeks` holds distinct week starts in ascending order.
  - `milestoneDates(rows: { sport: string; result: string; playedAt: Date }[]): Record<string, string>`. Rows come oldest first; values are ISO strings.
  - `deriveAchievements(summaries: SportSummary[], earnedAt: Record<string, string> = {}): Achievement[]`.

- [ ] **Step 1: Update `careerAchievements.test.ts` for the ladder and dates**

Change the wins test to use `wins-10`:

```ts
it('earns the wins milestone on wins alone, not on matches played', () => {
    const a = byId([sport({ played: 90, won: 9 })]);
    expect(a['wins-10'].earned).toBe(false);
    expect(a['wins-10'].progress).toBe(9);
});
```

In the stable-order test, replace the `toBeGreaterThanOrEqual(4)` line with:

```ts
expect(ids).toEqual(['matches-10', 'matches-50', 'matches-100', 'matches-250', 'wins-10', 'wins-50', 'wins-100', 'sports-2']);
```

Add these tests:

```ts
it('dates an earned tier from the map, and never a locked one', () => {
    const a = Object.fromEntries(deriveAchievements([sport({ played: 12 })], {
        'matches-10': '2026-09-14T04:30:00.000Z', 'matches-50': '2026-11-12T04:30:00.000Z',
    }).map((x) => [x.id, x]));
    expect(a['matches-10'].earnedAt).toBe('2026-09-14T04:30:00.000Z');
    expect('earnedAt' in a['matches-50']).toBe(false);
});

it('leaves earnedAt off an earned tier the map has no date for', () => {
    expect('earnedAt' in byId([sport({ played: 12 })])['matches-10']).toBe(false);
});

it('earns the 10-match tier at exactly 10', () => {
    expect(byId([sport({ played: 9 })])['matches-10'].earned).toBe(false);
    expect(byId([sport({ played: 10 })])['matches-10'].earned).toBe(true);
});
```

- [ ] **Step 2: Write `test/careerStreak.test.ts`**

These are pure tests; they need no Mongo. "Now" is Tuesday 8 Dec 2026, which is in the week of Monday 7 Dec.

```ts
import { describe, expect, it } from 'vitest';
import { deriveStreak, istWeekStart, milestoneDates } from '../src/services/careerStats.service';

const NOW = new Date('2026-12-08T10:00:00Z');
const F = false, T = true;

describe('istWeekStart', () => {
    it('puts Sunday 23:59:59 and Monday 00:00 India time in different weeks', () => {
        expect(istWeekStart(new Date('2026-12-06T18:29:59Z'))).toBe('2026-11-30');
        expect(istWeekStart(new Date('2026-12-06T18:30:00Z'))).toBe('2026-12-07');
    });
    it('maps a mid-week time to its Monday', () => {
        expect(istWeekStart(NOW)).toBe('2026-12-07');
    });
});

describe('deriveStreak', () => {
    it('counts a run that reaches this week', () => {
        expect(deriveStreak(['2026-11-23', '2026-11-30', '2026-12-07'], NOW)).toEqual({
            current: 3, best: 3, weeks: [F, F, F, F, F, T, T, T], weekStart: '2026-12-07',
        });
    });
    it('keeps the run alive while this week is still open', () => {
        const s = deriveStreak(['2026-11-23', '2026-11-30'], NOW);
        expect(s.current).toBe(2);
        expect(s.weeks.slice(6)).toEqual([T, F]);
    });
    it('drops to 0 when last week was missed too, but keeps best', () => {
        expect(deriveStreak(['2026-11-23'], NOW)).toMatchObject({ current: 0, best: 1 });
    });
    it('finds the best run across a gap', () => {
        expect(deriveStreak(['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-23', '2026-11-30'], NOW))
            .toMatchObject({ current: 2, best: 4 });
    });
    it('gives a player who never played all zeros', () => {
        expect(deriveStreak([], NOW)).toEqual({ current: 0, best: 0, weeks: [F, F, F, F, F, F, F, F], weekStart: '2026-12-07' });
    });
    it('ignores a week after this one (clock skew)', () => {
        const s = deriveStreak(['2026-11-30', '2026-12-14'], NOW);
        expect(s.current).toBe(1);
        expect(s.weeks).toEqual([F, F, F, F, F, F, T, F]);
    });
});

describe('milestoneDates', () => {
    const row = (day: number, result = 'lost', sport = 'badminton') => ({ sport, result, playedAt: new Date(Date.UTC(2026, 8, day, 10)) });
    it('dates the 10th match (no_result counts) and the first match in a second sport', () => {
        const rows = Array.from({ length: 12 }, (_, i) => row(i + 1, i % 2 ? 'won' : 'lost', i === 6 ? 'cricket' : 'badminton'));
        rows[2] = row(3, 'no_result');
        const d = milestoneDates(rows);
        expect(d['matches-10']).toBe('2026-09-10T10:00:00.000Z');
        expect(d['sports-2']).toBe('2026-09-07T10:00:00.000Z');
        expect(d['wins-10']).toBeUndefined();
    });
    it('dates the 10th win', () => {
        const rows = Array.from({ length: 25 }, (_, i) => row(i + 1, i % 2 ? 'won' : 'lost'));
        expect(milestoneDates(rows)['wins-10']).toBe('2026-09-20T10:00:00.000Z');
    });
});
```

- [ ] **Step 3: Run the tests and watch them fail**

Run, from PowerShell in `D:\kria\server` (the drive letter must be uppercase):

```
npx vitest run test/careerAchievements.test.ts test/careerStreak.test.ts
```

Expected: FAIL.
- `careerStreak`: `istWeekStart is not a function`, or an equivalent missing-export error.
- `careerAchievements`: an `undefined` read of `a['wins-10']`, and the id-list mismatch.

- [ ] **Step 4: Implement it in `careerStats.service.ts`**

**`ACHIEVEMENTS`:**
- Give each definition a `kind: 'matches' | 'wins' | 'sports'`.
- Derive `count` from `kind` with the three existing count expressions.
- Use the eight entries in the Global Constraints order.

**`deriveAchievements`:** spread `earnedAt` onto an achievement only when it is earned and the map has its id.

**`istWeekStart`:**
- shift by 330 minutes;
- take the UTC day;
- step back `(day + 6) % 7` days;
- return the ISO date.

**`deriveStreak`:**
- `weekStart = istWeekStart(now)`.
- Build the 8 slots by stepping back 7 days from `weekStart`.
- For `current`, count back from this week if it is played, otherwise from last week.
- `best` is the longest run of week strings exactly 7 days apart. It ignores weeks after `weekStart`, and it is at least `current`.

**`milestoneDates`:**
- Walk the rows once, keeping counters for played, won and distinct sports.
- When a counter equals a definition's target for the first time, record that row's `playedAt.toISOString()` under the definition's id.

Update the comment above `ACHIEVEMENTS` to describe the ladder.

- [ ] **Step 5: Run the tests and watch them pass**

Run: `npx vitest run test/careerAchievements.test.ts test/careerStreak.test.ts`

Expected: PASS, all tests.

- [ ] **Step 6: No commit (the user commits)**

---

### Task 2: Server: `getCareerProfile` serves `streak` and `earnedAt`

**Files:**
- Modify: `d:\kria\server\src\services\careerStats.service.ts`, the `getCareerProfile` method (lines 459–491) and its comment.
- Create: `d:\kria\server\test\careerProfileStreak.test.ts`.
- Modify: `d:\kria\server\test\quickBadmintonUndo.test.ts`, the test "lets a rescored match overwrite…" (lines 93–131).

**Interfaces:**
- Consumes, from Task 1: `istWeekStart`, `deriveStreak`, `milestoneDates`, `deriveAchievements(summaries, earnedAt)`, `Streak`.
- Produces: `getCareerProfile(playerId)` returns `SuccessResponse<{ sports; bestSport; achievements: Achievement[]; streak: Streak }>`.
  - Achievements carry `earnedAt` when earned and dated.
  - The cached payload is `{ sports, bestSport, weeks: string[], earnedAt: Record<string, string> }`.

- [ ] **Step 1: Write `test/careerProfileStreak.test.ts`**

```ts
import { describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import MatchParticipation from '../src/models/matchParticipation.model';
import { MatchParticipationRepository } from '../src/repository/matchParticipation.repository';
import { careerStatsService } from '../src/services/careerStats.service';
import { careerProfileCacheManager } from '../src/services/cache/entities';

const repo = new MatchParticipationRepository();
const oid = () => new mongoose.Types.ObjectId().toString();
// Ten wins over the last ten minutes: all in this week.
async function seedTen(playerId: string) {
    const at = (i: number) => new Date(Date.now() - (9 - i) * 60_000);
    await repo.upsertRows(Array.from({ length: 10 }, (_, i) => ({
        playerId, matchId: oid(), sport: 'badminton', context: 'quick' as const, result: 'won' as const, playedAt: at(i),
    })));
    return (await MatchParticipation.find({ playerId }).sort({ playedAt: 1 }).lean())[9].playedAt.toISOString();
}

describe('getCareerProfile: ladder dates and streak', () => {
    it('dates each earned tier and reports this week as played', async () => {
        const playerId = oid();
        const tenth = await seedTen(playerId);
        const { data } = await careerStatsService.getCareerProfile(playerId);
        const byId = Object.fromEntries(data!.achievements.map((a) => [a.id, a]));
        expect(byId['matches-10']).toMatchObject({ earned: true, earnedAt: tenth });
        expect(byId['wins-10']).toMatchObject({ earned: true, earnedAt: tenth });
        expect('earnedAt' in byId['matches-50']).toBe(false);
        expect(data!.streak).toMatchObject({ current: 1, best: 1 });
        expect(data!.streak.weeks[7]).toBe(true);
    });

    it('serves dates and streak from the cache on a hit', async () => {
        const playerId = oid();
        const tenth = await seedTen(playerId);
        await careerStatsService.getCareerProfile(playerId);
        await MatchParticipation.deleteMany({ playerId }); // no invalidation: the next read must be a hit
        const { data } = await careerStatsService.getCareerProfile(playerId);
        expect(data!.achievements.find((a) => a.id === 'matches-10')!.earnedAt).toBe(tenth);
        expect(data!.streak.current).toBe(1);
    });

    it('treats a cached profile from before this change as a miss', async () => {
        const playerId = oid();
        await seedTen(playerId);
        await careerProfileCacheManager.set({ playerId }, { sports: [], bestSport: null });
        const { data } = await careerStatsService.getCareerProfile(playerId);
        expect(data!.sports[0].played).toBe(10);
        expect(data!.streak.weeks[7]).toBe(true);
    });

    it('works the streak out on every read, so a cached profile follows the calendar', async () => {
        const playerId = oid();
        await careerProfileCacheManager.set({ playerId }, { sports: [], bestSport: null, weeks: ['2026-11-30'], earnedAt: {} });
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            vi.setSystemTime(new Date('2026-12-08T10:00:00Z'));
            expect((await careerStatsService.getCareerProfile(playerId)).data!.streak)
                .toMatchObject({ current: 1, weekStart: '2026-12-07' });
            vi.setSystemTime(new Date('2026-12-15T10:00:00Z'));
            expect((await careerStatsService.getCareerProfile(playerId)).data!.streak)
                .toMatchObject({ current: 0, best: 1, weekStart: '2026-12-14' });
        } finally {
            vi.useRealTimers();
        }
    });
});
```

In `quickBadmintonUndo.test.ts`, in the test "lets a rescored match overwrite the career result its first completion wrote", add two lines:
- after `expect(stale.data!.sports[0])…`:

  ```ts
  expect(stale.data!.streak.weeks[7]).toBe(true);
  ```
- after `expect((await careerStatsService.getCareerProfile(hostId)).data!.sports).toEqual([]);`:

  ```ts
  expect((await careerStatsService.getCareerProfile(hostId)).data!.streak.weeks[7]).toBe(false);
  ```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npx vitest run test/careerProfileStreak.test.ts test/quickBadmintonUndo.test.ts`

Expected: FAIL on `data!.streak` being undefined, and on `earnedAt` missing.

- [ ] **Step 3: Implement it in `getCareerProfile`**

**Cache handling:**
- A cached entry counts as a hit only if `Array.isArray(cached.weeks)`.
- On a miss:
  1. `const rows = (await this._participationRepository.findByPlayer(playerId)).reverse()`. `findByPlayer` sorts newest first.
  2. `weeks = [...new Set(rows.map((r) => istWeekStart(r.playedAt)))].sort()`.
  3. `earnedAt = milestoneDates(rows)`.
  4. Cache `{ sports, bestSport, weeks, earnedAt }`.

**Every return** builds:
- `achievements: deriveAchievements(sports, earnedAt)`;
- `streak: deriveStreak(weeks, new Date())`.

**Comments:**
- Put a `// ponytail:` comment above the `findByPlayer` call: "loads every row for the player on a cold cache; fine into the thousands; per-week $group in Mongo or a rollup if a profile read ever hurts."
- Rewrite the method's doc comment. Achievements and the streak are derived after the cache read and never cached themselves, because the streak depends on today. The raw week list and tier dates are cached. An entry without `weeks` predates them and is a miss.

- [ ] **Step 4: Run the tests and watch them pass, then run the full server gate**

Run: `npx vitest run test/careerProfileStreak.test.ts test/quickBadmintonUndo.test.ts`

Expected: PASS.

Then run, from PowerShell in `D:\kria\server`:

```
npx tsc --noEmit -p . ; if ($?) { npx vitest run } ; if ($?) { npx eslint src test --ext .ts }
```

Expected: tsc clean, every vitest file passing, and eslint with 0 errors.

If another server test asserted `wins-25`, or the 4-item achievement list, update it to the ladder and record a Ruling.

- [ ] **Step 5: No commit (the user commits)**

---

### Task 3: App: types, India-time helpers and `streakNudge`

**Files:**
- Modify: `d:\kria\mobile\src\api\career.ts`, the `Achievement` interface, `CareerProfile`, and the return of `getCareerProfile`.
- Create: `d:\kria\mobile\src\lib\streakView.ts`.
- Modify: `d:\kria\mobile\src\lib\homeView.ts`, adding `streakNudge`.
- Modify: `d:\kria\mobile\__tests__\careerApi.test.ts`.
- Create: `d:\kria\mobile\__tests__\streakView.test.ts`.
- Modify: every `__tests__` file that tsc flags for building a `CareerProfile` without `streak`. Add `streak: null` to the fixture. Expect `AwardsScreen`, `AwardsSeeAward`, `HomeRevealScreen`, `PlayerProfileScreen`, `RallyDone`, `resultMoment`, `useAwardReveal` and `useResultMoment`.

**Interfaces:**
- Consumes: the server response from Task 2.
- Produces:
  - In `src/api/career.ts`:
    - `export interface Streak { current: number; best: number; weeks: boolean[]; weekStart: string }`;
    - `Achievement.earnedAt?: string`;
    - `CareerProfile.streak: Streak | null`;
    - `getCareerProfile` returns `streak: payload?.streak ?? null`.
  - In `src/lib/streakView.ts`:
    - `istWeekStart(now: Date): string`
    - `formatIstDate(iso: string): string`, giving "14 Sep 2026"
    - `weekOfLabel(weekStart: string): string`, giving "Week of 19 Oct" for `weekStart` minus 49 days
    - `type SlotKind = 'run' | 'past' | 'off' | 'cur' | 'open'`
    - `slotKinds(weeks: boolean[], current: number): SlotKind[]`
    - `streakRun(weeks: boolean[], current: number): { start: number; end: number } | null`. It returns null when the run has fewer than 2 cells.
    - `slotsLabel(weeks: boolean[]): string`
    - `weeksInARow(n: number): string`
    - `streakLine(s: Streak): string`
  - In `src/lib/homeView.ts`: `streakNudge(streak: Streak | null, now: Date): string | null`.

- [ ] **Step 1: Write the tests**

Add to `careerApi.test.ts`:

```ts
it('passes the streak through, and defaults it to null for an older server', async () => {
  const streak = { current: 5, best: 9, weeks: [true, true, false, true, true, true, true, true], weekStart: '2026-12-07' };
  mock.onGet('/player/career/p1').reply(200, { data: { data: { sports: [], bestSport: null, streak } } });
  expect((await getCareerProfile('p1')).streak).toEqual(streak);
  mock.onGet('/player/career/p2').reply(200, { data: { data: { sports: [], bestSport: null } } });
  expect((await getCareerProfile('p2')).streak).toBeNull();
});
```

Create `__tests__/streakView.test.ts`. Its first line sets the time zone, so a local-time implementation fails:

```ts
process.env.TZ = 'America/Los_Angeles';
import { formatIstDate, istWeekStart, slotKinds, slotsLabel, streakLine, streakRun, weekOfLabel, weeksInARow } from '@/lib/streakView';
import { streakNudge } from '@/lib/homeView';

const T = true, F = false;
const stk = (current: number, thisWeek: boolean, weekStart = '2026-12-07') =>
  ({ current, best: 9, weeks: [T, T, F, T, T, T, T, thisWeek], weekStart });

test('the time zone override took effect', () => {
  expect(new Date('2026-12-10T18:30:00Z').getDate()).toBe(10); // 11 Dec in India
});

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
```

- [ ] **Step 2: Run the tests and watch them fail**

Run, from `d:\kria\mobile`: `npx jest __tests__/streakView.test.ts __tests__/careerApi.test.ts`

Expected: FAIL. `@/lib/streakView` can't be resolved, and `streak` is undefined.

- [ ] **Step 3: Implement it**

**`career.ts`:** add the fields and the default.

**`streakView.ts`:**
- Every date helper works on `getTime() + 330 * 60_000`, read with the UTC getters.
- Month names are `['Jan', …, 'Dec']`.
- `streakRun`:
  - `end = weeks[7] ? 7 : 6`;
  - `len = Math.min(current, end + 1)`;
  - return null when `len < 2`.
- `slotKinds`:
  - inside the run: index 7 is `'cur'`, the others are `'run'`;
  - outside the run: index 7 is `'cur'` or `'open'`, the others are `'past'` or `'off'`.

**`homeView.ts`:** `streakNudge` returns the string only when all of these hold:
- `current >= 1`;
- `!weeks[7]`;
- the India-time weekday is Friday, Saturday or Sunday;
- `istWeekStart(now) === streak.weekStart`.

The string is `` `Play by Sunday to make it ${current + 1} weeks in a row.` ``.

- [ ] **Step 4: Run the tests and tsc, and watch them pass**

Run: `npx jest __tests__/streakView.test.ts __tests__/careerApi.test.ts`

Expected: PASS.

Then run `npx tsc --noEmit`. Add `streak: null` to each fixture it flags, until it is clean.

- [ ] **Step 5: No commit (the user commits)**

---

### Task 4: App: the result moment carries the streak

**Files:**
- Modify: `d:\kria\mobile\src\lib\resultMoment.ts`, the `ResultMoment` interface and the return of `buildResultMoment`.
- Modify: `d:\kria\mobile\__tests__\resultMoment.test.ts`.

**Interfaces:**
- Consumes: `Streak` and `CareerProfile.streak`, from Task 3.
- Produces: `ResultMoment.streak: { from: number; to: number; weeks: boolean[] } | null`.

- [ ] **Step 1: Write the tests in `resultMoment.test.ts`**

Change the helper to `prof(sports, achievements, streak: Streak | null = null)`. Then add:

```ts
const T = true, F = false;
const stk = (current: number, thisWeek: boolean, weekStart = '2026-12-07'): Streak =>
  ({ current, best: 9, weeks: [T, T, F, T, T, T, T, thisWeek], weekStart });
const S = sum('badminton', 12, 12, 7), S1 = sum('badminton', 13, 13, 8);
const win = { ...match, outcome: 'side1' } as QuickMatch;

test("the week's first match carries the streak", () => {
  const r = buildResultMoment(prof([S], [M50(12)], stk(4, F)), prof([S1], [M50(13)], stk(5, T)), win, 'me')!;
  expect(r.streak).toEqual({ from: 4, to: 5, weeks: [T, T, F, T, T, T, T, T] });
});
test('a second match in the same week has no streak, and the moment still plays', () => {
  const r = buildResultMoment(prof([S], [M50(12)], stk(5, T)), prof([S1], [M50(13)], stk(5, T)), win, 'me')!;
  expect(r.streak).toBeNull();
  expect(r.outcome).toBe('win');
});
test('a Monday between the two reads drops the streak', () => {
  expect(buildResultMoment(prof([S], [M50(12)], stk(4, F, '2026-11-30')), prof([S1], [M50(13)], stk(5, T)), win, 'me')!.streak).toBeNull();
});
test('a count that is not exactly one more drops only the streak', () => {
  const r = buildResultMoment(prof([S], [M50(12)], stk(4, F)), prof([S1], [M50(13)], stk(7, T)), win, 'me')!;
  expect(r.streak).toBeNull();
  expect(r.decided).toEqual({ from: '12', to: '13' });
});
test('no streak from the server, no streak in the moment', () => {
  expect(buildResultMoment(prof([S], [M50(12)]), prof([S1], [M50(13)]), win, 'me')!.streak).toBeNull();
});
test('one match that is both the 10th match and the 10th win mints the first in server order', () => {
  const m10 = (p: number) => ach('matches-10', 'Play 10 matches', p, 10), w10 = (p: number) => ach('wins-10', 'Win 10 matches', p, 10);
  const r = buildResultMoment(
    prof([sum('badminton', 9, 9, 9)], [m10(9), w10(9)]), prof([sum('badminton', 10, 10, 10)], [m10(10), w10(10)]), win, 'me',
  )!;
  expect(r.minted?.id).toBe('matches-10');
});
```

Import the type with `import type { Streak } from '@/api/career'`.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npx jest __tests__/resultMoment.test.ts`

Expected: FAIL. `r.streak` is `undefined`, which is not equal to the expected object or to `null`. The two-tier test may already pass; it pins existing behaviour.

- [ ] **Step 3: Implement it**

Set `streak` to `{ from: b.current, to: a.current, weeks: a.weeks }` only when all of these hold:
- both streaks are non-null;
- `a.weekStart === b.weekStart`;
- `!b.weeks[7]`;
- `a.weeks[7]`;
- `a.current === b.current + 1`.

Otherwise set it to `null`. Add a line to the doc comment.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx jest __tests__/resultMoment.test.ts __tests__/useResultMoment.test.tsx`

Expected: PASS.

- [ ] **Step 5: No commit (the user commits)**

---

### Task 5: App: `StreakSlots` and the Profile streak section

**Files:**
- Create: `d:\kria\mobile\src\components\rewards\StreakSlots.tsx`.
- Modify: `d:\kria\mobile\src\components\profile\ProfileSections.tsx`, adding `WeeklyStreak`.
- Modify: `d:\kria\mobile\src\app\(tabs)\profile.tsx`, between `StatStrip` (line 109) and the Analytics header (line 121).
- Modify: `d:\kria\mobile\__tests__\OwnProfileScreen.test.tsx`.

**Interfaces:**
- Consumes, from Task 3: `slotKinds`, `streakRun`, `slotsLabel`, `weeksInARow`, `streakLine`, `weekOfLabel`, `Streak`.
- Produces:
  - `StreakSlots({ weeks, current, size, enter, fill }: { weeks: boolean[]; current: number; size: 'md' | 'sm'; enter?: boolean; fill?: { at: number; animate: boolean; skipped: boolean } })`.
    - It is one accessible element, labelled with `slotsLabel(weeks)`. In the result moment, Task 6 hides it from accessibility (`accessible={false}`, or `importantForAccessibility="no-hide-descendants"`) and labels the row instead.
    - `enter` fades the cells in 40ms apart, using `staggerDelay` from `src/lib/motion.ts`. Under reduced motion there is no stagger.
    - With `fill`, cell 7 starts as `'open'` and becomes `'cur'` at `fill.at`. The run pill grows by one cell (`spring.snappy`) and the cell pops (scale 0.6 → 1.12 → 1, about 300ms). When `fill.animate` is false or `fill.skipped` is true, it shows the final state.
  - `WeeklyStreak({ streak }: { streak: Streak })`.

Look values come from the spec §6.6 tables:

| | `md` | `sm` |
|---|---|---|
| Strip height | 36 | 26 |
| Gap between cells | 6 | 4 |
| Circle | 30 | 20 |
| Check icon | 18 | 13 |
| Missed dot | 6 | 4 |
| Dashed ring | 1.5 | 1.25 |

Colours, by slot kind:
- `run`: an `accentInk` check on the pill;
- `past`: an `accentTint` circle with an `accentInk` check;
- `off`: a `surface3` dot;
- `cur`: an `accent` circle with an `onAccent` check;
- `open`: a dashed ring in `text4`.

The pill is `accentTint`, fully rounded, and spans `streakRun`. The check icon is `check`, which is already in `scripts/icons.mjs`.

- [ ] **Step 1: Write the tests in `OwnProfileScreen.test.tsx`**

```ts
describe('weekly streak', () => {
  const T = true, F = false;
  const streak = (current: number, best: number, thisWeek: boolean) =>
    ({ current, best, weeks: [T, T, F, T, T, T, T, thisWeek], weekStart: '2026-12-07' });

  it('shows the count, best, strip labels and the played line', async () => {
    mockUseCareer.mockReturnValue(career({ sports: [sport({})], streak: streak(5, 9, T) }));
    renderProfile();
    expect(await screen.findByText('Weekly streak')).toBeTruthy();
    expect(screen.getByTestId('streak-count').props.children).toBe('5');
    expect(screen.getByText('weeks in a row')).toBeTruthy();
    expect(screen.getByText('Best 9 weeks')).toBeTruthy();
    expect(screen.getByText('Week of 19 Oct')).toBeTruthy();
    expect(screen.getByText('This week')).toBeTruthy();
    expect(screen.getByText('This week counts.')).toBeTruthy();
    expect(screen.getByLabelText('Played 7 of the last 8 weeks. This week: played.')).toBeTruthy();
  });
  it('says the week is open', async () => {
    mockUseCareer.mockReturnValue(career({ streak: streak(4, 9, F) }));
    renderProfile();
    expect(await screen.findByText('This week is open until Sunday.')).toBeTruthy();
  });
  it('invites a new streak after a break', async () => {
    mockUseCareer.mockReturnValue(career({ streak: { current: 0, best: 9, weeks: [T, T, T, T, T, F, F, F], weekStart: '2026-12-07' } }));
    renderProfile();
    expect(await screen.findByText('Play a match this week to start a new streak.')).toBeTruthy();
  });
  it('says "week" for one', async () => {
    mockUseCareer.mockReturnValue(career({ streak: { current: 1, best: 3, weeks: [F, F, F, F, F, F, F, T], weekStart: '2026-12-07' } }));
    renderProfile();
    expect(await screen.findByText('week in a row')).toBeTruthy();
  });
  it('is absent for a player who never played, and while the streak is unknown', async () => {
    mockUseCareer.mockReturnValue(career({ streak: { current: 0, best: 0, weeks: Array(8).fill(F), weekStart: '2026-12-07' } }));
    const { unmount } = renderProfile();
    await screen.findByText('Analytics');
    expect(screen.queryByText('Weekly streak')).toBeNull();
    unmount();
    mockUseCareer.mockReturnValue(career({ streak: null }));
    renderProfile();
    await screen.findByText('Analytics');
    expect(screen.queryByText('Weekly streak')).toBeNull();
  });
});
```

If the file's `career()` helper doesn't default `streak`, add `streak: null` to its defaults.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npx jest __tests__/OwnProfileScreen.test.tsx`

Expected: FAIL. "Unable to find an element with text: Weekly streak".

- [ ] **Step 3: Implement it**

**`StreakSlots`:** as described in the Interfaces block. Use `useReducedMotion()`.

**`WeeklyStreak`:**
- A `SectionHeader` titled "Weekly streak".
- The count row:
  - the number, rendered as `String(current)`, in `display(76)` with `testID="streak-count"`;
  - beside it, bottom-aligned 14 apart, `weeksInARow(current)` at 16 semibold and "Best N weeks" at 13 in `text3`.
- `StreakSlots size="md" enter`.
- The label row: `weekOfLabel(weekStart)` and "This week", 12 in `text4`, 8 below the strip.
- `streakLine` at 14 in `text2`, 14 below.
- The section rises with `enterStagger(0, reduced)`.

**`profile.tsx`:** render `{career.profile?.streak && career.profile.streak.best >= 1 ? <WeeklyStreak streak={career.profile.streak} /> : null}` inside the same section wrapper style the neighbouring sections use.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx jest __tests__/OwnProfileScreen.test.tsx __tests__/PlayerProfileScreen.test.tsx`

Expected: PASS.

- [ ] **Step 5: No commit (the user commits)**

---

### Task 6: App: the streak row in the result moment

**Files:**
- Modify: `d:\kria\mobile\src\components\room\ResultMoment.tsx`, the `BEATS` constant (line 12), `MomentSections` (the haptic effect, and a new last section).
- Modify: `d:\kria\mobile\__tests__\RallyDone.test.tsx`.

**Interfaces:**
- Consumes: `ResultMoment.streak` (Task 4), `StreakSlots` (Task 5), and `weeksInARow` (Task 3).
- Produces: `BEATS` gains `streak: 980, streakFill: 1060, streakAfterMint: 1750, streakFillAfterMint: 1830`.

- [ ] **Step 1: Write the tests in `RallyDone.test.tsx`**

Add `streak: null` to the `prof` helper's result. Then add:

```ts
describe('streak row', () => {
  const T = true, F = false;
  const withStreak = (base: NonNullable<typeof winMoment>) => ({ ...base, streak: { from: 4, to: 5, weeks: [T, T, F, T, T, T, T, T] } });
  const plain = { ...winMoment, minted: null, mintNext: null, bar: null };
  afterEach(() => jest.useRealTimers());

  it('shows the row and ticks once when this week fills', () => {
    jest.useFakeTimers();
    render(<RallyDone match={match} moment={withStreak(plain)} play />);
    expect(screen.getByLabelText('5 weeks in a row. This week counts.')).toBeTruthy();
    act(() => jest.advanceTimersByTime(1059));
    expect(haptics.tick).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(1));
    expect(haptics.tick).toHaveBeenCalledTimes(1);
  });
  it('waits for the mint before filling', () => {
    jest.useFakeTimers();
    render(<RallyDone match={match} moment={withStreak(winMoment)} play />);
    act(() => jest.advanceTimersByTime(1829));
    expect(haptics.tick).toHaveBeenCalledTimes(1); // the bar reaching 100% at BEATS.pop
    act(() => jest.advanceTimersByTime(1));
    expect(haptics.tick).toHaveBeenCalledTimes(2);
  });
  it('a tap lands it with no late haptic', () => {
    jest.useFakeTimers();
    render(<RallyDone match={match} moment={withStreak(plain)} play />);
    fireEvent.press(screen.getByText('Asha & Ravi win 2–1'));
    act(() => jest.advanceTimersByTime(3000));
    expect(haptics.tick).not.toHaveBeenCalled();
    expect(screen.getByText('This week counts.')).toBeTruthy();
  });
  it('is absent without a streak', () => {
    render(<RallyDone match={match} moment={plain} play />);
    expect(screen.queryByText('This week counts.')).toBeNull();
  });
});
```

Import `act` from RNTL.
- If a press on the headline doesn't reach the root `Pressable`, press the root by its existing testID. Add `testID="rally-done"` if it has none, and record a Ruling.
- If `plain` triggers the qualify line or other text, that is fine; only the assertions above matter.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npx jest __tests__/RallyDone.test.tsx`

Expected: FAIL. "Unable to find an element with accessibility label: 5 weeks in a row. This week counts."

- [ ] **Step 3: Implement it**

`const fillAt = m.minted ? BEATS.streakFillAfterMint : BEATS.streakFill`. When `m.streak` is set, render a last `Stage` at `m.minted ? BEATS.streakAfterMint : BEATS.streak` containing one row:
- `accessible`, with `accessibilityLabel={`${to} ${weeksInARow(to)}. This week counts.`}`;
- items centred, 16 apart;
- on the left, `StreakSlots size="sm"`, 188 wide, with `current={m.streak.to}` and `fill={{ at: fillAt, animate, skipped }}`;
- on the right, a `RollNumber` from `String(from)` to `String(to)` with `delay={fillAt}` and `play={rolling}`, followed by ` ${weeksInARow(to)}` in display 24 on one line. Under it, "This week counts." at 12.5 in `text3`, 6 below.

In the existing haptic effect, push `setTimeout(haptics.tick, fillAt)` when `m.streak` is set.

Update the `RallyDone` doc comment's timing line to mention the streak.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx jest __tests__/RallyDone.test.tsx __tests__/QuickMatchScreen.test.tsx`

Expected: PASS.

- [ ] **Step 5: No commit (the user commits)**

---

### Task 7: App: ladder data in `awardsView`

**Files:**
- Modify: `d:\kria\mobile\src\lib\awardsView.ts`, the `Award` interface (lines 34–60), `milestoneAwards` (lines 186–209), and new exports.
- Modify: `d:\kria\mobile\__tests__\awardsView.test.ts`.

**Interfaces:**
- Consumes: `formatIstDate` (Task 3) and `Achievement.earnedAt`.
- Produces:
  - `Award.ladder?: { tiers: { target: number; earned: boolean }[]; have: number; unit: 'matches' | 'wins' | 'sports' }`. It is set on every milestone award of a known kind. `have` is `totals.played`, `totals.won` or `totals.sports`.
  - In `milestoneAwards`:
    - each milestone's `awardedAt` is `earnedAt`;
    - `context` is `formatIstDate(earnedAt)` when earned and dated, `'Earned'` when earned without a date, and `` `${progress} / ${target}` `` when locked.
  - `export interface LadderRow { kind: 'matches' | 'wins' | 'sports'; name: string; real: string; coins: Award[]; next: string | null }`. `next` is the key of the row's first unearned coin.
  - `milestoneLadder(milestones: Award[]): LadderRow[]`. Rows come in the order Matches, Wins, Sports. Coins are in ascending target order. Kinds with no milestones are left out.
  - `coinLabel(a: Award, dotted: boolean): string`.
  - `ladderNext(a: Award): { head: string; have: number; target: number; more: string } | null`.
  - `realCount(unit: 'matches' | 'wins' | 'sports', have: number): string`, giving '62 played', '38 won' or '2 sports played'. It is exported for the sheet's Progress row.

- [ ] **Step 1: Write the tests in `awardsView.test.ts`**

Change the helper to `ach(id, earned, progress, target, earnedAt?)`, spreading `earnedAt` when it is given. Then add:

```ts
describe('ladder', () => {
  const L = [
    ach('matches-10', true, 10, 10, '2026-09-14T04:30:00.000Z'), ach('matches-50', true, 50, 50, '2026-11-12T04:30:00.000Z'),
    ach('matches-100', false, 62, 100), ach('matches-250', false, 62, 250),
    ach('wins-10', true, 10, 10, '2026-10-02T04:30:00.000Z'), ach('wins-50', false, 38, 50), ach('wins-100', false, 38, 100),
    ach('sports-2', true, 2, 2, '2026-10-20T04:30:00.000Z'),
  ];
  const t = { played: 62, won: 38, sports: 2 };
  const ms = milestoneAwards(L, t);
  const by = (k: string) => ms.find((m) => m.key === k)!;

  it('groups the ladder by kind, in tier order, with real counts', () => {
    const rows = milestoneLadder(ms);
    expect(rows.map((r) => [r.kind, r.name, r.real])).toEqual([['matches', 'Matches', '62 played'], ['wins', 'Wins', '38 won'], ['sports', 'Sports', '2 sports played']]);
    expect(rows[0].coins.map((c) => c.key)).toEqual(['matches-10', 'matches-50', 'matches-100', 'matches-250']);
    expect(rows.map((r) => r.next)).toEqual(['matches-100', 'wins-50', null]);
  });
  it('captions earned coins with their India date and locked ones with progress', () => {
    expect(by('matches-10').context).toBe('14 Sep 2026');
    expect(by('matches-10').awardedAt).toBe('2026-09-14T04:30:00.000Z');
    expect(by('matches-100').context).toBe('62 / 100');
    expect(by('matches-50').ladder).toEqual({ tiers: [{ target: 10, earned: true }, { target: 50, earned: true }, { target: 100, earned: false }, { target: 250, earned: false }], have: 62, unit: 'matches' });
  });
  it('captions an earned tier with no date as Earned', () => {
    expect(milestoneAwards([ach('matches-10', true, 10, 10)], t)[0].context).toBe('Earned');
  });
  it('labels coins for screen readers', () => {
    expect(coinLabel(by('matches-10'), false)).toBe('Play 10 matches, earned 14 Sep 2026');
    expect(coinLabel(by('matches-100'), true)).toBe('Play 100 matches, 62 of 100, new');
    expect(coinLabel(milestoneAwards([ach('matches-10', true, 10, 10)], t)[0], false)).toBe('Play 10 matches, earned');
  });
  it('works out the next step from any tier', () => {
    expect(ladderNext(by('matches-50'))).toEqual({ head: 'Next: 100 matches', have: 62, target: 100, more: '38 more matches.' });
    expect(ladderNext(by('matches-100'))).toEqual({ head: 'Progress', have: 62, target: 100, more: '38 more matches.' });
    expect(ladderNext(by('matches-250'))).toEqual({ head: 'Progress', have: 62, target: 250, more: '188 more matches.' });
    expect(ladderNext(by('wins-10'))).toEqual({ head: 'Next: 50 wins', have: 38, target: 50, more: '12 more wins.' });
    expect(ladderNext(by('sports-2'))).toBeNull();
    expect(ladderNext(milestoneAwards([ach('matches-50', false, 49, 50)], { ...t, played: 49 })[0])!.more).toBe('1 more match.');
  });
});
```

In the test file, `ach` labels are the id (`label: id`). For the coin-label test, make `ach` take an optional label, or build `L` with real labels ('Play 10 matches'). Either is fine, so long as the expected strings above hold.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npx jest __tests__/awardsView.test.ts`

Expected: FAIL. `milestoneLadder is not a function`, and the context still reads 'Earned'.

- [ ] **Step 3: Implement it**

**The real count:** move the `real(kind)` strings in `milestoneAwards` to module scope as `realCount(unit, have)`. `LadderRow.real` reuses it.

**`ladderNext`:**
- `next` is the first unearned tier above an earned tier, or the tier itself when it is locked.
- `head` is `` `Next: ${next} ${unit}` `` when earned, otherwise `'Progress'`.
- `more` is `` `${next - have} more ${noun}.` ``, where the noun is singular (match, win, sport) when the gap is 1.

**Unchanged:** `milestoneAwards`' sort, `description`, `status` and `reveal`. The featured card and the reveal still use them.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx jest __tests__/awardsView.test.ts __tests__/useAwardReveal.test.tsx`

Expected: PASS.

- [ ] **Step 5: No commit (the user commits)**

---

### Task 8: App: the milestone award sheet

**Files:**
- Modify: `d:\kria\mobile\src\components\awards\AwardSheet.tsx`. `AwardDetail` branches to a new `MilestoneDetail` when `a.ladder` is set.
- Modify: `d:\kria\mobile\src\components\room\ResultMoment.tsx`, to export `Bar`.
- Create: `d:\kria\mobile\__tests__\AwardSheet.test.tsx`.

**Interfaces:**
- Consumes: `Award.ladder`, `ladderNext` and `realCount` (Task 7).
- Produces: `MilestoneDetail`, private to the file.

- [ ] **Step 1: Write `__tests__/AwardSheet.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react-native';
import { AwardDetail } from '@/components/awards/AwardSheet';
import { milestoneAwards, titleAward } from '@/lib/awardsView';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
const a = (id: string, label: string, earned: boolean, progress: number, target: number, earnedAt?: string) =>
  ({ id, label, earned, progress, target, ...(earnedAt ? { earnedAt } : {}) });
const L = [
  a('matches-10', 'Play 10 matches', true, 10, 10, '2026-09-14T04:30:00.000Z'), a('matches-50', 'Play 50 matches', true, 50, 50, '2026-11-12T04:30:00.000Z'),
  a('matches-100', 'Play 100 matches', false, 62, 100), a('matches-250', 'Play 250 matches', false, 62, 250),
  a('sports-2', 'Play 2 different sports', true, 2, 2, '2026-10-20T04:30:00.000Z'),
];
const ms = milestoneAwards(L, { played: 62, won: 38, sports: 2 });
const show = (key: string) => render(<AwardDetail award={ms.find((m) => m.key === key)!} onDone={jest.fn()} />);

it('an earned tier: date, real count, the ladder, and the next tier', () => {
  show('matches-50');
  expect(screen.getByText('Career milestone')).toBeTruthy();
  expect(screen.getByText('Play 50 matches')).toBeTruthy();
  expect(screen.getByText('Counted from every match you play.')).toBeTruthy();
  expect(screen.getByText('Earned')).toBeTruthy();
  expect(screen.getByText('12 Nov 2026')).toBeTruthy();
  expect(screen.getByText('62 played')).toBeTruthy();
  expect(screen.getByText('Next: 100 matches')).toBeTruthy();
  expect(screen.getByText('62 of 100')).toBeTruthy();
  expect(screen.getByText('38 more matches.')).toBeTruthy();
  expect(screen.getAllByTestId(/^ladder-tier-/)).toHaveLength(4);
  expect(screen.getByTestId('ladder-tier-50').props.accessibilityState).toMatchObject({ selected: true });
  expect(screen.queryByText("How it's earned")).toBeNull();
});
it('a locked tier: progress toward itself, no Earned row', () => {
  show('matches-100');
  expect(screen.getByText('Next milestone')).toBeTruthy();
  expect(screen.getByText('Quick matches count the same as tournament ones.')).toBeTruthy();
  expect(screen.getByText('Progress')).toBeTruthy();
  expect(screen.getByText('38 more matches.')).toBeTruthy();
  expect(screen.queryByText('Earned')).toBeNull();
});
it('the top tier says so', () => {
  show('sports-2');
  expect(screen.getByText('Top of the ladder.')).toBeTruthy();
});
it('an earned tier with no date has no Earned row', () => {
  render(<AwardDetail award={milestoneAwards([a('matches-10', 'Play 10 matches', true, 10, 10)], { played: 12, won: 0, sports: 1 })[0]} onDone={jest.fn()} />);
  expect(screen.queryByText('Earned')).toBeNull();
});
it('other awards keep the old sheet', () => {
  render(<AwardDetail award={titleAward({ place: 'winner', tournamentName: 'Kria City Open 2026', categoryName: "Women's singles" } as never, 0)} onDone={jest.fn()} />);
  expect(screen.getByText("How it's earned")).toBeTruthy();
});
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npx jest __tests__/AwardSheet.test.tsx`

Expected: FAIL. "Unable to find an element with text: Earned" (the old sheet is rendered).

- [ ] **Step 3: Implement `MilestoneDetail`**

In order:
1. **Coin:** `AwardBadgeFor` at 112 with `shine`.
2. **Tier line:** in the existing `s.tier` style.
3. **Name:** `display(32)`.
4. **Description:** the fixed earned or locked copy from the spec, not `a.description`.
5. **Ladder row:** one `AwardBadgeFor` per tier at 36, with its target under it at 11.5 in `text3`, 10 apart.
   - Each tier has `testID={`ladder-tier-${target}`}` and `accessibilityState={{ selected }}`.
   - The selected tier sits on a `surface2` chip (radius 14) with its target in the `text` colour.
   - Build tier coins with the same props `milestoneAwards` gives a coin, with the metal from `earned`.
6. **Earned and Progress rows:** earned tiers only. Reuse the `s.row`, `s.key` and `s.value` styles. Leave the Earned row out when `awardedAt` is missing.
7. **Next module:**
   - When `ladderNext` returns a value: the head, then "62 of 100" with the `have` part semibold, then a bar, then `more`.
     - For the bar, export the private `Bar` from `src/components/room/ResultMoment.tsx` (line 140).
     - Render it with `from` and `to` both set to `have / target`, `animate={false}` and `skipped={false}`.
   - When it returns null: "Top of the ladder."
8. **The existing Done button.**

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx jest __tests__/AwardSheet.test.tsx __tests__/AwardsScreen.test.tsx __tests__/KnockoutAwardsScreen.test.tsx`

Expected: PASS.

- [ ] **Step 5: No commit (the user commits)**

---

### Task 9: App: ladder rows on Awards

**Files:**
- Modify: `d:\kria\mobile\src\app\(tabs)\awards.tsx`. Replace the "Career milestones" section body (lines 110–126) and drop `anyMilestone` (line 57).
- Create: `d:\kria\mobile\__tests__\AwardsLadder.test.tsx`.

**Interfaces:**
- Consumes: `milestoneLadder`, `coinLabel` and `LadderRow` (Task 7), plus `BadgeWithDot` from `AwardGrid`.
- Produces: none.

- [ ] **Step 1: Write `__tests__/AwardsLadder.test.tsx`**

Copy the mocks from `AwardsSeeAward.test.tsx`, with these changes:
- the player id is `p-lad`;
- `honors: []`;
- the `useCareer` profile is:

```ts
profile: {
  sports: [
    { sport: 'badminton', played: 40, decided: 40, won: 25, lost: 15, tied: 0, noResult: 0, winRate: 25 / 40 },
    { sport: 'table_tennis', played: 22, decided: 22, won: 13, lost: 9, tied: 0, noResult: 0, winRate: 13 / 22 },
  ],
  bestSport: null, streak: null,
  achievements: mockAch,
},
```

Here `mockAch` is a `let` that each test sets. Don't call `seedIfNeeded`: a first run marks every earned key as seen, so no reveal covers the screen.

```ts
const A = (id: string, label: string, earned: boolean, progress: number, target: number, earnedAt?: string) =>
  ({ id, label, earned, progress, target, ...(earnedAt ? { earnedAt } : {}) });
const FULL = [
  A('matches-10', 'Play 10 matches', true, 10, 10, '2026-09-14T04:30:00.000Z'), A('matches-50', 'Play 50 matches', true, 50, 50, '2026-11-12T04:30:00.000Z'),
  A('matches-100', 'Play 100 matches', false, 62, 100), A('matches-250', 'Play 250 matches', false, 62, 250),
  A('wins-10', 'Win 10 matches', true, 10, 10, '2026-10-02T04:30:00.000Z'), A('wins-50', 'Win 50 matches', false, 38, 50), A('wins-100', 'Win 100 matches', false, 38, 100),
  A('sports-2', 'Play 2 different sports', true, 2, 2, '2026-10-20T04:30:00.000Z'),
];

it('shows one row per kind with dated and progress captions, and a coin opens its sheet', async () => {
  mockAch = FULL;
  render(<Awards />);
  expect(await screen.findByText('Career milestones')).toBeTruthy();
  for (const t of ['Matches', '62 played', 'Wins', '38 won', 'Sports', '2 sports played', '14 Sep 2026', '62 / 100', '62 / 250', '38 / 50']) {
    expect(screen.getByText(t)).toBeTruthy();
  }
  fireEvent.press(screen.getByLabelText('Play 100 matches, 62 of 100'));
  expect(await screen.findByText('38 more matches.')).toBeTruthy();
});

it('shows the ladder before anything is earned too', async () => {
  mockAch = FULL.map((x) => ({ ...x, earned: false, progress: 0, earnedAt: undefined }));
  render(<Awards />);
  expect(await screen.findByText('Matches')).toBeTruthy();
  expect(screen.getAllByText('0 / 10').length).toBeGreaterThan(0);
});
```

For the second test, the totals still come from `sports`. Only the captions matter, and those read `progress`.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npx jest __tests__/AwardsLadder.test.tsx`

Expected: FAIL. "Unable to find an element with text: Matches".

- [ ] **Step 3: Implement it**

Inside the existing `Section title="Career milestones" sub="Counted from every match you play"`, map `milestoneLadder(a.milestones)` to rows.

**Each row:**
- **Head:** `name` at 15 semibold on the left, `real` at 12.5 in `text3` on the right, 10 below.
- **Coin grid:** four equal columns, left-aligned.

**Each coin:**
- a `Tap` with `accessibilityLabel={coinLabel(c, dot(c))}` and `onPress={() => openAward(c)}`;
- inside it, `BadgeWithDot award={c} size={64} dotted={dot(c)}`;
- a caption `Text` 6 below:
  - `numberOfLines={1}`, `adjustsFontSizeToFit`, `minimumFontScale={0.85}`, size 11.5;
  - colour `text` semibold when `row.next === c.key`, otherwise `text2` when earned and `text3` when locked.

Remove `anyMilestone` and the old grid and rows branches, along with any imports and styles that become unused.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx jest __tests__/AwardsLadder.test.tsx __tests__/AwardsScreen.test.tsx __tests__/AwardsSeeAward.test.tsx __tests__/AwardGrid.test.tsx`

Expected: PASS.

- [ ] **Step 5: No commit (the user commits)**

---

### Task 10: App: the Home reminder

**Files:**
- Modify: `d:\kria\mobile\src\app\(tabs)\home.tsx`, directly above the "Next milestone" `Section` (around line 174).
- Create: `d:\kria\mobile\__tests__\HomeStreakNudge.test.tsx`.

**Interfaces:**
- Consumes: `streakNudge` (Task 3) and `StreakSlots` (Task 5).
- Produces: none.

- [ ] **Step 1: Write `__tests__/HomeStreakNudge.test.tsx`**

Copy the mocks from `HomeRevealScreen.test.tsx`, with these changes:
- the player id is `home-nudge`;
- `titles: []`;
- the `useCareer` profile adds `streak: mockStreak` and `achievements: []`, where `let mockStreak = { current: 4, best: 9, weeks: [true, true, false, true, true, true, true, false], weekStart: '2026-12-07' }`.

Only `Date` is faked, so promises and timers run normally:

```ts
const onlyDate = { doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] as const };
afterEach(() => jest.useRealTimers());

it('reminds on a Friday while this week is open', async () => {
  jest.useFakeTimers({ ...onlyDate, now: new Date('2026-12-11T06:30:00Z') });
  render(<Home />);
  expect(await screen.findByText('Play by Sunday to make it 5 weeks in a row.')).toBeTruthy();
});

it('stays quiet on a Thursday', async () => {
  jest.useFakeTimers({ ...onlyDate, now: new Date('2026-12-10T06:30:00Z') });
  render(<Home />);
  await screen.findByText('Next milestone').catch(() => undefined);
  expect(screen.queryByText(/Play by Sunday/)).toBeNull();
});
```

In the second test, if no "Next milestone" shows with `achievements: []`, wait on another settled Home element instead. A greeting or any `findBy` that proves the screen rendered will do.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `npx jest __tests__/HomeStreakNudge.test.tsx`

Expected: the first test FAILS with "Unable to find an element with text: Play by Sunday…". The Thursday test passes; it guards against a regression.

- [ ] **Step 3: Implement it**

- `const nudge = career.profile ? streakNudge(career.profile.streak, new Date()) : null`.
- When `!isNew && nudge`, render a `View` in the section wrapper style containing a card:
  - `surface1`, radius 18, padding 14 at the top and 16 on the other sides;
  - inside it, stacked 12 apart, `StreakSlots size="sm" weeks current` and the line at 14 in `text2`.
- It has no motion of its own and is not tappable.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `npx jest __tests__/HomeStreakNudge.test.tsx __tests__/HomeRevealScreen.test.tsx __tests__/homeView.test.ts`

Expected: PASS.

- [ ] **Step 5: No commit (the user commits)**

---

### Task 11: Docs and final gates

**Files:**
- Modify: `d:\kria\mobile\DESIGN.md`, §14 (line 361) and §15 item 3.
- Modify: `d:\kria\SERVER-GAPS.md`, the top line, #43 (line 505) and #44 (line 512). The file uses CRLF line endings; keep them.
- Modify: `d:\kria\GAMIFICATION-MOTION.md`, §12.

- [ ] **Step 1: Update the docs**

**`DESIGN.md` §14:**
- Change the milestone item to `- [x] Milestone tiers: 10 · 50 · 100 · 250 matches; 10 · 50 · 100 wins, with earned dates (SERVER-GAPS #43, built 2026-12-08).`
- Add a new open line: `- [ ] Runner-up title.`

**`DESIGN.md` §15 item 3:** add `StreakSlots` after `AwardBadge`.

**`SERVER-GAPS.md`:**
- Under #43 and #44, add a `- **Done (2026-12-08):**` line naming what shipped (spec §5.1–5.3).
- Change the top "Logged 2026-12-08" line to say `open (3): 41, 42, 45`.

**`GAMIFICATION-MOTION.md` §12:** mark #43 and #44 built on 2026-12-08, pointing to this plan.

- [ ] **Step 2: Check the line endings in `SERVER-GAPS.md`**

Run: `cd /d/kria && grep -c $'\r$' SERVER-GAPS.md && wc -l < SERVER-GAPS.md`

Expected: the two numbers are equal.

- [ ] **Step 3: Run the server gate**

Run, from PowerShell in `D:\kria\server`:

```
npx tsc --noEmit -p . ; if ($?) { npx vitest run } ; if ($?) { npx eslint src test --ext .ts }
```

Expected: tsc clean, every vitest file passing, and eslint with 0 errors.

- [ ] **Step 4: Run the mobile gate**

Run, from `d:\kria\mobile`: `npx tsc --noEmit && npx jest --maxWorkers=2`

Expected: tsc clean and every suite passing, at 158 suites or more (the earlier baseline). Then run `npx eslint` on every file the plan touched.

Expected: 0 errors in those files. The 43 known errors are all in untouched files.

- [ ] **Step 5: Check the worklets bundle**

This follows the Reanimated rule in `AGENTS.md`. Start `npx expo start` in the background, then fetch the Android bundle:

```
curl -s -o "$TMP/b.js" "http://localhost:8081/.expo/.virtual-metro-entry.bundle?platform=android&dev=true&transform.routerRoot=src%2Fapp"
grep -c "__workletHash" "$TMP/b.js"
```

Expected: at least 703, the count after the reward layer. Stop the server afterwards.

- [ ] **Step 6: No commit (the user commits)**

List the device checks the user owes, from the spec §8:
- the Awards ladder on a small phone;
- the milestone sheet fitting without scrolling;
- the feel of the result moment's streak beat;
- the Home reminder on a Friday.
