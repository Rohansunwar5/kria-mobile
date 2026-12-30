import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { Linking } from 'react-native';
import authReducer from '@/store/slices/authSlice';
import { getMyEntries, registerEntry } from '@/api/tournaments';
import CategoryScreen from '../src/app/category/[categoryId]';

// 2b Category and entry: the form, the free flow, and paid categories, which
// the app never takes (decided 2026-12-29): those entries are made outside the
// app, on the organiser's web form when the category has one.

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockDismissTo = jest.fn();
let mockParams: Record<string, string | undefined> = {};
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({
    push: (...a: unknown[]) => mockPush(...a), back: () => mockBack(), canGoBack: () => true, replace: jest.fn(),
    dismissTo: (...a: unknown[]) => mockDismissTo(...a),
  }),
}));

let mockBase: Record<string, unknown> = {};
jest.mock('@/lib/useTournament', () => ({ useTournament: () => mockBase }));

jest.mock('@/api/tournaments', () => ({ registerEntry: jest.fn(), getMyEntries: jest.fn(), getTournamentTeams: jest.fn(async () => []) }));

const mine = getMyEntries as jest.Mock;
const register = registerEntry as jest.Mock;

const tournament = (over: Record<string, unknown> = {}) => ({
  _id: 't1', name: 'Arohance Open', sport: 'badminton', status: 'registration_open', teamsCount: 4,
  startDate: '2026-10-20T06:00:00.000Z', endDate: '2026-10-20T08:00:00.000Z', registrationDeadline: '2099-10-17T06:00:00.000Z',
  venue: { name: 'Tiger Stadium', city: 'Bengaluru' }, ...over,
});
const category = (over: Record<string, unknown> = {}) => ({
  _id: 'c1', tournamentId: 't1', name: "Men's Singles", status: 'registration', gender: 'male', matchType: 'singles', bracketType: 'knockout',
  matchFormat: { bestOf: 3, pointsPerGame: 21 }, maxRegistrations: 64, registrationFee: 600, isPaidRegistration: true, ...over,
});
const free = (over: Record<string, unknown> = {}) => category({ isPaidRegistration: false, registrationFee: 0, ...over });
const entry = (over: Record<string, unknown> = {}) => ({ _id: 'r1', tournamentId: 't1', categoryId: 'c1', status: 'pending', createdAt: '2026-10-22T04:00:00.000Z', ...over });
const base = (t = tournament(), c = category(), entries: unknown[] = []) => ({
  data: { tournament: t, categories: [c], mine: entries }, loading: false, error: false, reload: jest.fn(),
});
// Jan 1 of the year 27 years ago, local time: 27 on every day of this year.
const DOB = new Date(new Date().getFullYear() - 27, 0, 1).toISOString();
const USER = { _id: 'u1', firstName: 'Aarav', lastName: 'Menon', email: 'aarav@kria.club', phone: '9812345412', status: 'active', gender: 'male', dateOfBirth: DOB };
const PROFILE = { firstName: 'Aarav', lastName: 'Menon', age: 27, gender: 'male', phone: '9812345412', skillLevel: 'advanced' };
const ORGANISER = 'Entries for this category are taken by the organiser, outside the app.';

const renderScreen = (user: Record<string, unknown> | null = USER) =>
  render(
    <Provider store={configureStore({ reducer: { auth: authReducer }, preloadedState: { auth: { ...authReducer(undefined, { type: '@@init' }), user } as never } })}>
      <CategoryScreen />
    </Provider>,
  );
const settle = () => act(async () => {});
const disabled = (label: string) => screen.getByLabelText(label).props.accessibilityState.disabled;

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { categoryId: 'c1', tournamentId: 't1' };
  mockBase = base(tournament(), free());
  mine.mockResolvedValue([]);
});

