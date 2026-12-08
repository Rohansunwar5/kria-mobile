import { fireEvent, render, screen } from '@testing-library/react-native';
import Awards from '../src/app/(tabs)/awards';

jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('react').useEffect(cb, [cb]);
  },
  useScrollToTop: () => undefined,
  useIsFocused: () => true,
}));
jest.mock('@/lib/launchGate', () => ({ whenLaunchDone: () => Promise.resolve(), isLaunchDone: () => true }));
jest.mock('@/lib/haptics', () => ({ haptics: { award: jest.fn(), press: jest.fn(), select: jest.fn() } }));
jest.mock('@/api/quickKnockout', () => ({ listMyQuickKnockouts: jest.fn(async () => []) }));
jest.mock('@/api/profileApi', () => ({ getPublicPlayer: jest.fn(async () => ({ player: { titles: [], honors: [] }, history: [] })) }));
jest.mock('@/store/hooks', () => ({ useAppSelector: (pick: (s: unknown) => unknown) => pick({ auth: { user: { _id: 'p-lad' } } }) }));
// No seedIfNeeded call: a first run marks every earned key as seen, so no reveal covers the screen.
let mockAch: unknown[] = [];
// Stable, like the real hook's: a fresh fn per render re-runs Awards' focus load forever.
const mockReload = jest.fn();
jest.mock('@/lib/useCareer', () => ({
  useCareer: () => ({
    profile: {
      sports: [
        { sport: 'badminton', played: 40, decided: 40, won: 25, lost: 15, tied: 0, noResult: 0, winRate: 25 / 40 },
        { sport: 'table_tennis', played: 22, decided: 22, won: 13, lost: 9, tied: 0, noResult: 0, winRate: 13 / 22 },
      ],
      bestSport: null, streak: null, achievements: mockAch,
    },
    recent: [], loading: false, error: false, recentError: false, reload: mockReload,
  }),
}));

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
