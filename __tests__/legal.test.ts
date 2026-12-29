import { Linking } from 'react-native';
import { openLegal, PRIVACY_URL, TERMS_URL } from '@/lib/legal';

// LAUNCH-AUDIT B8: Play wants the privacy policy reachable from inside the app.

afterEach(() => jest.restoreAllMocks());

it('points at the live pages', () => {
  expect(PRIVACY_URL).toBe('https://kria.club/privacy');
  expect(TERMS_URL).toBe('https://kria.club/terms');
});

it('opens the page in the browser', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await openLegal(TERMS_URL);
  expect(open).toHaveBeenCalledWith(TERMS_URL);
});

it('a phone with no browser is not an error', async () => {
  jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('No app to open it'));
  await expect(openLegal(PRIVACY_URL)).resolves.toBeUndefined();
});
