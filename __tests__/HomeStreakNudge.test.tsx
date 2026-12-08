import { act, render, screen } from '@testing-library/react-native';
import Home from '../src/app/(tabs)/home';

// Home's data sources, reduced to a returning player four weeks into a streak with this week still open.
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('react').useEffect(cb, [cb]);
  },
  useScrollToTop: () => undefined,
  useIsFocused: () => true,
}));
jest.mock('@/lib/launchGate', () => ({ whenLaunchDone: () => Promise.resolve(), isLaunchDone: () => true }));
jest.mock('@/api/quickKnockout', () => ({ listMyQuickKnockouts: jest.fn(async () => []) }));
jest.mock('@/api/quickMatch', () => ({ listMyQuickMatches: jest.fn(async () => []) }));
jest.mock('@/api/rankings', () => ({ getTopPlayers: jest.fn(async () => []) }));
jest.mock('@/api/tournaments', () => ({ latestTournaments: jest.fn(async () => []) }));
jest.mock('@/api/profileApi', () => ({ getPublicPlayer: jest.fn(async () => ({ player: { titles: [], honors: [] }, history: [] })) }));
jest.mock('@/lib/useLiveNow', () => ({ useLiveNow: () => ({ items: [], loading: false }) }));
jest.mock('@/lib/unreadBell', () => ({ useUnreadCount: () => 0 }));
jest.mock('@/lib/usePushAsk', () => ({ usePushAsk: () => undefined }));
jest.mock('@/store/hooks', () => ({
  useAppSelector: (pick: (s: unknown) => unknown) => pick({ auth: { user: { _id: 'home-nudge', firstName: 'Asha', lastName: 'Nair' } } }),
}));
// Stable, like the real hook's: a fresh fn per render re-runs Home's focus load forever.
const mockReload = jest.fn();
const mockStreak = { current: 4, best: 9, weeks: [true, true, false, true, true, true, true, false], weekStart: '2026-12-07' };
jest.mock('@/lib/useCareer', () => ({
  useCareer: () => ({
    profile: {
      sports: [{ sport: 'badminton', played: 12, decided: 12, won: 7, lost: 5, tied: 0, noResult: 0, winRate: 7 / 12 }],
      bestSport: null,
      achievements: [],
      streak: mockStreak,
    },
    recent: [], loading: false, error: false, recentError: false, reload: mockReload,
  }),
}));

// Only Date is faked, so promises and timers run as normal.
const fakeNow = (now: Date) => jest.useFakeTimers({
  now,
  doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback',
    'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'],
});
afterEach(() => jest.useRealTimers());
// Let Home's own loads land inside act before the test ends.
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

it('reminds on a Friday while this week is open', async () => {
  fakeNow(new Date('2026-12-11T06:30:00Z'));
  render(<Home />);
  expect(await screen.findByText('Play by Sunday to make it 5 weeks in a row.')).toBeTruthy();
  await settle();
});

it('stays quiet on a Thursday', async () => {
  fakeNow(new Date('2026-12-10T06:30:00Z'));
  render(<Home />);
  await settle(); // the profile is there from the first render; the reminder's absence is the whole check
  expect(screen.queryByText(/Play by Sunday/)).toBeNull();
});
