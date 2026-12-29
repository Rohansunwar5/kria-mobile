# Play launch: no in-app payment, privacy and terms, store graphics

29 December 2026. Three independent pieces that stand between the Android app and its Play Store submission. Decided in conversation; the user asked to go ahead without further design questions, so the calls marked *mine* were made by Claude and reported to the user.

## 1. No payment inside the app

**Intent (user's words):** "The registration of paid tournaments will all happen through the web dashboard itself (all the links, dashboard are planned for later). Just make sure we are not taking any payment within the mobile application."

- **Goal:** the app never starts, takes or confirms a payment, and ships no Razorpay checkout or WebView.
- **Non-goals:** building the web registration, or any link to it (planned later). Server changes: the server already refuses a paid-category entry without a payment (`server/src/services/tournamentRegistration.service.ts:118`), so the app simply can't make one.
- **Anti-goals:** a player opening a paid category and hitting a dead end with no explanation; any path left in the app that still reaches Razorpay.
- **Decisions (mine):**
  - Paid categories stay visible, with their fee. The entry screen hides the entry card and skill picker, and the footer says: "Entries for this category are taken by the organiser, outside the app." No link.
  - "How it works" step 1 for a paid category: "Register with the organiser" / "This category has an entry fee, so the organiser takes entries outside the app."
  - An entry that already exists (for example, paid on the web) still opens on its status timeline.
  - Profile → Payments stays as read-only history. Its "Try again" button goes.
  - `react-native-webview` is uninstalled: only the checkout used it.
- **Approaches:**
  - **A. Remove the flow, keep paid categories visible.** Chosen.
  - B. Hide paid categories: players couldn't see half a tournament.
  - C. Switch the flow off with a flag: the Razorpay code and WebView would still ship, and "make sure" couldn't be proven.

## 2. Privacy policy and terms (LAUNCH-AUDIT B8)

- **Goal:** public pages Play can link to, linked from inside the app, with consent at sign-up.
- **Decisions (mine):**
  - Pages at `https://kria.club/privacy` and `https://kria.club/terms` in the web client, added to the footer and the sitemap.
  - In the app: Settings gets "Privacy policy" and "Terms of use" rows that open those pages. Welcome and Register get a consent line.
  - The web organiser sign-up gets the same consent line.
  - Only facts the repo states:
    - Operator: "Kria Sports" (the site footer), Bangalore, India. Contact: info@arohance.com.
    - Data: the fields in `server/src/models/player.model.ts`. Public profile: name, photo, city, sport, titles, honours, results and stats.
    - Processors: MongoDB Atlas, Cloudflare R2, Google (sign-in, Gmail, Firebase Cloud Messaging), Expo (push delivery, app updates), Razorpay (web payments), Netlify, the server host.
    - Retention: notifications 90 days; payment records as long as tax law requires; deletion as built in B7.
    - Age: 13 and over, with 13–17 confirming a parent or guardian agrees (H26).
  - Not invented: a named grievance officer, a postal address, or a refund policy beyond what the system does (a rejected or cancelled paid entry is marked refund due, H13). These are flagged to the user.
  - Sentry is not mentioned until it is switched on.
- **Approaches:**
  - **A. Pages in the existing site,** like `DeleteAccountPage`. Chosen.
  - B. A hosted policy generator: another vendor, and generic text that wouldn't match what Kria collects.
  - C. In-app screens only: Play needs a public URL anyway.

## 3. Store graphics

- **Goal:** a 1024×500 feature graphic, plus phone screenshots that show the real app.
- **Decisions (mine):**
  - A script renders the feature graphic from the Kria mark, the Archivo display type and the welcome photo, using headless Edge, into `mobile/assets/store/`.
  - This machine can't run Android, so the same script frames the user's raw phone captures (1080×1920, caption above) from a shot list. The user takes the captures.
- **Approaches:**
  - **A. Frame real captures.** Chosen: Play requires screenshots to show the actual app.
  - B. Render the design mockups: they may not match the shipped app.
  - C. Install the Android SDK and an emulator here: gigabytes of setup for screenshots a phone gives in minutes.

## Constraints

- Mobile: install with `--legacy-peer-deps`. Gates: `npx tsc --noEmit`, `npx jest`, `npx expo config --json`.
- Client: `npx tsc`, `npm run lint`, `npx vitest run`, `npm run build`.
- No commits unless the user asks.
