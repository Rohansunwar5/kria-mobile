# No In-App Payment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Kria app never starts, takes or confirms a payment; paid categories explain that the organiser takes entries outside the app.

**Architecture:** Delete the Razorpay checkout, the saved-payment retry and the payment API calls; the category screen gets a paid-category branch that shows facts and the fee but no entry action. A guard test scans `src/` and `package.json` so a payment path can't come back unnoticed.

**Tech Stack:** Expo SDK 58, expo-router, Jest + @testing-library/react-native.

**Spec:** `mobile/docs/superpowers/specs/2026-12-29-play-launch-design.md` §1

## Global Constraints

- Footer copy for a paid category, exactly: `Entries for this category are taken by the organiser, outside the app.`
- How-it-works step 1 for a paid category, exactly: title `Register with the organiser`, body `This category has an entry fee, so the organiser takes entries outside the app.`
- No server changes. No commits unless the user asks.
- `npm` commands take `--legacy-peer-deps`.

## Review Focus

1. A player whose paid entry already exists (paid on the web) opens the category: they see the status timeline, not the organiser note. Test in Task 2.
2. A paid category whose entries are closed says `Entries are closed`, not the organiser note. Test in Task 2.
3. A logged-out player on a paid category sees the organiser note, not `Log in to register`. Test in Task 2.
4. A category flagged paid with a fee of 0 is free (`isFree`), so `Register` still shows. Test in Task 2.
5. A failed or unpaid row in Profile → Payments offers no `Try again`. Test in Task 3.

---

### Task 1: Guard test — no payment path in the app

**Files:**
- Create: `mobile/__tests__/noInAppPayment.test.ts`

**Interfaces:**
- Produces: nothing other tasks call. It goes green when Tasks 2–4 are done.

- [ ] **Step 1: Write the guard test.** Read every `.ts`/`.tsx` file under `mobile/src` (recursive `fs.readdirSync`), and assert that none contains any of: `checkout.razorpay.com`, `/payments/create-order`, `/payments/verify`, `react-native-webview`. Report the file and needle that matched. Second test: `package.json` `dependencies` has no key `react-native-webview` and no key matching `/razorpay/i`.
- [ ] **Step 2: Run it and watch it fail.** `npx jest __tests__/noInAppPayment.test.ts`. Expected: FAIL, naming `src/components/tournament/RazorpayWebView.tsx` and `src/api/payment.ts`, and `react-native-webview` in package.json.

### Task 2: Category screen — paid categories take no entry

**Files:**
- Modify: `mobile/src/app/category/[categoryId].tsx`
- Modify: `mobile/src/components/tournament/EntryForm.tsx`
- Modify: `mobile/src/lib/entryView.ts` (`howItWorks`)
- Test: `mobile/__tests__/CategoryScreen.test.tsx`, `mobile/__tests__/entryView.test.ts`

**Interfaces:**
- Produces: `EntryForm` loses its `quote` prop. `FEE_LABELS` moves out of `EntryForm.tsx` (Task 3 rehomes it in `paymentsView.ts`; this task moves it there and changes the import).

