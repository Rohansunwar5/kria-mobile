# Paid entries through a web registration form (Cashfree)

Date: 30 December 2026. Touches three repos: `server/` (most of the work), `client/` (the dashboard and the public form page) and `mobile/` (one button, and payment history).

## 1. Intent

The mobile app takes no payment (decided 29 Dec 2026; guard test `mobile/__tests__/noInAppPayment.test.ts`). Players still need a way to enter paid categories. The user's plan: "the registration happens through the form provided by the organizer, which will be created through our dashboard." Players open the form on the web, fill it in, and pay on the page. The server checks the database: a known player's entry goes on their account. A new player gets a partial account and later signs in to the app with their email and a code, then sets their own password.

Gateways: "We are not using Razorpay. We will be using Cashfree, and later on, we'll be integrating other payment gateways too." The organizer picks the gateway when making the form. The money goes to Kria's own Cashfree account. "Remove the old complicated math of the payment, that platform fee and all are not required as of now. Direct to direct payment. No percentage cuts."

The user has Cashfree test (sandbox) keys.

## 2. Goals

- An organizer makes a registration form for a paid category from the dashboard, picks its gateway (Cashfree for now), publishes it and gets a link to share.
- Anyone with the link can enter: no app account or sign-in needed beforehand.
- The form asks for first name, last name, email, phone, date of birth and gender, and a skill level (see 6.3). A parent or guardian tick appears for 13–17-year-olds. All are required.
- The email is proven with a six-digit code before any money moves.
- A known email puts the entry on that account. An unknown email creates an account that can sign in to the app with an emailed code right away.
- The player pays exactly the category's entry fee through Cashfree, into Kria's account. No platform fee, gateway fee or GST is added.
- The entry is made exactly once, when Cashfree confirms the money, even if the player closes the tab.
- Razorpay and the fee formula are removed from all three repos.
- Gateways sit behind one interface, so adding one later is one adapter plus one dropdown option.

## 3. Non-goals

- Free categories through the form. They stay app-only, as today.
- Organizers' own gateway accounts, payouts to organizers, any platform fee or split payments.
- A second gateway. Only the interface and the Cashfree adapter are built.
- Questions the organizer adds to the form. The fields are fixed.
- Photo upload or phone verification on the form.
- Automatic refunds through Cashfree's refund API. Refunds stay manual, as today (6.8).
- A refund policy for a player's own withdrawal (still LAUNCH-AUDIT B8's call).

## 4. Anti-goals (a failure even if it works)

- Any payment inside the mobile app. The app may only open the form in the phone's browser.
- An entry made on the browser's word. Only a signed Cashfree webhook, or the server asking Cashfree itself, makes an entry.
- One entry charged twice.
- An entry, or account details, attached to an email whose owner didn't enter the code.
- A form showing a player's account details to anyone who hasn't entered the code.

## 5. Approaches considered

- **A. Our form, Cashfree's checkout opened on our page (chosen by the user).** The server creates a Cashfree order. The page opens Cashfree's checkout (JS SDK, `payment_session_id`) and comes back to our "you're in" page. Cashfree's webhook, and a server-side status check from the return page, make the entry. Payment stays on kria.club, and each gateway is one adapter.
- **B. Cashfree payment links.** The server makes a link and sends the player to Cashfree's own page. There's less front-end work, but the player leaves kria.club, links expire, and each gateway's link product differs, which makes the gateway choice harder. Not chosen.
- **Pay first on Cashfree's no-code Payment Forms, then import the entries.** Dropped: our database and entry rules can't be checked before the money is taken.

## 6. Design

### 6.1 Organizer: making the form

- In the dashboard's Categories section, a paid category (`isPaidRegistration` with `registrationFee > 0`) gets a **Registration form** action. Free categories don't.
- The panel offers:
  - **Gateway:** a dropdown. Cashfree is the only option for now.
  - **Publish:** shows the link (`https://kria.club/enter/<formId>`) with a copy button.
  - **Close form / Reopen form.**
