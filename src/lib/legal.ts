import { Linking } from 'react-native';

// LAUNCH-AUDIT B8: the privacy policy and terms live on kria.club (the web
// client's /privacy and /terms), where the Play listing links too.
export const PRIVACY_URL = 'https://kria.club/privacy';
export const TERMS_URL = 'https://kria.club/terms';

/** Opens a legal page in the browser. A phone with nothing to open it with is not an error. */
export async function openLegal(url: string): Promise<void> {
  await Linking.openURL(url).catch(() => undefined);
}
