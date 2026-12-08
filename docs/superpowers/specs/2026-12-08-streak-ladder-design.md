# Milestone ladder and weekly streak: design

**Date:** 8 Dec 2026. **Status:** design, awaiting your approval of this document.
**Covers:** `d:\kria\SERVER-GAPS.md` #43 (milestone ladder with earned dates) and #44 (weekly play streak). Both the server (`d:\kria\server`) and the player app (`d:\kria\mobile`) change.
**Background:**
- `d:\kria\GAMIFICATION-MOTION.md` §5.5 and §5.6 have the first ideas.
- The preview "Kria streak and ladder" was approved on 8 Dec. It settled the look, copy and timing. A copy is saved at `2026-12-08-streak-ladder-preview/index.html`, next to this spec; open it in a browser. Its numbers are sample data.
- This builds on the reward layer (mobile `35cd2eb`).

Where this spec differs from either, this spec wins.

---

## 1. Intent

**What.** Two additions to the reward layer:
- **Ladders.** Career milestones become ladders: 10 · 50 · 100 · 250 matches, 10 · 50 · 100 wins, and 2 sports. Each earned tier shows the date it was earned.
- **Weekly streak.** The streak counts how many weeks in a row you've played at least one match. It shows in three places:
  - on your Profile;
  - in the result moment, when a match makes this week count;
  - as a Home reminder late in the week.

**Why.**
- Today the first milestone is 25 wins or 50 matches, so a new player waits weeks for one.
- Milestones carry no date, so Awards can't say when you earned something.
- Nothing marks coming back each week, and coming back each week is the habit that grows a player's record.

**Success looks like:**
- Every tier, date, streak count and week slot on screen came from the server.
- A new player can earn "10 matches" in their first couple of weeks.
- The streak counts calendar weeks in India time. It is the same on every phone, wherever the phone is.
- Nothing nags. There is no push, no guilt copy and no freezes.

## 2. Goals, non-goals, anti-goals

**Goals**

1. **Server:**
   - the ladder in `ACHIEVEMENTS`;
   - `earnedAt` on each earned achievement;
   - a `streak` object on the career profile.
2. **App:**
   - ladder rows on Awards;
   - ladder detail in the award sheet;
   - a streak section on your own Profile;
   - a streak line in the result moment;
   - a Home reminder from Friday to Sunday.

**Non-goals**
- The Runner-up title. It stays open in DESIGN §14.
- Gaps #41, #42 and #45.
- **Hiding low tiers that testers passed long ago.** After deploy, a tester already past 10 matches sees "10 matches played" reveal once, and the same for "10 wins". SERVER-GAPS #43 suggested the app should hide these. That would be an old-data cleanup, and the app is unpublished. Real players earn each tier live.
- **The streak on other players' profiles.** The server sends it for anyone, as it already does for achievements. The app shows only yours.
- A stored rollup or a new endpoint (see §4).
- Push notifications, or reminders anywhere other than Home.

**Anti-goals.** Any of these counts as a failure, even if the feature works:
- A streak, date or count the server didn't send.
- A streak beat for a match that didn't change this week.
- Guilt or loss copy ("Don't lose your streak", "Streak at risk"), freezes or repairs.
- A streak that differs between phones in different time zones, or that turns over at the phone's midnight instead of Monday in India.
- A second celebration on the result screen. The streak beat is part of the one result moment.
- Gold or bronze milestones. Milestones stay silver.

## 3. Constraints

- **Real data only.**
- **What a week is.**
  - A week runs from Monday 00:00 to Sunday 23:59:59, Asia/Kolkata, a fixed +05:30 with no daylight saving. Decided 27 Nov.
  - A week counts when it has at least one participation row: won, lost, tied or no_result.
  - A cancelled match writes no row, so it never counts.
- **When the streak ends.** `current` stays alive until this week ends. If you haven't played yet this week, `current` is the run that ended last week.
- **Ids.**
  - Keep the ids of tiers that survive (`matches-50`, `matches-100`, `sports-2`). The app's seen keys are `ach_<id>`.
  - `wins-25` goes.