- One form per category, stored in a new `RegistrationForm` collection, not on the category: categories live in per-sport collections. It holds `tournamentId`, `categoryId` (unique), `gateway`, `status` (`open` | `closed`), `createdBy` and timestamps.
- Who can do this: the same people who can edit the tournament's categories (`tournamentRepository.isOrganizerOrStaff`, plus the existing role rules for editing).
- Changing the gateway affects only orders made after the change. An order keeps the gateway it was made with.

### 6.2 When the form takes entries

The form takes entries only while all of these hold. They're the same rules the app follows, plus the form's own status:
- the form is `open`;
- the tournament is `registration_open` and its `registrationDeadline` hasn't passed;
- the category is in `registration` status, is still paid with a fee above 0, and isn't full.

Otherwise the page names the reason: "Entries have closed", "This category is full", or "This form isn't taking entries". The checks are made on every step on the server, not only when the page loads.

### 6.3 The player's steps

1. **Open the link.** The page shows the tournament, the category, the fee, the date and venue, and the facts from the public category (format, age and gender rules, slots left).
2. **Email.** The server sends a six-digit code.
3. **Code.** When it's correct, the server returns:
   - a short-lived form token (JWT: `{ email, formId, purpose: 'form-entry' }`, 30 minutes). It isn't a sign-in token: the auth guards must refuse it, as they already refuse `signSetupToken`'s tokens.
   - whether the email has an account, and if so its first name, last name, phone, date of birth and gender, to fill in the form;
   - whether they're already entered in this category. If so, the page says "You're already in" and stops.
4. **Details.**
   - Everyone: first name, last name, phone, skill level. Skill level uses the app's four choices (beginner, intermediate, advanced, professional), because the app asks for it and organizers use it in auctions.
   - A new player also gives date of birth and gender, and ticks the guardian box if they're 13–17.
   - For an existing account, date of birth and gender are shown read-only when the account has them ("change these in the app"), because the entry rules read them from the account. If the account lacks them, the form asks.
5. **Pay.**
   - The server makes or updates the account (6.4) and runs `assertCanEnter`, so every rule (age, gender, minimum age, guardian consent, multi-category, capacity, already entered) is checked before any money moves.
   - Then it creates or reuses a Cashfree order (6.5), and the page opens Cashfree's checkout.
6. **Return page** (`/enter/<formId>/done?order_id=...`). It shows "Checking your payment…", then "You're in" or "Payment didn't go through", with a button to try again.

### 6.4 Accounts

Accounts are matched by email, lowercased, exactly as `player.email` is stored.

- **No account:**
  - Create one: first name, last name, email, phone, date of birth and gender from the form.
  - It has `status: verified` (the code proved the email), `authProvider: email`, no password, and `guardianConsentAt` if the box was ticked.
  - It's created at the Pay step, not when the code is entered, so a form abandoned before Pay leaves no account behind. An account made at Pay stays even if the payment then fails: the email is proven and the details are the player's own.
  - Before it's saved, the entry checks run on the form's values: the minimum age and guardian consent (`assertAgeAllowed`), and the category's age and gender rules. For this case only, `assertCanEnter` may take the player's date of birth, gender and guardian consent as arguments instead of reading the account. So an entry that would be refused never creates an account.
  - Such an account can sign in right away: `loginWithOtp` accepts a verified account, and `loginWithPassword` already tells a password-less account to use a code. The player sets a password through "forgot password".
- **`verified` account:** the entry goes on it.
  - Missing date of birth, gender, last name or phone (a Google account, SERVER-GAPS #35) are saved to the account from the form.
  - Values the account already has are never overwritten.
  - The entry's name and phone come from the form (a snapshot, as the app's entry does).
- **`pending` or `otp_verified` account** (an app sign-up started and not finished): the code proves the email, so the account becomes `verified` with the form's details, as if it were new.
- **Suspended or inactive account:** refused: "This account can't enter. Contact support."
- **Deleted account:** its email was replaced when it was deleted, so the email reads as new.

### 6.5 Orders and the gateway interface

