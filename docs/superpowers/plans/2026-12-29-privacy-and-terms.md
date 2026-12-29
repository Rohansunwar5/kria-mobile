# Privacy Policy and Terms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Public privacy and terms pages on kria.club, linked from the site, from the app's Settings, and at sign-up in the app and on the web.

**Architecture:** Two static React pages in the web client, built like `DeleteAccountPage` (`SiteLayout`, `usePageTitle`, `.page .wrap.ph.narrow`, `.facts`). The app opens them with `Linking.openURL` from one module holding both URLs.

**Tech Stack:** Client: React 19, react-router, Vite, Vitest + Testing Library. Mobile: Expo SDK 58, Jest.

**Spec:** `mobile/docs/superpowers/specs/2026-12-29-play-launch-design.md` §2

## Global Constraints

- URLs, exactly: `https://kria.club/privacy` and `https://kria.club/terms`.
- Operator name `Kria Sports`, location `Bangalore, India`, contact `info@arohance.com` (a `mailto:` link). Effective date `29 December 2026`.
- Policy content is only what the spec's §2 facts list states. No named officer, no postal address, no refund promise beyond "a rejected or cancelled paid entry is refunded".
- App consent copy, exactly: `By continuing, you agree to Kria's Terms of use and Privacy policy.` The two names are separate tappable links.
- Web consent copy, exactly: `By creating an account, you agree to Kria's Terms of use and Privacy policy.`, with both names as links.
- No commits unless the user asks.

## Review Focus

1. A tap on a policy link in the app opens the exact URL, and a phone with no browser doesn't crash (`openURL` rejection swallowed). Test in Task 3.
2. A direct visit to `/privacy` or `/terms` (not via an in-site link) renders the page. Covered by Netlify's existing SPA fallback, which `/delete-account` already relies on; the route test in Task 1 pins the router side.
3. The deletion instructions in the policy match the real flow: Settings → Delete account in the app, or `/delete-account` on the web. Test in Task 1.
4. The footer shows both links on every site page. Test in Task 2.
5. The consent line on Welcome doesn't push the Google button off a small screen. Not unit-testable; check by eye on a device during internal testing.

---

### Task 1: Privacy and Terms pages (client)

**Files:**
- Create: `client/src/pages/PrivacyPage.tsx`, `client/src/pages/TermsPage.tsx`
- Modify: `client/src/App.tsx`: routes `/privacy` and `/terms` next to `/delete-account`
- Test: `client/src/pages/PrivacyPage.test.tsx`, `client/src/pages/TermsPage.test.tsx`

**Interfaces:**
- Produces: default exports `PrivacyPage` and `TermsPage`. Page titles: `Privacy policy · Kria` and `Terms of use · Kria`.

- [ ] **Step 1: Write the failing tests.**
  - `PrivacyPage.test.tsx`:
    - heading `Privacy policy`; text `Kria Sports`; text `29 December 2026`;
    - a link to `mailto:info@arohance.com`; a link to `/delete-account`;
    - the text `Razorpay`; the text `13`; the text `90 days`.
  - `TermsPage.test.tsx`:
    - heading `Terms of use`; text `Kria Sports`;
    - a link to `/privacy`; text `13`; text `Bengaluru` (the courts).
  - An `App` route test (`client/src/App.routes.test.tsx`): rendering `/privacy` and `/terms` in a `MemoryRouter`-driven App shows each heading. Skip it if `App` can't render under a memory router; the page tests then stand alone.