- **Motion.**
  - Animations run on the UI thread (Reanimated 4, `.set()`/`.get()`).
  - Every motion has an opacity-only path for reduced motion.
  - A tap lands every motion at once.
- **Celebrations and haptics.** One celebration per screen visit. Follow the rules in `src/lib/haptics.ts`.
- **One solid orange per viewport.** This week's slot, once played, is the streak's only solid accent. The rest of the current run uses `accentTint`.
- **Copy** follows DESIGN §11:
  - numbers over adjectives;
  - no exclamation marks;
  - no praise;
  - no guilt.
- **No migration or backfill.** The app is unpublished and old data is test data.
- **The user commits.** The builder never commits, branches, stashes or checks out.

## 4. Approaches

1. **Compute on read from the participation ledger. Chosen.**
   - When the profile cache is cold, read the player's participation rows.
   - From them, work out which weeks were played and the tier dates, and cache both with the profile.
   - Work out the streak against the current time on every read.
   - This follows the codebase's rule that career stats are "computed here rather than stored, impossible to desync from the ledger".
   - Undo needs no new code: it already deletes rows and clears the cache.
2. **A rollup written at match completion. Rejected.**
   - Two writers, completion and undo, would both have to keep it right.
   - The codebase avoids rollups on purpose.
   - A week boundary would still need a check at read time.
3. **A separate `/player/streak/:id` endpoint. Rejected.**
   - Profile, Home and the result moment would each make an extra request.
   - The result moment would need a second before/after read for its consistency check.

## 5. Server

### 5.1 Ladder

`ACHIEVEMENTS` in `src/services/careerStats.service.ts` becomes, in this order:

| id | label | target | counts |
|---|---|---|---|
| `matches-10` | Play 10 matches | 10 | played, including no_result |
| `matches-50` | Play 50 matches | 50 | 〃 |
| `matches-100` | Play 100 matches | 100 | 〃 |
| `matches-250` | Play 250 matches | 250 | 〃 |
| `wins-10` | Win 10 matches | 10 | won |
| `wins-50` | Win 50 matches | 50 | 〃 |
| `wins-100` | Win 100 matches | 100 | 〃 |
| `sports-2` | Play 2 different sports | 2 | sports with played > 0 |

The order matters in two places:
- the app groups by id prefix and keeps server order;
- `buildResultMoment` keeps server order when two goals are equally near.

### 5.2 `earnedAt`

Each earned achievement carries `earnedAt`, an ISO 8601 UTC string. It is the `playedAt` of the row that reached the target, walking the player's rows oldest first:

- **`matches-N`:** the Nth row.
- **`wins-N`:** the Nth row with result `won`.
- **`sports-2`:** the first row in the second distinct sport.

Rules:
- An unearned achievement has no `earnedAt` field.
- Ties on `playedAt` don't change the result: tied rows have the same date.
- **The two reads can disagree.** "Earned" comes from the summary aggregate and the date from the row read, so a completion landing between them is possible. If an earned achievement has no matching row, leave `earnedAt` off. The app then shows no date.

### 5.3 `streak`

```ts
streak: { current: number; best: number; weeks: boolean[]; weekStart: string }
```

- **`weekStart`:** this week's Monday in India time, as `'YYYY-MM-DD'`.
- **`weeks`:** 8 booleans, oldest first. `weeks[7]` is this week.
- **`current`:** the run of consecutive played weeks.
  - If this week is played, the run ends at this week.
  - If not, the run ends at last week.
  - If neither is played, it is 0.
- **`best`:** the longest run ever. It is always at least `current`.
- **A player with no rows:** `{ current: 0, best: 0, weeks: [false ×8], weekStart }`.
- **The week of a date:** add +05:30, take the UTC day, then step back to Monday.

### 5.4 Where it's computed

