# Play Store art

Everything the Play listing needs, apart from text:

| Asset | File | Status |
|---|---|---|
| App icon, 512×512 | `assets/store/play-store-icon-512.png` | Done |
| Feature graphic, 1024×500 | `assets/store/feature-graphic.png` | Done (made by the script below) |
| Phone screenshots, 2–8 | `assets/store/screenshots/*.png` | Needs captures from a phone |

## Taking the screenshots

The framed screenshots must show the real app, so the raw captures come from a phone.

1. Install the app on an Android phone: a preview build (`eas build -p android --profile preview`), or Expo Go with `npx expo start`. Google sign-in only works in a build.
2. Sign in to an account with real-looking data: a few matches, a rank and an award.
3. Before each capture, clear the notification shade and charge the phone, so the status bar is clean.
4. Take these six screenshots. Save them in `store/captures/` with exactly these names:

| File | Screen | Caption it gets |
|---|---|---|
| `01-welcome.png` | Welcome, signed out | Play. Compete. Get on the board. |
| `02-home.png` | Home tab | Your matches, your rank, your next game |
| `03-live.png` | Live scoring on a quick match | Score every point live |
| `04-tournament.png` | A tournament's details | Find tournaments near you |
| `05-profile.png` | Your own profile, with awards | A record that counts |
| `06-quick.png` | New quick match | Host a game in seconds |

To change a caption or the order, edit `store/screenshots.json`. Captures are git-ignored, because they can show
notifications or real names.

## Making the art

From `mobile/`:

```bash
node scripts/store-graphics.mjs
```

It redraws the feature graphic and frames every capture it finds as a 1080×1920 PNG in `assets/store/screenshots/`.
It needs Microsoft Edge or Google Chrome. If neither is in its usual place, set `EDGE_PATH` to the browser's `.exe`.
Every output is checked for size and saved without transparency, which Play rejects.
