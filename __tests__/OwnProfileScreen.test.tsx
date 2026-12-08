import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import authReducer, { type PlayerStats } from '@/store/slices/authSlice';
import registrationReducer, { type TournamentHistoryEntry } from '@/store/slices/registrationSlice';
import Profile from '../src/app/(tabs)/profile';
import { getRecentMatches, type CareerProfile, type RecentMatch, type SportSummary } from '@/api/career';
import type { Title } from '@/api/profileApi';

// Profile tab (mocks 1h, 4e): identity, checklist, win-rate rings per sport,
// per-sport detail, tournaments, account.

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('react').useEffect(cb, [cb]);
  },
  useScrollToTop: () => undefined,
}));
jest.mock('@/components/profile/usePhotoUpload', () => ({ usePhotoUpload: () => ({ pick: jest.fn(), busy: false }) }));
jest.mock('@/api/quickKnockout', () => ({ listMyQuickKnockouts: jest.fn(async () => []) }));
let mockRecord = { titles: [] as Title[], honors: [] as { title: string; badge: string }[] };
jest.mock('@/api/profileApi', () => ({ getPublicPlayer: jest.fn(async () => ({ player: mockRecord, history: [] })) }));
let mockRecent: RecentMatch[] = [];
jest.mock('@/api/career', () => ({ getRecentMatches: jest.fn(async () => mockRecent) }));
jest.mock('@/api/rankings', () => ({ getTopPlayers: jest.fn(async () => [{ playerId: 'p1', firstName: 'Rohan', lastName: 'Sunwar', played: 12, decided: 12, won: 8, winRate: 8 / 12 }]) }));
jest.mock('@/api/tournaments', () => ({ latestTournaments: jest.fn(async () => [{ _id: 'a' }, { _id: 'b' }]) }));
const mockLogout = jest.fn(() => ({ type: 'test/logout' }));
jest.mock('@/store/slices/authSlice', () => {
  const actual = jest.requireActual('@/store/slices/authSlice');
  return { ...actual, __esModule: true, default: actual.default, fetchPlayerStats: () => ({ type: 'auth/noop' }), logout: () => mockLogout() };
});
jest.mock('@/store/slices/registrationSlice', () => {
  const actual = jest.requireActual('@/store/slices/registrationSlice');
  return { ...actual, __esModule: true, default: actual.default, fetchPlayerTournamentHistory: () => ({ type: 'registration/noop' }) };
});
const mockUseCareer = jest.fn();
jest.mock('@/lib/useCareer', () => ({ useCareer: () => mockUseCareer() }));

const sport = (over: Partial<SportSummary>): SportSummary => ({ sport: 'badminton', played: 12, decided: 12, won: 8, lost: 4, tied: 0, noResult: 0, winRate: 8 / 12, ...over });
const career = (profile: Partial<CareerProfile> | null) => ({
  profile: profile && { sports: [], bestSport: null, achievements: [], streak: null, ...profile },
  recent: mockRecent, loading: false, error: false, recentError: false, reload: jest.fn(),
});
const stats = { totalTournaments: 5 } as PlayerStats;
const INIT = { type: '@@preload' };
const renderProfile = (user: Record<string, unknown> = {}, history: TournamentHistoryEntry[] = []) =>
  render(
    <Provider
      store={configureStore({
        reducer: { auth: authReducer, registration: registrationReducer },
        preloadedState: {
          auth: { ...authReducer(undefined, INIT), playerStats: stats, user: { _id: 'p1', firstName: 'Rohan', lastName: 'Sunwar', email: 'rohan@kria.club', phone: '9', status: 'active', dateOfBirth: '2000-01-01', gender: 'male', sport: 'badminton', ...user } },
          registration: { ...registrationReducer(undefined, INIT), tournamentHistory: history },
        },
      })}
    >
      <Profile />
    </Provider>,
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockRecord = { titles: [], honors: [] };
  mockRecent = [{ _id: 'r1', matchId: 'm1', sport: 'badminton', context: 'quick', result: 'won', playedAt: '2026-10-19T10:00:00Z', title: 'Smash Bros vs Net Gains', scoreline: '21-17' }];
});

it('shows who you are and opens settings and edit, without your email', () => {
  mockUseCareer.mockReturnValue(career({ sports: [sport({})] }));
  renderProfile();
  expect(screen.getByText('Rohan\nSunwar')).toBeTruthy();
  expect(screen.queryByText('rohan@kria.club')).toBeNull();
  fireEvent.press(screen.getByLabelText('Settings'));
  expect(mockPush).toHaveBeenCalledWith('/profile/settings');
  fireEvent.press(screen.getByLabelText('Edit profile'));
  expect(mockPush).toHaveBeenCalledWith('/profile/edit');
});