- [ ] **Step 1: Update the tests first.**
  - `CategoryScreen.test.tsx`: delete the describes `2b paid flow` and `2b saved payment`, the tests `shows the server's quote, and Pay charges its total`, `a failed quote says so, and Pay waits for the price` and `Pay is disabled until a skill level is picked`, and the mocks of `@/api/payment` and `RazorpayWebView`. Rewrite `shows facts, how it works, your entry and the fee maths` to use a free category.
  - Add to `CategoryScreen.test.tsx`:
    - `a paid category says the organiser takes entries, with no Pay or Register`: the footer text is the exact Global Constraints copy, there is no button whose label matches `/Pay|Register/`, the entry fee shows as `rupees(registrationFee)`, and there is no `Skill level` text.
    - `a paid category with closed entries says Entries are closed`.
    - `logged out on a paid category shows the organiser note, not Log in`.
    - `a paid category with a fee of 0 offers Register`.
    - `a paid entry that already exists opens on the status timeline` (the fixture's `mine` holds an entry for the paid category).
  - `entryView.test.ts` `paid knockout with teams`: step 1 is now `{ title: 'Register with the organiser', body: 'This category has an entry fee, so the organiser takes entries outside the app.' }`.
- [ ] **Step 2: Run them and watch them fail.** `npx jest __tests__/CategoryScreen.test.tsx __tests__/entryView.test.ts`. Expected: the new paid-category tests and the `howItWorks` test fail.
- [ ] **Step 3: Implement.**
  - **Category screen:** remove `checkout`, `pending`, `checked`, `confirming`, `failed`, `paidNow`, `quote*`, `pay`, `onPaid`, `confirm`, the pending `useEffect`, the quote `useEffect`, the failure panel and the `Modal`.
  - **Footer order** when there is no entry: `CLOSED` text, then the paid note (`!free`), then `LOGIN`, then `Register`.
  - **Paid category:** render `EntryForm` with `user={null}` and no `onSkill`.
  - **`EntryForm`:** the section heading becomes `Entry fee`. A free category shows `Free entry`; a paid one shows `rupees(c.registrationFee)`. Drop the fee rows, the skeleton and the Razorpay line.
  - **`howItWorks`:** use the paid step from Global Constraints when `!isFree(c)`. Today's check reads `c.isPaidRegistration`; Review Focus 4 needs `isFree`.
- [ ] **Step 4: Run them and watch them pass.** Same command. Expected: PASS.

### Task 3: Payments history — read only

**Files:**
- Modify: `mobile/src/lib/paymentsView.ts`, `mobile/src/app/profile/invoices.tsx`
- Test: `mobile/__tests__/paymentsView.test.ts`, `mobile/__tests__/PaymentsScreen.test.tsx`

**Interfaces:**
- Produces: `PaymentLook = { label: string; tone: 'paid' | 'open' | 'failed' | 'refunded' }`, with no `retry`. `FEE_LABELS` is exported from `paymentsView.ts`, with the same values.

- [ ] **Step 1: Update the tests first.**
  - Delete `offers a retry only where money can still land`.
  - Add to `PaymentsScreen.test.tsx`: `a failed payment opens with no Try again`. Fixture: one invoice with `status: 'failed'`, `categoryId` and `tournamentId` set. Open its sheet, then assert `queryByText('Try again')` is null.
- [ ] **Step 2: Run them and watch them fail.** `npx jest __tests__/PaymentsScreen.test.tsx`. Expected: the new test fails, because `Try again` is still there.
- [ ] **Step 3: Implement.** Remove `retry` from `paymentLook` and the `Try again` button from `invoices.tsx`.
- [ ] **Step 4: Run them and watch them pass.** `npx jest __tests__/PaymentsScreen.test.tsx __tests__/paymentsView.test.ts`. Expected: PASS.

### Task 4: Delete the checkout and uninstall the WebView

**Files:**
- Delete: `mobile/src/components/tournament/RazorpayWebView.tsx`, `mobile/src/lib/pendingPayment.ts`, `mobile/__tests__/RazorpayWebView.test.tsx`, `mobile/__tests__/pendingPayment.test.ts`, `mobile/__tests__/paymentApi.test.ts`
- Modify: `mobile/src/api/payment.ts`: keep only `Invoice` and `getMyPayments`
- Modify: `mobile/package.json`, `mobile/package-lock.json`, via `npm uninstall react-native-webview --legacy-peer-deps`

- [ ] **Step 1: Delete and trim** as listed.
- [ ] **Step 2: Run the guard and watch it pass.** `npx jest __tests__/noInAppPayment.test.ts`. Expected: PASS.
- [ ] **Step 3: Run the gates.**
  - `npx tsc --noEmit`: no output.
  - `npx jest`: every suite passes.
  - `npx expo config --json`: exit 0.
  - `npx expo-doctor`: all checks pass.