**On a cache miss**, `getCareerProfile` also reads all of the player's rows. Reuse `findByPlayer`, or add a projected variant that selects only `sport result playedAt`. From the rows it builds two things:
- `weeks: string[]`, the distinct India-time week starts, ascending;
- `earnedAt: Record<id, string>`.

Both go into the cached payload next to `sports` and `bestSport`.

**On every read**, hit or miss:
- `achievements = deriveAchievements(sports, earnedAt)`;
- `streak = deriveStreak(weeks, new Date())`.

**Cache rules:**
- The computed streak is never cached. The cache lasts 5 minutes and can straddle Monday 00:00.
- A cached entry without `weeks` counts as a miss. Entries written before deploy look like this.

**Helpers.** Write the work as pure exported functions next to `deriveAchievements`, so vitest can test them without Mongo:
- `istWeekStart(date)`;
- `deriveStreak(weeks, now)`;
- `milestoneDates(rowsOldestFirst)`.

The names are the builder's.

**Comments:**
- Put a `ponytail:` comment on the full-row read. It loads every row for the player when the cache is cold. That is fine into the thousands; the upgrade is a per-week `$group` in Mongo, or a rollup.
- Update the `getCareerProfile` comment. Achievements are still never cached, but the raw data they need now is.

**Undo and reopen:** no change. `clearParticipation` followed by `invalidateProfile` already makes the next read recompute.

### 5.5 Response

`GET /player/career/:playerId` gains:
- `streak`;
- `earnedAt` on each earned achievement.

The only thing that goes away is `wins-25`.

## 6. App

### 6.1 Types (`src/api/career.ts`)

- `Achievement` gains `earnedAt?: string`.
- A new `Streak` interface matches §5.3.
- `CareerProfile.streak: Streak | null`. It defaults to `null` when the server leaves it out, the same way `achievements` defaults.

### 6.2 Dates

- **Format:** "14 Sep 2026", the India-time calendar date.
- **Independent of the phone's time zone.** One way: add +05:30 and read the UTC fields.
- **The strip's left label** is "Week of 19 Oct", worked out the same way from `weekStart` minus 49 days.

### 6.3 Awards: ladder rows

The "Career milestones" section keeps its title and sub. Inside it, there is one row per kind, in server order: Matches, Wins, Sports. These rows replace both of today's layouts, the 4-column grid and the rows shown before anything is earned.

**Row head**
- The kind's name on the left ("Matches"), 15 semibold.
- The real count on the right, 12.5 in `text3`, from `sports[]`: "62 played", "38 won", "2 sports played". These are the `real()` strings already in `milestoneAwards`.
- 10 between the head and the coins.

**Coins**
- 64px.
- Four equal columns, left-aligned, so tiers line up across rows.
- Earned coins are silver. Locked coins are grey, with the progress ring they have today.

**Caption under each coin**
- Earned: the date.
- Locked: `have / target`.
- 11.5 size, 6 below the coin, on one line.
  - *My call:* on a narrow phone, shrink the caption to fit (down to 85%) rather than wrap.
- The row's next coin (its first unearned one) has its caption in the text colour, semibold. Other captions are `text2` when earned and `text3` when locked.

**Tap, dot and label**
- A tap opens `AwardSheet`.
- The "new" dot comes through `BadgeWithDot`.
- The accessibility label is `"<label>, earned <date>"` or `"<label>, <have> of <target>"`, plus `", new"` when the dot shows.

**Unchanged:** the featured card, the earned count and the reveal order. They all read `milestones`, which stays.

**awardsView changes**
- `milestoneAwards` sets `awardedAt` from `earnedAt`.
- It also adds a `ladder` field to each milestone award: `{ tiers: { target: number; earned: boolean }[]; have: number; unit: 'matches' | 'wins' | 'sports' }`. `have` is the real total.
- A new `milestoneLadder(milestones)` returns rows of `{ kind, name, real, coins: Award[] }`, with coins in ascending target order.
- The names are the builder's.