- [ ] **Step 2: Run them and watch them fail.** `npx vitest run src/pages/PrivacyPage.test.tsx src/pages/TermsPage.test.tsx`. Expected: FAIL, because the modules aren't found.
- [ ] **Step 3: Write the pages.**
  - **Privacy sections:** who we are; what we collect (account, profile, entries and results, photos, push token, support messages, technical logs); what's public; why we use it; who processes it (the spec's processor list); payments; how long we keep it; deleting your account; your rights (access, correction, deletion, grievance, under India's DPDP Act 2023); children (13+, guardian agreement for 13–17); changes; contact.
  - **Terms sections:** who we are; eligibility; your account; tournaments and organisers; entries and fees (paid entries are made on the website, through the organiser, not in the app; rejected or cancelled paid entries are refunded; other refund requests go to info@arohance.com); conduct; your content (photo licence for display); results and records; ending use; disclaimers and liability; governing law (India, courts at Bengaluru); changes; contact.
  - Add the routes.
- [ ] **Step 4: Run them and watch them pass.** Same command. Expected: PASS.

### Task 2: Footer, sitemap and the organiser sign-up line (client)

**Files:**
- Modify: `client/src/site/SiteFooter.tsx`: `Company` column gains `['Privacy policy', '/privacy']` and `['Terms of use', '/terms']`
- Modify: `client/public/sitemap.xml`: two `<url>` entries, `lastmod 2026-12-29`, `changefreq yearly`, `priority 0.3`
- Modify: `client/src/pages/auth/SignUpPage.tsx`: the web consent line under the submit button on the final step
- Test: `client/src/site/SiteLayout.test.tsx`, `client/src/pages/auth/SignUpPage.test.tsx`

- [ ] **Step 1: Write the failing tests.**
  - `SiteLayout.test.tsx`: `footer links the privacy policy and terms` asserts links with names `Privacy policy` → `/privacy` and `Terms of use` → `/terms`.
  - `SignUpPage.test.tsx`: `shows the consent line with both links`.
- [ ] **Step 2: Run them and watch them fail.** `npx vitest run src/site/SiteLayout.test.tsx src/pages/auth/SignUpPage.test.tsx`. Expected: the two new tests fail.
- [ ] **Step 3: Implement** as listed.
- [ ] **Step 4: Run the client gates.**
  - `npx tsc --noEmit`: clean.
  - `npm run lint`: clean.
  - `npx vitest run`: all pass.
  - `npm run build`: OK, and `grep -c "kria.club/privacy\|Privacy policy" dist/assets/*.js` is at least 1.

### Task 3: Links in the app (mobile)

**Files:**
- Create: `mobile/src/lib/legal.ts`
- Create: `mobile/src/components/LegalConsent.tsx`
- Modify: `mobile/src/app/profile/settings.tsx`: an `About` section after `Get help`, with rows `Privacy policy` (icon `info`) and `Terms of use` (icon `gavel`), each with chevron `open_in_new` if that icon exists, else `chevron_right`
- Modify: `mobile/src/app/(auth)/welcome.tsx`: `<LegalConsent />` under the Log in row
- Modify: `mobile/src/app/(auth)/register.tsx`: `<LegalConsent />` above `Send code to my email`
- Test: `mobile/__tests__/SettingsScreen.test.tsx`, `mobile/__tests__/WelcomeScreen.test.tsx`, `mobile/__tests__/SignUpFlow.test.tsx`

**Interfaces:**
- Produces: `PRIVACY_URL`, `TERMS_URL` (strings), and `openLegal(url: string): void`, which calls `Linking.openURL(url)` and swallows a rejection. `LegalConsent(): JSX.Element` renders the app consent copy, with `Terms of use` and `Privacy policy` as `accessibilityRole="link"` texts calling `openLegal`.

- [ ] **Step 1: Write the failing tests.**
  - Settings: `opens the privacy policy and terms` presses `Privacy policy` and `Terms of use` and expects `Linking.openURL` with the two exact URLs. Spy on `Linking.openURL` and resolve it.
  - Welcome: `links the terms and privacy policy` presses both links and expects the same URLs.
  - SignUpFlow: `shows the consent line on step 1`.
  - `openLegal` swallows a rejected `openURL`: `legal.test.ts`, which `await`s a tick and asserts no unhandled rejection.
- [ ] **Step 2: Run them and watch them fail.** `npx jest __tests__/SettingsScreen.test.tsx __tests__/WelcomeScreen.test.tsx __tests__/SignUpFlow.test.tsx __tests__/legal.test.ts`. Expected: the new tests fail.
- [ ] **Step 3: Implement** as listed. Styles follow the file's tokens: consent text `font.regular` 12/17 `colors.text4`, links `font.semibold` `colors.text3`.
- [ ] **Step 4: Run them and watch them pass**, then run the full gates: `npx tsc --noEmit` and `npx jest`.