describe('2b form', () => {
  it('shows facts, how it works, your entry and a free entry', async () => {
    renderScreen();
    expect(screen.getByText("Men's Singles")).toBeTruthy();
    expect(screen.getByText('Arohance Open')).toBeTruthy();
    expect(screen.getByText('Limited to 64')).toBeTruthy();
    expect(screen.getByText('Aarav Menon')).toBeTruthy();
    expect(screen.getByText('Male · 27 · 98••• ••412')).toBeTruthy();
    expect(screen.getByText('Entry fee')).toBeTruthy();
    expect(screen.getByText('Free entry')).toBeTruthy();
    expect(await screen.findByLabelText('Register')).toBeTruthy();
  });

  it('Register is disabled until a skill level is picked', async () => {
    renderScreen();
    await settle();
    expect(disabled('Register')).toBe(true);
    fireEvent.press(screen.getByLabelText('Register'));
    expect(register).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('Intermediate'));
    await waitFor(() => expect(disabled('Register')).toBe(false));
  });

  it('missing DOB blocks entry and links to Edit profile', async () => {
    renderScreen({ ...USER, dateOfBirth: undefined });
    expect(screen.getAllByText('Add your date of birth to enter')).toHaveLength(1);
    expect(screen.queryByText('Add your date of birth and gender to enter')).toBeNull();
    fireEvent.press(screen.getByText('Advanced'));
    await waitFor(() => expect(disabled('Register')).toBe(true));
    fireEvent.press(screen.getByText('Edit profile'));
    expect(mockPush).toHaveBeenCalledWith('/profile/edit');
  });

  it('a Google player with no phone is asked for it, once (#35)', async () => {
    renderScreen({ ...USER, phone: undefined });
    fireEvent.press(screen.getByText('Advanced'));
    await waitFor(() => expect(disabled('Register')).toBe(true));
    expect(screen.getAllByText('Add your mobile number to enter')).toHaveLength(1);
    expect(screen.queryByText(/Organisers see this snapshot/)).toBeNull();
  });

  it('a category that is not theirs says so, without asking for a phone', async () => {
    renderScreen({ ...USER, gender: 'female', phone: undefined });
    expect(await screen.findByText('This category is for men')).toBeTruthy();
    expect(screen.queryByText('Add your mobile number to enter')).toBeNull();
  });

  it('closed entries show why, with no Register', async () => {
    mockBase = base(tournament(), free({ status: 'auction' }));
    renderScreen();
    await settle();
    expect(screen.getByText('Entries are closed')).toBeTruthy();
    expect(screen.queryByLabelText('Register')).toBeNull();
  });

  it('logged out offers log in instead of Register', () => {
    renderScreen(null);
    fireEvent.press(screen.getByLabelText('Log in to register'));
    expect(mockPush).toHaveBeenCalledWith('/(auth)/login');
    expect(screen.queryByLabelText('Register')).toBeNull();
  });

  it('a missing tournament id says so, with back', () => {
    mockParams = { categoryId: 'c1' };
    renderScreen();
    expect(screen.getByText("Couldn't open this category")).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Back'));
    expect(mockBack).toHaveBeenCalled();
  });
});