### 6.4 The award sheet for a milestone

This applies when the award has a `ladder`. Other award families are unchanged.

**Top of the sheet**
- **Coin:** 112px, not 176, so the ladder fits on a small phone without scrolling.
- **Tier line:** "Career milestone" when earned, "Next milestone" when locked.
- **Name:** the achievement's label.
- **Description:**
  - Earned: "Counted from every match you play."
  - Locked: "Quick matches count the same as tournament ones."

**Ladder row.** Every tier of the kind, as a 36px coin with its target under it (11.5, `text3`), centred, 10 apart.
- This tier sits on a `surface2` chip (radius 14) with its target in the text colour.
- There is no accent and no ring: milestones stay silver, and the sheet's only accent is the next module's bar.

**Two rows, earned tiers only.** Key in `text3` on the left, value semibold on the right, 14 size, with a `line2` rule above each row.
- "Earned": the date. Leave this row out when there is no `earnedAt`.
- "Progress": the real count ("62 played").

**Next module**
- **Which tier it shows.** For an earned tier, the next unearned tier above it. For a locked tier, the tier itself.
- **Head line:** "Next: 100 matches" for an earned tier, "Progress" for a locked one.
- **Then:**
  - the count, "62 of 100";
  - a bar;
  - the gap, "38 more matches."
- **When there is no next tier:** "Top of the ladder." instead.

**Not shown for milestones:** the "How it's earned" row and the old status row. The name already says how it's earned.

**Done** stays.

### 6.5 Award reveal

No change. `milestoneReveal` already reads the neighbouring tiers of the same kind, so it says "10 matches played. Next: 50."

### 6.6 Profile: Weekly streak (your own profile only)

**Where and when.** `src/app/(tabs)/profile.tsx`, as a new section between `StatStrip` and Analytics. It shows when `streak && streak.best >= 1`. It does not appear on `player/[playerId].tsx`.

**What's in it, top to bottom**
- **Header:** "Weekly streak".
- **The count row:**
  - `current` in display type, 76, tight line height;
  - beside it, bottom-aligned and 14 to the right, two lines: "weeks in a row" ("week" when it is 1), 16 semibold, and under it "Best N weeks", 13 in `text3`.
- **The slot strip:** full width, 8 cells from oldest to this week (sizes below).
- **Under the strip, 8 below:** "Week of 19 Oct" on the left (the Monday of `weeks[0]`) and "This week" on the right, 12 in `text4`.
- **One line, 14 below the labels,** 14 in `text2`:

| State | Line |
|---|---|
| This week played | "This week counts." |
| `current` ≥ 1, this week not played yet | "This week is open until Sunday." |
| `current` is 0 | "Play a match this week to start a new streak." |

**How each cell looks**

| Cell | Drawn as |
|---|---|
| In the current run (not this week) | a check in `accentInk`, no circle, sitting on the run pill |
| Played, outside the run | an `accentTint` circle with an `accentInk` check |
| Missed | a small dot in `surface3` |
| This week, played | a solid accent circle with a dark check (on the pill when the run reaches it) |
| This week, not played yet | a dashed ring in `text4` |

**The run pill:** `accentTint`, fully rounded, joined behind the run's cells.

**Which cells the run covers**
- It ends at cell 7 if `weeks[7]` is true, otherwise at cell 6.
- Its length is `min(current, end + 1)`. That is the same as the consecutive played cells ending there.
- **A run of one cell has no pill.** That cell is drawn as "played, outside the run", which reads as the same thing. This week, played, stays solid either way.
- When `current` is 0 there is no run.

**Sizes**

| | `md` (Profile) | `sm` (result moment, Home) |
|---|---|---|
| Strip height | 36 | 26 |
| Gap between cells | 6 | 4 |
| Circle | 30 | 20 |
| Check icon | 18 | 13 |
| Missed dot | 6 | 4 |
| Dashed ring | 1.5 | 1.25 |

