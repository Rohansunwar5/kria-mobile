import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { colors } from '@/constants/theme';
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
  expect(screen.getAllByTestId(/^ladder-tier-/, { includeHiddenElements: true })).toHaveLength(4);
  expect(screen.queryByText("How it's earned")).toBeNull();
});

// Spec §6.4: the milestone rows are 14 with a line2 (lineStrong) rule; the old sheet keeps 13.
it('milestone rows use the 14 size and the stronger rule', () => {
  show('matches-50');
  for (const t of ['Earned', '12 Nov 2026', 'Progress', '62 played']) {
    expect(StyleSheet.flatten(screen.getByText(t).props.style).fontSize).toBe(14);
  }
  let row = screen.getByText('Earned').parent;
  while (row && typeof row.type !== 'string') row = row.parent;
  expect(StyleSheet.flatten(row!.props.style).borderTopColor).toBe(colors.lineStrong);
});

// One stop for the whole ladder, naming the tier this sheet is about.
it('reads the ladder as one element that names the open tier', () => {
  show('matches-50');
  expect(screen.getByLabelText('Tier 2 of 4: 50 matches.')).toBeTruthy();
  expect(screen.queryAllByTestId(/^ladder-tier-/)).toHaveLength(0);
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