describe('2b paid category', () => {
  beforeEach(() => { mockBase = base(); });

  it('a paid category says the organiser takes entries, with no Pay or Register', async () => {
    renderScreen();
    await settle();
    expect(screen.getByText(ORGANISER)).toBeTruthy();
    expect(screen.getByText('Register with the organiser')).toBeTruthy();
    expect(screen.getByText('₹600')).toBeTruthy();
    expect(screen.queryByLabelText(/Pay|Register/)).toBeNull();
    expect(screen.queryByText('Skill level')).toBeNull();
    expect(screen.queryByText('Aarav Menon')).toBeNull();
    expect(register).not.toHaveBeenCalled();
  });

  it('a paid category with a form opens it in the browser', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    mockBase = base(tournament(), category({ registrationFormUrl: 'https://kria.club/enter/f1' }));
    renderScreen();
    await settle();
    expect(screen.queryByText(ORGANISER)).toBeNull();
    expect(screen.getByText("Fill in the organiser's form and pay the entry fee in your browser.")).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Register on the web'));
    expect(open).toHaveBeenCalledWith('https://kria.club/enter/f1');
    expect(register).not.toHaveBeenCalled();
  });

  it('a browser that fails to open leaves the screen as it was', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no browser'));
    mockBase = base(tournament(), category({ registrationFormUrl: 'https://kria.club/enter/f1' }));
    renderScreen();
    await settle();
    fireEvent.press(screen.getByLabelText('Register on the web'));
    await settle();
    expect(screen.getByLabelText('Register on the web')).toBeTruthy();
  });

  // The form asks for an email itself, so there is nothing to log in for first.
  it('logged out on a paid category with a form offers it, not Log in', async () => {
    mockBase = base(tournament(), category({ registrationFormUrl: 'https://kria.club/enter/f1' }));
    renderScreen(null);
    await settle();
    expect(screen.getByLabelText('Register on the web')).toBeTruthy();
    expect(screen.queryByLabelText('Log in to register')).toBeNull();
  });

  it('a paid category without a form keeps the organiser line', async () => {
    renderScreen();
    await settle();
    expect(screen.getByText(ORGANISER)).toBeTruthy();
    expect(screen.queryByLabelText('Register on the web')).toBeNull();
  });

  it('a closed paid category shows no web button', async () => {
    mockBase = base(tournament(), category({ status: 'auction', registrationFormUrl: 'https://kria.club/enter/f1' }));
    renderScreen();
    await settle();
    expect(screen.getByText('Entries are closed')).toBeTruthy();
    expect(screen.queryByLabelText('Register on the web')).toBeNull();
  });

  it('a paid category with closed entries says Entries are closed', async () => {
    mockBase = base(tournament(), category({ status: 'auction' }));
    renderScreen();
    await settle();
    expect(screen.getByText('Entries are closed')).toBeTruthy();
    expect(screen.queryByText(ORGANISER)).toBeNull();
  });

  it('logged out on a closed paid category says Entries are closed', async () => {
    mockBase = base(tournament(), category({ status: 'auction' }));
    renderScreen(null);
    await settle();
    expect(screen.getByText('Entries are closed')).toBeTruthy();
    expect(screen.queryByText(ORGANISER)).toBeNull();
    expect(screen.queryByLabelText('Log in to register')).toBeNull();
  });

  it('logged out on a paid category shows the organiser note, not Log in', async () => {
    renderScreen(null);
    await settle();
    expect(screen.getByText(ORGANISER)).toBeTruthy();
    expect(screen.queryByLabelText('Log in to register')).toBeNull();
  });

  it('a paid category with a fee of 0 offers Register', async () => {
    mockBase = base(tournament(), category({ registrationFee: 0 }));
    renderScreen();
    expect(await screen.findByLabelText('Register')).toBeTruthy();
    expect(screen.queryByText(ORGANISER)).toBeNull();
  });

  // An entry paid on the web still opens on its timeline.
  it('a paid entry that already exists opens on the status timeline', async () => {
    mockBase = base(tournament(), category(), [entry({ status: 'approved' })]);
    renderScreen();
    await settle();
    expect(screen.getByText("You're approved")).toBeTruthy();
    for (const t of ['Payment received', 'Pending approval', 'Approved', 'In the auction pool', 'Assigned to a team']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect(screen.queryByText(ORGANISER)).toBeNull();
  });
});

describe('2b free flow and entered view', () => {
  it('free category registers', async () => {
    register.mockResolvedValue(undefined);
    mine.mockResolvedValue([entry()]);
    renderScreen();
    fireEvent.press(screen.getByText('Beginner'));
    await waitFor(() => expect(disabled('Register')).toBe(false));
    fireEvent.press(screen.getByLabelText('Register'));
    expect(await screen.findByText("You're in the queue for approval")).toBeTruthy();
    expect(register).toHaveBeenCalledWith({ tournamentId: 't1', categoryId: 'c1', profile: { ...PROFILE, skillLevel: 'beginner' } });
    // Opened from Profile, going back would land on Profile: go to the tournament instead.
    fireEvent.press(screen.getByLabelText('Back to tournament'));
    expect(mockDismissTo).toHaveBeenCalledWith({ pathname: '/tournament/[id]', params: { id: 't1' } });
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('a free registration refusal shows the server message', async () => {
    register.mockRejectedValue({ response: { data: { message: 'This category is full.' } } });
    renderScreen();
    fireEvent.press(screen.getByText('Beginner'));
    await waitFor(() => expect(disabled('Register')).toBe(false));
    fireEvent.press(screen.getByLabelText('Register'));
    expect(await screen.findByText('This category is full.')).toBeTruthy();
  });

  // The server keeps a withdrawn registration, so entering again is always refused.
  it('a withdrawn paid entry opens on the entered view, with no Register', async () => {
    mockBase = base(tournament(), category(), [entry({ status: 'withdrawn' })]);
    renderScreen();
    await settle();
    expect(screen.getByText('You withdrew this entry')).toBeTruthy();
    expect(screen.getByText('Withdrawn')).toBeTruthy();
    expect(screen.queryByLabelText('Register')).toBeNull();
    expect(screen.getByLabelText('Back to tournament')).toBeTruthy();
  });

  it('a withdrawn free entry offers no Register either', async () => {
    mockBase = base(tournament(), free(), [entry({ status: 'withdrawn' })]);
    renderScreen();
    await settle();
    expect(screen.getByText('You withdrew this entry')).toBeTruthy();
    expect(screen.queryByLabelText('Register')).toBeNull();
  });
});