**Motion.**
- The section rises in with the page: 220ms, `ease.enter`.
- The slots fade in 40ms apart.
- Profile never celebrates.
- Reduced motion: an opacity fade, with no rise and no stagger.

**Accessibility.** The strip is one element. Its label is "Played 6 of the last 8 weeks. This week: played." or "… This week: not yet."

**Shared component.** Build one `StreakSlots({ weeks, current, size })` in `src/components/rewards/`. It has an `md` size for Profile and an `sm` size for the result moment and Home. It takes an optional animated fill, used by the result moment.

### 6.7 Result moment

**Data (`src/lib/resultMoment.ts`).** `ResultMoment` gains `streak: { from: number; to: number; weeks: boolean[] } | null`. It is set only when all of these hold:
- both `before` and `after` have a `streak`;
- both have the same `weekStart`;
- `!before.streak.weeks[7]`;
- `after.streak.weeks[7]`;
- `after.streak.current === before.streak.current + 1`.

What this gives:
- Only the week's first match shows the streak.
- If a Monday 00:00 falls between opening the room and completing the match, nothing shows.
- If any condition fails, only `streak` is null. The rest of the moment stands. The existing exact-match check still gates the whole moment.

**Display (`src/components/room/ResultMoment.tsx`).** The streak row is the last section of `MomentSections`. It is one row, items centred, 16 apart:
- on the left, `sm` slots, 188 wide, fixed;
- on the right, two lines:
  - "N weeks in a row" ("week" when it is 1), display 24, on one line, with a `RollNumber` from `from` to `to`;
  - "This week counts.", 12.5 in `text3`, 6 below.

**Timing.** `BEATS` gains:

| | Row rises | This week fills |
|---|---|---|
| Without a mint | `streak: 980` | `streakFill: 1060` |
| With a mint | `streakAfterMint: 1750` | `streakFillAfterMint: 1830` |

With a mint, the streak comes after it, so the Light tap doesn't collide with the mint's haptic.

**At fill:**
- this week's cell pops: scale 0.6 → 1.12 → 1, about 300ms;
- the run pill grows by one cell, with the `snappy` spring;
- the number rolls;
- `haptics.tick` fires (Light).

**Skip and reduced motion**
- A tap lands the final state.
- Reduced motion uses the existing 160ms fade with final values.
- The haptic follows the same gating as the bar's tick.

**Unchanged:** the credit line.

### 6.8 Home reminder

**Where.** In `src/app/(tabs)/home.tsx`, directly above the "Next milestone" section, and only when `!isNew`.

**What it looks like.** A card, `surface1`, radius 18, padding 14 at the top and 16 on the other sides. Inside it, stacked 12 apart:
- `sm` slots, full width;
- one line, 14 in `text2`: "Play by Sunday to make it N weeks in a row.", where N = `current + 1`.

**When it shows.** All of these must hold:
- `streak.current >= 1`;
- `!streak.weeks[7]`;
- today, in India time, is Friday, Saturday or Sunday;
- the India-time week start of now equals `streak.weekStart`. Otherwise the profile is stale, so hide the card.

**The helper.** Put the rule in a pure helper in `src/lib/homeView.ts`: `streakNudge(streak, now): string | null`.

**Motion and tap.** It has no motion of its own; it arrives with the page. It is not tappable.

### 6.9 Docs

- **`DESIGN.md` §14:** close the milestone-tiers item. The Runner-up title stays open as its own line. Add `StreakSlots` to the composites list.
- **`d:\kria\SERVER-GAPS.md`:**
  - add Done blocks to #43 and #44, with the date and what shipped;
  - change the open count on the top line from 5 to 3;
  - the file uses CRLF line endings; keep them.
- **`d:\kria\GAMIFICATION-MOTION.md` §12:** mark #43 and #44 as built.

## 7. Tests

### Server (vitest)