- A `PaymentGateway` interface on the server, one adapter per gateway, picked by the form's `gateway`:
  - `createOrder({ orderId, amount, customer: { id, name, email, phone }, returnUrl, notifyUrl })` returns `{ gatewayOrderId, checkout }`. `checkout` is what the page needs to open the checkout; for Cashfree, `{ paymentSessionId, mode }`.
  - `getOrder(gatewayOrderId)` returns `{ status: 'paid' | 'pending' | 'failed', paidAmount, gatewayPaymentId }`.
  - `parseWebhook(rawBody, headers)` returns a verified event, `{ type: 'paid' | 'refunded' | 'other', gatewayOrderId, gatewayPaymentId, amount }`, or throws on a bad signature.
- **Cashfree adapter:**
  - Uses PG Orders (`POST /pg/orders`, `GET /pg/orders/{order_id}`, `GET /pg/orders/{order_id}/payments`).
  - Pins `x-api-version` to the current version and doesn't rely on the default.
  - Sandbox or production comes from config.
  - Our own order id is the `order_id`. `customer_phone` is required by Cashfree, and the form always has it.
  - `return_url` points to the return page with `{order_id}`, and `notify_url` to the webhook.
- **Webhook check:** base64 of HMAC-SHA256 over `x-webhook-timestamp` + the raw body, keyed with the Cashfree secret key, compared in constant time. Timestamps older than 5 minutes are refused.
- **Reuse:** the existing H13 rule carries over. An open order for the same player and category is reused while the gateway still takes payment on it and the amount hasn't changed. An order the gateway already has money for becomes the entry instead of a second charge.
- **Amount:** `amount` = `category.registrationFee`, in INR. `quoteFee` and the fee breakdown are deleted.

### 6.6 The entry is made exactly once

The existing `_fulfil` carries over: it creates the registration under the unique (player, tournament, category) index, marks the payment paid, and flags a refund if the entry was already rejected or the tournament cancelled. Three paths call it:
- the Cashfree webhook (`POST /payments/webhook/cashfree`): a payment success whose amount matches the order. A refund success marks the payment refunded. Every other event is acknowledged with a 200;
- the return page's status call (public `GET /forms/orders/:orderId`). When the payment is still `created`, it asks Cashfree with `getOrder` and fulfils if paid. It returns only the status and the category name;
- `createOrder`'s reuse check (6.5).

The entry snapshot holds the form's first name, last name, phone and skill level, the age from the date of birth on the day of entry, the account's gender, and the account's photo if it has one. As today, an entry starts `pending` for the organizer to approve. Doubles entries stay individual, as in the app: each partner fills in the form, and the organizer pairs them.

### 6.7 Emails

- **Code email:** uses the existing OTP template and limits.
- **"You're in" email** once the entry is made: tournament, category, amount paid, order id.
- If the form created the account, the same email adds: "Your Kria account is ready. Sign in to the app with this email and a code, and set a password from Forgot password."

### 6.8 Refunds

Unchanged in substance. A paid entry that's rejected, or whose tournament is cancelled, becomes `refund_due`, and `NOTIFY_TO` gets the list. Kria refunds from the Cashfree dashboard, and Cashfree's refund webhook marks the payment `refunded`. The wording in emails and the dashboard changes from Razorpay to the payment's gateway.

### 6.9 The payment record

The `Payment` model becomes gateway-neutral:
- **Fields:**
  - `gateway`
  - `gatewayOrderId` (unique)
  - `gatewayPaymentId`
  - `amount`
  - `currency`
  - `status`
  - `profile`
  - `email`
  - `formId`
  - `playerId`, `tournamentId`, `categoryId` and `registrationId`, as today
- **Removed:** `razorpayOrderId`, `razorpayPaymentId`, `razorpaySignature`, `baseAmount` and `feeBreakdown`.
- **Migration:** live Razorpay was never switched on (LAUNCH-AUDIT O1), so existing payments are test ones. A one-off migration renames their fields, sets `gateway: 'razorpay'` and drops the fee fields. That keeps old rows readable; `razorpay` stays a valid historical label with no adapter.
- **Readers updated to the new fields:**
  - the player's payment history (`/payments/my-payments`; the app's Payments screen drops the fee rows and shows the gateway's order and payment ids);
  - the organizer's Payments section (no fee breakdown; shows the gateway);
  - `getMyRegistrations`.

### 6.10 The app