it('totals matches and wins from the career, tournaments from your entries, and shows your rank', async () => {
  mockUseCareer.mockReturnValue(career({ sports: [sport({}), sport({ sport: 'cricket', played: 3, decided: 3, won: 1, lost: 2, winRate: 1 / 3 })] }));
  renderProfile();
  expect(screen.getAllByText('15').length).toBe(2); // 12 + 3 played: the strip and All sports
  expect(screen.getAllByText('9').length).toBeGreaterThan(0); // 8 + 1 won
  expect(screen.getByText('5')).toBeTruthy();
  await waitFor(() => expect(screen.getByText('#1')).toBeTruthy());
});

it('rings each sport played, and a short sport shows its way to a ranking', () => {
  mockUseCareer.mockReturnValue(career({ sports: [sport({}), sport({ sport: 'cricket', played: 3, decided: 3, won: 1, lost: 2, winRate: 1 / 3 })], bestSport: sport({}) }));
  renderProfile();
  expect(screen.getByLabelText('All sports: 60%')).toBeTruthy();
  expect(screen.getByLabelText('Badminton: 67%, best sport')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Cricket: 3/5'));
  expect(screen.getByText('Not ranked yet')).toBeTruthy();
  expect(screen.getByText('3 of 5 decided matches. 2 more and you appear on the cricket board.')).toBeTruthy();
});

// SERVER-GAPS #3: a sport you rarely play still shows its matches, however many newer ones are in other sports.
it("a sport's form and recent rows are that sport's own matches, from the server", async () => {
  const cricketMatch = { _id: 'rc', matchId: 'mc', sport: 'cricket', context: 'quick', result: 'won', playedAt: '2026-09-01T10:00:00Z', title: 'Blues vs Reds', scoreline: '120/4' } as RecentMatch;
  (getRecentMatches as jest.Mock).mockImplementation(async (_id: string, _limit?: number, sp?: string) => (sp === 'cricket' ? [cricketMatch] : mockRecent));
  mockUseCareer.mockReturnValue(career({ sports: [sport({}), sport({ sport: 'cricket', played: 3, decided: 3, won: 1, lost: 2, winRate: 1 / 3 })] }));
  renderProfile();
  fireEvent.press(screen.getByLabelText('Cricket: 3/5'));
  expect(await screen.findByText('Blues vs Reds')).toBeTruthy();
  expect(screen.getByText('Recent in cricket')).toBeTruthy();
  expect(getRecentMatches).toHaveBeenCalledWith('p1', 10, 'cricket');
});

it('marks a tournament you won from its recorded result, and says where the others stand', async () => {
  // No titles at all: the row reads the entry's own result, not the Awards data.
  mockRecord = { titles: [], honors: [] };
  mockUseCareer.mockReturnValue(career({ sports: [sport({})] }));
  const entry = (id: string, status: string, name: string, tStatus: string): TournamentHistoryEntry => ({
    _id: id, status, createdAt: '', category: { _id: 'c', name: "Men's Doubles", gender: 'male' },
    tournament: { _id: `t${id}`, name, sport: 'badminton', startDate: '', endDate: '', status: tStatus },
  });
  renderProfile({}, [
    { ...entry('1', 'approved', 'Kria Smash Cup', 'completed'), result: { kind: 'winner' } },
    entry('2', 'pending', 'HSR Open', 'registration_open'),
  ]);
  await waitFor(() => expect(screen.getByText('Winner')).toBeTruthy());
  expect(screen.getByText('Awaiting approval')).toBeTruthy();
  fireEvent.press(screen.getByLabelText("HSR Open, Men's Doubles · individual entry, Awaiting approval"));
  expect(mockPush).toHaveBeenCalledWith('/tournament/t2');
});

it('a new player gets the checklist, honest blanks, and the events open for entry', async () => {
  mockRecent = [];
  mockUseCareer.mockReturnValue(career({ sports: [] }));
  renderProfile({ dateOfBirth: undefined, gender: undefined });
  expect(screen.getByText('Complete your profile')).toBeTruthy();
  expect(screen.getByText('Win rate, form and results by sport fill in after your first match. Your rank appears at 5 decided matches.')).toBeTruthy();
  await waitFor(() => expect(screen.getByText('2 badminton events are open for entries')).toBeTruthy());
  expect(screen.getByText('Unranked')).toBeTruthy();
});

it('keeps entries, payments and log out', async () => {
  mockUseCareer.mockReturnValue(career({ sports: [sport({})] }));
  renderProfile();
  fireEvent.press(screen.getByLabelText('My entries'));
  expect(mockPush).toHaveBeenCalledWith('/profile/registrations');
  fireEvent.press(screen.getByLabelText('Payments'));
  expect(mockPush).toHaveBeenCalledWith('/profile/invoices');
  fireEvent.press(screen.getByLabelText('Log out'));
  await waitFor(() => expect(mockLogout).toHaveBeenCalled());
});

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