**Ladder**
- The ids come back in the order of §5.1.
- `wins-25` is gone.
- A tier is earned at exactly its target.

**`earnedAt`**
- `matches-10` is the 10th row's `playedAt`.
- `wins-10` is the 10th win's `playedAt`.
- `sports-2` is the first row in the second sport.
- An unearned achievement has no `earnedAt`.

**`istWeekStart`**
- Sunday 23:59 India time and Monday 00:00 India time fall in different weeks.
- Monday 00:00 India time is Sunday 18:30 UTC.

**`deriveStreak`**
- A no_result row counts.
- `current` stays alive when this week is empty and last week was played.
- `current` is 0 when last week is empty too.
- `best` spans a gap correctly.
- `weeks[7]` is this week.
- A player who has never played gets all zeros.

**`getCareerProfile`** (in-memory Mongo)
- It returns `streak` and `earnedAt`.
- A cache hit returns them too.
- A cached entry without `weeks` is recomputed.
- An existing undo test also checks that the undone match's week drops out.

### App (jest)

**awardsView**
- Ladder rows are grouped and ordered.
- Captions show the date or the progress.
- The next coin is marked.
- `awardedAt` comes from `earnedAt`.

**AwardSheet**
- The ladder row shows.
- The Earned date shows.
- The next module's copy is right.
- The top tier says "Top of the ladder."

**Awards screen.** The ladder replaces the grid, both before and after the first milestone is earned.

**Profile**
- Each of the three line states.
- The section is hidden when `best` is 0 or `streak` is null.
- The run pill's length.

**`homeView.streakNudge`**

| Case | Shows? |
|---|---|
| Thursday | no |
| Friday | yes |
| Sunday 23:00 India time | yes |
| Monday 00:30 India time, with a stale `weekStart` | no |
| Already played this week | no |
| `current` 0 | no |
| Phone set to another time zone | still uses India time |

**resultMoment**
- `streak` is set on the week's first match.
- `streak` is null when `before.weeks[7]` was already true.
- `streak` is null when `weekStart` changed.
- On a count mismatch, `streak` is null and the rest of the moment stays intact.

**RallyDone**
- The streak row renders.
- The tick haptic fires at the right time, with and without a mint.
- A tap lands the final state.

## 8. Gates

**Server.** Run from PowerShell in `D:\kria\server`. The drive letter must be uppercase, or vitest fails.

```
npx tsc --noEmit -p . ; if ($?) { npx vitest run } ; if ($?) { npx eslint src test --ext .ts }
```

**Mobile:**
- `npx tsc --noEmit && npx jest --maxWorkers=2`.
- eslint on the touched files. The repo already has 43 errors in other files.

**Device check (the user does this):**
- the Awards ladder on a small phone;
- the milestone sheet fits without scrolling;
- the feel of the result moment's streak beat;
- the Home reminder on a Friday.

## 9. What's decided, and what's left to the builder

**Decided.** These come from the preview approved on 8 Dec and from the earlier decisions:
- the tiers, the ids and the `earnedAt` rule;
- what a week is, and how the streak counts;
- all copy;
- the beats and the haptic;
- where everything goes;
- colours;
- sizes: 64px ladder coins, the 112px sheet coin and the 188px moment strip;
- the Home days;
- what's out of scope.

**Left to the builder:**
- function and file names;
- whether the server helpers live in `careerStats.service.ts` or a sibling file;
- whether to project the row read;
- how `StreakSlots` draws the dashed ring (SVG or a dashed border);
- spacing and type sizes this spec doesn't state. Match the saved preview (`2026-12-08-streak-ladder-preview/index.html`) and use the theme tokens.

**My calls, not in the preview:**
- leaving low tiers testers passed long ago un-hidden (§2);
- captions shrink to fit on narrow phones (§6.3);
- a one-cell run has no pill (§6.6);
- `streak` dropped alone when its check fails, keeping the rest of the moment (§6.7);
- the Home card hides when the profile is from a past week (§6.8).