- The category API includes `registrationFormUrl` when the category has an open form.
- A paid category with a form shows **Register on the web**, which opens that URL in the phone's browser (`Linking.openURL`). Without a form, today's text stays ("the organiser takes entries outside the app").
- No checkout, no WebView and no payment call in the app: `noInAppPayment.test.ts` keeps passing unchanged.
- Play's payments policy lets apps take payment outside Google Play for real-world services such as event entries. Re-check the current policy text before the app build with this button ships (LAUNCH-AUDIT §10 already notes this).

### 6.11 Removing Razorpay

- **Server:**
  - the `razorpay` package, `quoteFee`, `GET /payments/quote`, `POST /payments/create-order`, `POST /payments/verify` and `GET /payments/status/:orderId`;
  - the Razorpay webhook and the `RAZORPAY_*` config;
  - their tests (`paymentQuote`, and the Razorpay parts of `paymentWebhook`, `paymentRefunds` and others), which are rewritten for the new paths.
- **Client:**
  - the dead signed-in web checkout in `PlayerTournamentDetailPage.tsx`, which `/player/*` can no longer reach, and its `api/payment.ts` calls;
  - the Razorpay note in `index.html`;
  - in `netlify.toml`'s CSP, the Razorpay domains are swapped for the Cashfree SDK and checkout domains.
- **Privacy and terms pages:** Razorpay becomes Cashfree. The "Payments" and "Entries and fees" wording describes this flow.

### 6.12 Config

New: `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY` and `CASHFREE_ENV` (`sandbox` | `production`), plus `WEB_URL` (default `https://kria.club`) and `API_URL` (default `https://api.kria.club`) for the return and notify URLs. The client gets the Cashfree mode from the order response, so it needs no key.

### 6.13 Abuse limits

- The public form endpoints use the same per-IP limit as sign-in (`limitByIp('auth', …)`).
- Code sends are limited by `assertCanSendOtp` (5 per email per hour), and each code allows `OTP_MAX_ATTEMPTS` (5) guesses.
- Codes for emails without an account can't live on a player document. They go in a small Mongo collection with a TTL index (10 minutes), not Redis, because the Redis rate limiter fails open.
- Every step after the code needs the form token, and the token must match the form being used.

## 7. Constraints

- **Repos:** three separate git repos (`server`, `client`, `mobile`), each on `main`.
- **Client tests on this machine:** need `NODE_OPTIONS=--no-experimental-webstorage` and must start from `D:/kria/client`, with an uppercase drive letter.
- **Entry rules:** `assertCanEnter` stays the single place they live. The form path calls it with the matched player's id, or with the new player's details (6.4).
- **Paid money is honoured:** once paid, an entry isn't re-checked. That keeps today's behaviour.

## 8. Testing

- **Server unit tests**, with the Cashfree HTTP calls mocked:
  - webhook signature (a known vector, a tampered body, an old timestamp);
  - the account matching cases in 6.4;
  - order reuse and the double-charge guard;
  - webhook and return-page status racing to the same entry;
  - an amount mismatch makes no entry;
  - each closed-form reason in 6.2;
  - the form token refused as a sign-in token;
  - the migration.
- **Client tests:**
  - the dashboard form panel (publish, close, reopen, copy link);
  - the public form's steps, including the existing-account prefill, read-only date of birth and gender, the guardian tick, and the closed and already-entered states;
  - the return page states.
- **Mobile:** the Register on the web button shows only with a form URL, and the no-in-app-payment guard still passes.
- **Manual, with the user's sandbox keys:** an end-to-end run with UPI and cards in Cashfree sandbox, a webhook received through a tunnel, a refund made in the Cashfree dashboard turning the payment Refunded, and a new account signing in to the app with a code.

## 9. Left to the builder

- The exact Cashfree API version to pin, the SDK package (`@cashfreepayments/cashfree-js` on the client; plain HTTP or `cashfree-pg` on the server) and the CSP domains, from Cashfree's current docs.
- Whether the checkout opens as a popup on our page or redirects back. Either way, the return page and the webhook must handle a payment that leaves the page (UPI apps, netbanking).
- Order expiry time.
- The form page's layout, which should follow the site's existing design (`client/docs/superpowers/specs/2026-12-08-website-revamp-design.md`).
- Whether the URL uses the form's id or a shorter code.
- Email template wording.
