# Paid entries through web registration forms: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An organizer publishes a registration form for a paid category. Anyone with the link proves their email with a code, gives their details, and pays the exact entry fee through Cashfree into Kria's account. The server then makes the entry once, on an existing or newly created account.

**Architecture:**
- **Server:** a `PaymentGateway` interface with one Cashfree adapter, picked by the form's `gateway`. A gateway-neutral `Payment` model, a `RegistrationForm` model, and a public form flow (`formEntry.service`): email code → form token → order. The existing "make the entry once" step (`fulfil`) is shared by the Cashfree webhook and the return page's status check. Razorpay and the fee formula are removed.
- **Web client:** a dashboard drawer to publish forms, plus public pages at `/enter/:formId` and `/enter/:formId/done`.
- **App:** a "Register on the web" button.

**Tech Stack:**
- Server: Express 4, Mongoose 8, Vitest with mongodb-memory-server and supertest, global `fetch` (Node 26).
- Client: React 18, react-router 6, Vitest, Testing Library, msw, and `@cashfreepayments/cashfree-js`.
- Mobile: Expo, Jest (jest-expo) and Testing Library for React Native.

**Spec:** `mobile/docs/superpowers/specs/2026-12-30-registration-forms-design.md`

## Global Constraints

- **Branches:** work on branch `registration-forms` in each repo. Server and mobile already have it; create it in client.
- **Commits:** every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Amount charged:** exactly `category.registrationFee`, currency `INR`. No platform fee, gateway fee or GST is added anywhere.
- **Gateway keys:** `GatewayKey = 'cashfree'`. The Payment model also accepts the historical `'razorpay'`, which has no adapter.
- **Cashfree API version:** pinned in one constant, `CASHFREE_API_VERSION = '2025-01-01'`. Bases: sandbox `https://sandbox.cashfree.com`, production `https://api.cashfree.com`.
- **Email codes:** 6 digits (`generateOtp`), valid 10 minutes, `OTP_MAX_ATTEMPTS` (5) guesses, and 5 sends per email per hour (`assertCanSendOtp`). Sent with the existing `otp.ejs` template.
- **Form token:** a JWT `{ email, formId, purpose: 'form-entry' }` that expires in 30 minutes. It has no `type` field, so `isPlayerLoggedIn` refuses it.
- **Emails:** trimmed and lowercased before every lookup, store and comparison.
- **Phone:** a 10-digit Indian mobile number, matching `/^[6-9]\d{9}$/` once normalised. Normalising removes non-digits, a leading `91` on 12 digits, and a leading `0` on 11 digits.
- **Exact copy (server):**
  - closed reasons: `Entries have closed`, `This category is full`, `This form isn't taking entries`
  - `You have already paid for this category.`
  - `This account can't enter. Contact support.`
  - `Your form timed out. Enter your email again.`
  - `Only a paid category can have a registration form.`
  - `Enter a 10-digit mobile number.`
  - `Date of birth is required.`
  - `Gender is required.`
- **Exact copy (email, new accounts):** `Your Kria account is ready. Sign in to the app with this email and a code, and set a password from Forgot password.`
- **The app:** no checkout, no WebView and no payment call. It may only `Linking.openURL` the form. `mobile/__tests__/noInAppPayment.test.ts` stays unchanged and passing.
- **Deploy order:** run `scripts/migrate-payments-gateway.ts` against production before the new server boots. The new unique `gatewayOrderId` index can't build while old rows lack the field.
- **Running tests:**
  - Server, from `D:/kria/server`: `npx vitest run <file>`.
  - Client, from PowerShell (uppercase drive, webstorage flag): `Set-Location D:\kria\client; $env:NODE_OPTIONS='--no-experimental-webstorage'; npx vitest run <file>`.
  - Mobile, from `D:/kria/mobile`: `npx jest <file>`.

## Review Focus

1. **The legacy unique index `razorpayOrderId_1` survives the migration.** The second new payment would then fail with a duplicate null key. The migration must drop it (test in Task 2).
2. **An email typed with capitals or spaces** (`" Asha@Kria.Test "`) must find the same code and the same account as `asha@kria.test` (test in Task 5).
3. **A phone typed as `+91 98765 43210` or `098765 43210`** must reach Cashfree as `9876543210`. A short number must be refused with the phone message (test in Task 6).
4. **A redelivered webhook, or the webhook racing the return page's check,** must make one entry and send one email (test in Task 7).
5. **A fee changed by the organizer after an order opened:** money paid on the old order still makes the entry, checked against the order's own amount, and the next Pay opens a new order at the new fee (test in Task 6).

---

## Server (`D:/kria/server`)

### Task 1: The gateway interface and the Cashfree adapter

**Files:**
- Create: `src/services/gateways/types.ts`, `src/services/gateways/cashfree.gateway.ts`, `src/services/gateways/index.ts`
- Create: `test/helpers/gateway.ts`, `test/cashfreeGateway.test.ts`
- Modify: `src/config/index.ts` (add the Cashfree and URL settings; the Razorpay ones go in Task 2), `test/setup.ts` (add env)

**Interfaces:**
- Produces, in `types.ts`:
  ```ts
  export type GatewayKey = 'cashfree';
  export interface GatewayCustomer { id: string; name: string; email: string; phone: string }
  export type GatewayCheckout = { gateway: 'cashfree'; paymentSessionId: string; mode: 'sandbox' | 'production' };
  export interface GatewayOrder { status: 'paid' | 'pending' | 'failed'; paidAmount?: number; gatewayPaymentId?: string; checkout?: GatewayCheckout }
  export type GatewayEvent =
    | { type: 'paid'; gatewayOrderId: string; gatewayPaymentId: string; amount: number }
    | { type: 'refunded'; gatewayOrderId: string }
    | { type: 'other' };
  export interface PaymentGateway {
    key: GatewayKey;
    createOrder(p: { orderId: string; amount: number; customer: GatewayCustomer; returnUrl: string; notifyUrl: string }): Promise<{ gatewayOrderId: string; checkout: GatewayCheckout }>;
    getOrder(gatewayOrderId: string): Promise<GatewayOrder>;
    parseWebhook(rawBody: Buffer | undefined, headers: Record<string, string | undefined>): GatewayEvent;
  }
  ```
- Produces, in `index.ts`: `GATEWAY_KEYS: GatewayKey[] = ['cashfree']`; `isGatewayKey(k: string): k is GatewayKey`; `getGateway(key: string): PaymentGateway`, which throws `BadRequestError('Unknown payment gateway.')`.
- Produces, in config:
  - `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`;
  - `CASHFREE_ENV: 'sandbox' | 'production'`, default `'sandbox'`;
  - `WEB_URL`, default `'https://kria.club'`, trailing `/` trimmed;
  - `API_URL`, default `'https://api.kria.club'`, trailing `/` trimmed.
- Produces, in `test/helpers/gateway.ts`:
  - `fakeGateway: PaymentGateway`, key `'cashfree'`. Its `createOrder` records into `fake.orders`, its `getOrder` reads from them, and its `parseWebhook` is the real Cashfree one.
  - `fake` state: `{ orders: Map<string, { amount: number; status: 'pending' | 'paid' | 'failed'; paymentId?: string }>; created: number; customers: GatewayCustomer[] }`.
  - `payFake(orderId: string, paymentId = 'cf_pay_1'): void` and `resetFake(): void`.
  - `cashfreeWebhook(app, body: object, opts?: { timestamp?: string; signature?: string })`: a supertest request to `POST /payments/webhook/cashfree`, signed with `process.env.CASHFREE_SECRET_KEY`.
  - Payload builders: `paidEvent(orderId, amount, paymentId = 'cf_pay_1')` and `refundEvent(orderId)`.

- [ ] **Step 0: Confirm Cashfree's field names.** Open the docs for version `2025-01-01`: Create Order, Get Order, Get Payments for an Order, the payment webhooks (`PAYMENT_SUCCESS_WEBHOOK`), the refund webhook (`REFUND_STATUS_WEBHOOK`) and webhook signature verification. Fix any field name below that differs, in this task's code and tests.
  - **What the plan assumes:**
    - Create Order sends `order_id`, `order_amount`, `order_currency`, `customer_details.{customer_id,customer_name,customer_email,customer_phone}` and `order_meta.{return_url,notify_url}`, and returns `payment_session_id`.
    - Get Order returns `order_status` (`ACTIVE`, `PAID`, `EXPIRED`, `TERMINATED`, `TERMINATION_REQUESTED`) and `payment_session_id`.
    - Get Payments returns `[{ cf_payment_id, payment_status, payment_amount }]`.
    - The success webhook carries `{ type, data: { order: { order_id, order_amount }, payment: { cf_payment_id, payment_status, payment_amount } } }`.
    - The refund webhook carries `{ type, data: { refund: { order_id, refund_status } } }`.
    - The signature is base64(HMAC-SHA256(timestamp + rawBody, secret)), sent in `x-webhook-signature` and `x-webhook-timestamp`.

- [ ] **Step 1: Write the failing tests** in `test/cashfreeGateway.test.ts`, with `vi.stubGlobal('fetch', ...)` recording calls:

```ts
it('creates an order with the pinned version, the amount in rupees and our own order id', async () => {
  const res = await cashfreeGateway.createOrder({ orderId: 'kria_1', amount: 600, customer: { id: 'p1', name: 'Asha Rao', email: 'asha@kria.test', phone: '9876543210' }, returnUrl: 'https://kria.club/enter/f1/done?order_id={order_id}', notifyUrl: 'https://api.kria.club/payments/webhook/cashfree' });
  expect(call.url).toBe('https://sandbox.cashfree.com/pg/orders');
  expect(call.headers).toMatchObject({ 'x-api-version': '2025-01-01', 'x-client-id': 'cf-test-app', 'x-client-secret': 'cf-test-secret' });
  expect(call.body).toMatchObject({ order_id: 'kria_1', order_amount: 600, order_currency: 'INR', customer_details: { customer_phone: '9876543210' } });
  expect(res).toEqual({ gatewayOrderId: 'kria_1', checkout: { gateway: 'cashfree', paymentSessionId: 'session_1', mode: 'sandbox' } });
});
it('reads a PAID order as paid, with the successful payment id and amount', ...);          // status 'paid', gatewayPaymentId 'cf_9', paidAmount 600
it('reads an ACTIVE order with no attempt as pending, with a checkout to reuse', ...);        // checkout.paymentSessionId from Get Order
it('reads an ACTIVE order whose latest attempt FAILED or USER_DROPPED as failed', ...);
it('reads EXPIRED, TERMINATED and an unknown order (404) as failed', ...);
it('throws on any other Cashfree error, so nothing is mistaken for unpaid', ...);         // 500 → rejects
it('parses a signed success webhook into a paid event', ...);                               // { type:'paid', gatewayOrderId, gatewayPaymentId, amount: 600 }
it('parses a signed refund webhook with refund_status SUCCESS into a refunded event', ...);
it('reads every other signed event as other', ...);
it('refuses a bad signature, a missing body and a timestamp more than 5 minutes off', ...); // throws /invalid webhook signature/i
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run test/cashfreeGateway.test.ts`. Expected: FAIL, because the module isn't found.

- [ ] **Step 3: Implement `cashfreeGateway: PaymentGateway`** in `src/services/gateways/cashfree.gateway.ts`, plus the registry in `index.ts`.
  - Calls use `fetch`, with the base picked by `config.CASHFREE_ENV`.
  - `x-webhook-timestamp` is read as milliseconds when it's 13 or more digits, otherwise as seconds. Anything more than 5 minutes from now is refused.
  - The signature is compared with `crypto.timingSafeEqual` on equal-length buffers.
  - Amounts are compared and returned in rupees.

- [ ] **Step 4: Add the env and the test helper.**
  - In `test/setup.ts`, add `CASHFREE_APP_ID='cf-test-app'`, `CASHFREE_SECRET_KEY='cf-test-secret'` and `CASHFREE_ENV='sandbox'`. Leave the `RAZORPAY_*` lines until Task 2.
  - Write `test/helpers/gateway.ts` as described in Interfaces.

- [ ] **Step 5: Run the tests and check they pass.** Run `npx vitest run test/cashfreeGateway.test.ts`. Expected: PASS.

- [ ] **Step 6: Commit.** `git add src/services/gateways src/config/index.ts test/setup.ts test/helpers/gateway.ts test/cashfreeGateway.test.ts && git commit -m "Add the payment gateway interface and the Cashfree adapter"`

### Task 2: Gateway-neutral payments; Razorpay and the fee formula removed

**Files:**
- Modify: `src/models/payment.model.ts`, `src/repository/payment.repository.ts`, `src/services/payment.service.ts`, `src/controllers/payment.controller.ts`, `src/routes/payment.route.ts`, `src/middlewares/validators/payment.validator.ts`, `src/services/refund.service.ts`, `src/templates/refund-due.ejs`, `src/services/tournamentRegistration.service.ts` (the `getMyRegistrations` payment field), `src/config/index.ts`, `package.json`
- Create: `scripts/migrate-payments-gateway.ts`, `test/migratePaymentsGateway.test.ts`
- Rewrite: `test/paymentWebhook.test.ts` (Cashfree webhook), `test/paymentRefunds.test.ts`
- Delete: `test/paymentQuote.test.ts`. In `test/entryRules.test.ts`, delete the `vi.mock('razorpay')` block and the describe `'create-order applies the same rules before any money moves (#17)'`; Task 6 covers those rules through the form.
- Modify: `test/accountDeletion.test.ts:237` (the fixture fields), `test/setup.ts` (remove `RAZORPAY_*`)

**Interfaces:**
- Consumes: `getGateway`, `GatewayKey`, `GatewayCheckout` and `GatewayCustomer` from Task 1.
- Produces, in the Payment model:
  - `gateway: 'cashfree' | 'razorpay'` (required)
  - `gatewayOrderId: string` (required, unique)
  - `gatewayPaymentId?: string`
  - `playerId`, `tournamentId`, `categoryId`, `registrationId?`
  - `formId?: string`, `email?: string`, `accountCreated?: boolean`
  - `amount`, `currency`, `status`, `profile`, `isActive`
  - Removed: `razorpayOrderId`, `razorpayPaymentId`, `razorpaySignature`, `baseAmount`, `feeBreakdown`.
- Produces, in the repository:
  - `getByOrderId(gatewayOrderId: string)`
  - `markRefunded(gatewayOrderId: string)`
  - `markFailed(id: string): Promise<void>`, which only changes a `created` payment
  - The other methods are unchanged.
- Produces, in `paymentService`:
  ```ts
  type EntryProfile = ITournamentRegistration['profile'];
  type OpenOrderState = { state: 'paid' } | { state: 'reusable'; payment: IPayment; checkout: GatewayCheckout } | { state: 'none' };
  interface OpenOrderParams { gateway: GatewayKey; playerId: string; tournamentId: string; categoryId: string; amount: number; profile: EntryProfile; customer: GatewayCustomer; email: string; formId: string; accountCreated: boolean; returnUrl: string }
  checkOpenOrder(playerId: string, tournamentId: string, categoryId: string, amount: number, gateway: GatewayKey): Promise<OpenOrderState>
  openOrder(p: OpenOrderParams, reuse?: { payment: IPayment; checkout: GatewayCheckout }): Promise<{ orderId: string; gateway: GatewayKey; checkout: GatewayCheckout }>
  syncOrder(gatewayOrderId: string): Promise<'paid' | 'pending' | 'failed'>
  handleWebhook(gateway: string, rawBody: Buffer | undefined, headers: Record<string, string | undefined>): Promise<SuccessResponse<null>>
  fulfil(payment: IPayment, gatewayPaymentId: string): Promise<{ registration: ITournamentRegistration; created: boolean }>
  getPlayerPayments(playerId: string)              // unchanged behaviour
  getByTournament(tournamentId: string, userId: string)  // unchanged behaviour
  ```
- Produces, in routes:
  - `POST /payments/webhook/:gateway` (no auth)
  - `GET /payments/my-payments` and `GET /payments/tournaments/:tournamentId` stay
  - `create-order`, `verify`, `quote`, `status/:orderId` and `POST /payments/webhook` are removed
- Produces: `getMyRegistrations` returns `payment: { status, amount, gatewayOrderId, createdAt }`.
- Produces, in `scripts/migrate-payments-gateway.ts`: `export async function migratePaymentsToGateway(db: mongoose.mongo.Db): Promise<{ renamed: number; droppedLegacyIndex: boolean }>`, plus a CLI entry guarded by `require.main === module`. It connects with `config.MONGO_URI`, as `scripts/migrate-match-context.ts` does.

- [ ] **Step 1: Write the failing migration test** in `test/migratePaymentsGateway.test.ts`. Import only the script and mongoose, not the Payment model, so the new index isn't built:

```ts
it('renames Razorpay fields, labels the gateway and drops the fee fields', async () => {
  const col = mongoose.connection.db!.collection('payments');
  await col.createIndex({ razorpayOrderId: 1 }, { unique: true });
  await col.insertOne({ razorpayOrderId: 'order_1', razorpayPaymentId: 'pay_1', razorpaySignature: 's', amount: 628.32, baseAmount: 600, feeBreakdown: { razorpayFee: 12 }, status: 'paid' });
  const res = await migratePaymentsToGateway(mongoose.connection.db!);
  expect(res).toEqual({ renamed: 1, droppedLegacyIndex: true });
  const doc = await col.findOne({});
  expect(doc).toMatchObject({ gateway: 'razorpay', gatewayOrderId: 'order_1', gatewayPaymentId: 'pay_1', amount: 628.32 });
  expect(doc).not.toHaveProperty('razorpaySignature'); expect(doc).not.toHaveProperty('baseAmount'); expect(doc).not.toHaveProperty('feeBreakdown');
});
it('lets two new payments without a Razorpay id be stored afterwards (Review Focus 1)', async () => {
  // after migrating, two inserts with no razorpayOrderId both succeed
});
it('is safe to run twice', ...); // second run: { renamed: 0, droppedLegacyIndex: false }
```

- [ ] **Step 2: Rewrite `test/paymentWebhook.test.ts`** as `describe('Cashfree webhook')`.
  - Seed with `Payment.create({ gateway: 'cashfree', gatewayOrderId, playerId, tournamentId, categoryId, amount: 600, currency: 'INR', status: 'created', profile, email: 'asha@kria.test', formId: 'f1', accountCreated: false })`.
  - Send with `cashfreeWebhook(app, paidEvent(orderId, 600))`.
  - Keep the cases the old file had, retargeted:
    - a success turns into a pending entry from the saved profile, and the payment is `paid` with `gatewayPaymentId: 'cf_pay_1'` and its `registrationId`;
    - a bad signature gets 400 and no entry;
    - a timestamp 10 minutes old gets 400;
    - an amount of 100 makes no entry and the payment stays `created`;
    - other events and unknown orders get 200 and nothing happens;
    - a redelivered success makes one entry;
    - the webhook and `paymentService.syncOrder` together make one entry (call `TournamentRegistration.init()` first);
    - an unknown `:gateway` gets 400.

- [ ] **Step 3: Rewrite `test/paymentRefunds.test.ts`** with `vi.mock('../src/services/gateways', async (o) => ({ ...(await o()), getGateway: () => fakeGateway }))` in place of the Razorpay mock.
  - `describe('no second charge (H13)')`, using `checkOpenOrder` and `openOrder`:
    - a second `openOrder` with `reuse` keeps the same `gatewayOrderId` and saves the latest profile, with `fake.created === 1`;
    - an open order the fake marks paid gives `{ state: 'paid' }` and an entry;
    - it still finds a paid order after the deadline passed;
    - a failed fake order, an order unknown to the fake, and a `gateway: 'razorpay'` order each give `{ state: 'none' }`;
    - an open order of 600 checked at 700 gives `{ state: 'none' }`.
  - `describe('refund due (H13)')`: keep all eight cases. Make entries through `openOrder` + `payFake` + `cashfreeWebhook(paidEvent)`. Make refunds through `cashfreeWebhook(refundEvent)`. The refund email lists `gatewayPaymentId`.

- [ ] **Step 4: Run the tests and check they fail.** Run `npx vitest run test/migratePaymentsGateway.test.ts test/paymentWebhook.test.ts test/paymentRefunds.test.ts`. Expected: FAIL (no script, no route, old model).

- [ ] **Step 5: Implement.**
  - Change the model and the repository as described in Interfaces.
  - Rewrite `payment.service.ts` and delete `quoteFee`, `getQuote`, `createOrder`, `verifyPayment`, `getPaymentStatus` and the Razorpay client.
    - `checkOpenOrder` follows the old `createOrder` preamble: `getPendingByPlayerAndCategory` → `getGateway(open.gateway).getOrder`. A `razorpay` gateway or a thrown lookup reads as `none`.
    - `openOrder` creates a gateway order with `orderId = 'kria_' + new ObjectId()`, then `paymentRepository.create`. With `reuse`, it calls `paymentRepository.reopen(reuse.payment._id, p.profile)` and returns `reuse.checkout`. `notifyUrl` is `${config.API_URL}/payments/webhook/${p.gateway}`.
    - `syncOrder`:
      - a payment that's `paid`, `refund_due` or `refunded` gives `'paid'`;
      - otherwise it asks `getOrder`. Paid with `Math.round(paidAmount*100) === Math.round(payment.amount*100)` → `fulfil` → `'paid'`. Pending → `'pending'`. Failed → `markFailed` → `'failed'`;
      - an unknown order throws `NotFoundError('Order not found.')`.
    - `handleWebhook`: `getGateway(gateway).parseWebhook` → on `paid`, find the payment by `gatewayOrderId`; skip it with a warning log if there's none, it has no profile, or the amount doesn't match; otherwise `fulfil`. On `refunded`, `markRefunded`. It always returns `new SuccessResponse('Webhook handled.', null)`.
    - `fulfil` is the old `_fulfil` made public. It returns `created: true` only when its own `create` made the registration.
  - Controller: `paymentWebhook` passes `req.params.gateway`, `req.rawBody` and `req.headers`.
  - Update `refund.service.ts` and `refund-due.ejs` to show `gateway`, `gatewayPaymentId` and `gatewayOrderId`.
  - Update `getMyRegistrations` to return `gatewayOrderId`.
  - Remove `RAZORPAY_*` from config and `test/setup.ts`, and run `npm uninstall razorpay`.
  - Write the migration with one `updateMany({ razorpayOrderId: { $exists: true } }, { $rename: { razorpayOrderId: 'gatewayOrderId', razorpayPaymentId: 'gatewayPaymentId' }, $set: { gateway: 'razorpay' }, $unset: { razorpaySignature: '', baseAmount: '', feeBreakdown: '' } })`. Then drop the index `razorpayOrderId_1` if `indexExists`.
  - Update the fixture in `test/accountDeletion.test.ts`, delete `test/paymentQuote.test.ts`, and trim `test/entryRules.test.ts` as listed in Files.

- [ ] **Step 6: Run the tests and check they pass.** Run `npx vitest run test/migratePaymentsGateway.test.ts test/paymentWebhook.test.ts test/paymentRefunds.test.ts test/entryRules.test.ts test/accountDeletion.test.ts`, then the full `npx vitest run`, then `npx tsc --noEmit`. Expected: all PASS, and `grep -ri razorpay src` finds only the `'razorpay'` enum value and its comment.

- [ ] **Step 7: Commit.** `git commit -am "Make payments gateway-neutral and remove Razorpay and the fee formula"`, after `git add`-ing the new script and tests and `git rm`-ing `test/paymentQuote.test.ts`.

### Task 3: Entry rules that can take the form's facts

**Files:**
- Modify: `src/services/tournamentRegistration.service.ts:37` (`assertCanEnter`)
- Test: `test/entryRules.test.ts` (a new describe)

**Interfaces:**
- Produces:
  ```ts
  export type EntrantFacts = { dateOfBirth: Date; gender: 'male' | 'female'; guardianConsent: boolean };
  export async function assertCanEnter(playerId: string, tournamentId: string, categoryId: string, facts?: EntrantFacts)
  ```
  - When `facts` is given, the date of birth, gender and guardian consent come from it, and the account isn't read for them.
  - `playerId` may be an id no account has yet: the "already entered" and one-category checks then find nothing.
  - Without `facts`, behaviour is unchanged.

- [ ] **Step 1: Write the failing tests** under `describe('entry rules with the form's facts')`, using `const fresh = new mongoose.Types.ObjectId().toString()`:

```ts
it('applies the age group to the facts for a player with no account', ...);      // ageGroup {min:18}, facts dob 16y → rejects /18 and over/
it('applies the gender rule to the facts', ...);                                    // gender 'female' category, facts male → rejects /for women/
it('refuses under 13 and 13–17 without consent; allows 13–17 with consent', ...);
it('uses the facts over the account when both exist', ...);                         // account female, facts male, women's category → rejects
it('still refuses an already-entered player and a full category', ...);
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run test/entryRules.test.ts`. Expected: the new cases FAIL.

- [ ] **Step 3: Implement the `facts` parameter.** Read the player only when `facts` is absent. Take the date of birth, gender and consent from `facts ?? account` (consent is `!!player.guardianConsentAt` for an account). Keep the existing error messages.

- [ ] **Step 4: Run the tests and check they pass.** Run `npx vitest run test/entryRules.test.ts`. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -am "Let entry rules check the form's facts for players without an account"`

### Task 4: Registration forms for organizers, and the form link on categories

**Files:**
- Create: `src/models/registrationForm.model.ts`, `src/repository/registrationForm.repository.ts`, `src/services/registrationForm.service.ts`, `src/controllers/registrationForm.controller.ts`, `src/routes/registrationForm.route.ts`, `src/middlewares/validators/registrationForm.validator.ts`
- Modify: `src/routes/v1.route.ts` (`v1Router.use('/forms', registrationFormRouter)`), `src/services/category.service.ts` (`getByTournament`)
- Test: `test/registrationFormOrganizer.test.ts`. For the organizer token and seeding, copy the pattern from `test/auctionStaleConsole.test.ts:190-200`.

**Interfaces:**
- Consumes: `GATEWAY_KEYS` and `isGatewayKey` from Task 1.
- Produces, in the model `RegistrationForm`:
  - `tournamentId: string`, `categoryId: string` (unique), `gateway: GatewayKey`
  - `status: 'open' | 'closed'`, default `'open'`
  - `createdBy: string`, plus timestamps
- Produces, in the repository: `getById(id)`, `getByCategory(categoryId)`, `upsertForCategory({ tournamentId, categoryId, gateway, createdBy })`, `setStatus(id, status)`, `getOpenByCategoryIds(ids: string[])`.
- Produces: `type FormView = { _id: string; tournamentId: string; categoryId: string; gateway: GatewayKey; status: 'open' | 'closed'; url: string }`, where `url = ${config.WEB_URL}/enter/${_id}`. `formView(form): FormView` is exported from the service.
- Produces, in `registrationFormService`:
  - `getForCategory(categoryId, userId): Promise<FormView | null>`
  - `save(categoryId, gateway, userId): Promise<FormView>`
  - `setStatus(formId, status, userId): Promise<FormView>`
- Produces, in routes (each needs `isOrganizerLoggedIn`; access is `isOrganizerOrStaff` on the category's tournament, plus `assertEditable` for writes):
  - `GET /forms/categories/:categoryId` → `{ data: FormView | null }`
  - `PUT /forms/categories/:categoryId` with body `{ gateway }` → `{ data: FormView }`
  - `POST /forms/:formId/status` with body `{ status: 'open' | 'closed' }` → `{ data: FormView }`
- Produces: every category from `GET /tournaments/:tournamentId/categories` carries `registrationFormUrl?: string` when it has an `open` form.

- [ ] **Step 1: Write the failing tests:**

```ts
it('publishes an open Cashfree form for a paid category, with its link', async () => {
  const res = await put(`/forms/categories/${categoryId}`, { gateway: 'cashfree' });
  expect(res.status).toBe(200);
  expect(res.body.data).toMatchObject({ categoryId, gateway: 'cashfree', status: 'open', url: `https://kria.club/enter/${res.body.data._id}` });
});
it('keeps one form per category: saving again changes only the gateway', ...);      // same _id
it('refuses a free category and a paid one with fee 0', ...);                     // 400 'Only a paid category can have a registration form.'
it('refuses an unknown gateway', ...);                                             // 400
it('refuses an organizer who does not run the tournament', ...);                   // 403
it('returns null before a form exists', ...);
it('closes and reopens the form', ...);
it('puts registrationFormUrl on categories with an open form only', ...);          // closed form → absent
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run test/registrationFormOrganizer.test.ts`. Expected: FAIL (404).

- [ ] **Step 3: Implement the model, repository, service, validators, controller and routes, and mount the router.**
  - `save` loads the category with `categoryRepository.getById` and requires `isPaidRegistration && registrationFee > 0`.
  - Access failures throw `ForbiddenError`.
  - `getByTournament` gets the forms with one `getOpenByCategoryIds` call over the merged categories.

- [ ] **Step 4: Run the tests and check they pass.** Run `npx vitest run test/registrationFormOrganizer.test.ts`, then the full suite. Expected: PASS.

- [ ] **Step 5: Commit.** `git add` the new files, then `git commit -am "Let organizers publish a registration form for a paid category"`

### Task 5: The public form, email codes and the form token

**Files:**
- Create: `src/models/emailCode.model.ts`, `src/repository/emailCode.repository.ts`, `src/services/formEntry.service.ts`, `src/utils/phone.ts`
- Modify: `src/utils/otp.util.ts`, `src/routes/registrationForm.route.ts`, `src/controllers/registrationForm.controller.ts`, `src/middlewares/validators/registrationForm.validator.ts`
- Test: `test/formEntryCode.test.ts`, `test/phone.test.ts`

**Interfaces:**
- Produces, in the model `EmailCode`:
  - `email` (unique, lowercased), `code`
  - `expiresAt`, with a TTL index (`expires: 0`)
  - `attempts` (default 0)
- Produces, in the repository:
  - `put(email, code, expiresAt)` (an upsert that resets `attempts`)
  - `spendAttempt(email)` (atomic `$inc` while `attempts < OTP_MAX_ATTEMPTS`; returns the doc or `null`)
  - `clear(email)`
- Produces, in `otp.util`:
  - `signFormToken(email: string, formId: string): string`
  - `assertFormToken(token: string | undefined, formId: string): string`, which returns the email or throws `BadRequestError('Your form timed out. Enter your email again.')`
- Produces, in `phone.ts`: `normaliseIndianMobile(raw: string): string | null`.
- Produces, in `formEntryService`:
  ```ts
  type ClosedReason = 'Entries have closed' | 'This category is full' | "This form isn't taking entries";
  interface PublicForm { formId: string; gateway: GatewayKey; open: boolean; closedReason: ClosedReason | null;
    tournament: { _id: string; name: string; sport: string; startDate: Date; endDate: Date; registrationDeadline: Date; venue: unknown; bannerImage?: string };
    category: { _id: string; name: string; sport?: string; gender: string; ageGroup: unknown; matchType?: string; bracketType: string; registrationFee: number; maxRegistrations?: number; spotsLeft: number | null } }
  interface VerifyResult { formToken: string; alreadyEntered: boolean;
    account: null | { firstName: string; lastName?: string; phone?: string; dateOfBirth?: string; gender?: 'male' | 'female' } }
  getPublicForm(formId: string): Promise<PublicForm>
  sendCode(formId: string, email: string): Promise<void>
  verifyCode(formId: string, email: string, code: string): Promise<VerifyResult>
  assertTakingEntries(formId: string): Promise<{ form, tournament, category }>   // throws BadRequestError(closedReason)
  ```
- Produces, in routes (public):
  - `GET /forms/:formId`, with `limitByIp('form-read', 300, 15 * 60)`
  - `POST /forms/:formId/code` with `{ email }`, and `POST /forms/:formId/verify` with `{ email, code }`, both with `limitByIp('auth', 100, 15 * 60)`
- **Closed reasons, in order:**
  - the form is closed, or the category isn't paid or has fee 0 → `This form isn't taking entries`;
  - the tournament isn't `registration_open`, its deadline has passed, or the category isn't `registration` → `Entries have closed`;
  - the category is full (`countLiveByCategory >= maxRegistrations`) → `This category is full`.
- **What `account` is:** non-null only for a `verified` account. A `pending` or `otp_verified` account gives `null`. A suspended or inactive account makes `verifyCode` throw `This account can't enter. Contact support.` `alreadyEntered` uses `tournamentRegistrationRepository.exists` for a verified account.

- [ ] **Step 1: Write the failing tests.** In `test/phone.test.ts`:

```ts
it.each([['9876543210','9876543210'],['+91 98765 43210','9876543210'],['098765-43210','9876543210'],['919876543210','9876543210']])('normalises %s', (a, b) => expect(normaliseIndianMobile(a)).toBe(b));
it.each(['12345','5876543210','98765432101'])('refuses %s', (a) => expect(normaliseIndianMobile(a)).toBeNull());
```

In `test/formEntryCode.test.ts`, spying on `mailService.sendEmail`:

```ts
it('shows an open form with the tournament, the category and the spots left', ...);
it.each([...the five closing conditions...])('names why a form is closed: %s', ...);   // exact ClosedReason strings
it('sends a code to the trimmed, lowercased email with the OTP template', async () => {
  await request(app).post(`/forms/${formId}/code`).send({ email: ' Asha@Kria.Test ' });
  expect(sent).toHaveBeenCalledWith('asha@kria.test', 'otp.ejs', expect.objectContaining({ otp: expect.stringMatching(/^\d{6}$/) }), expect.any(String));
});
it('refuses a sixth code to the same email within the hour', ...);                    // 429
it('refuses a code for a closed form', ...);                                           // 400 with the reason
it('burns a code after five wrong guesses', ...);
it('refuses an expired code', ...);
it('returns a form token and no account for a new email', ...);
it('fills in a verified account, found with the email typed differently (Review Focus 2)', ...);
it('treats an unfinished sign-up as new', ...);                                        // pending → account null
it('refuses a suspended account', ...);                                                // 400 "This account can't enter. Contact support."
it('says when the player is already entered', ...);                                    // alreadyEntered true
it('a form token is not a sign-in', async () => {
  const res = await request(app).get('/player/auth/profile').set('Authorization', `Bearer ${formToken}`);
  expect(res.status).toBe(401);
});
it('a form token for another form is refused', ...);   // assertFormToken(token, otherId) throws the timed-out message
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run test/phone.test.ts test/formEntryCode.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `sendCode` calls `assertTakingEntries`, then `assertCanSendOtp(email)`, then `emailCodeRepository.put(email, generateOtp(), now + 10 min)`, then `mailService.sendEmail(email, 'otp.ejs', { otp }, 'Kria Sports - Email Verification OTP')`.
  - `verifyCode` calls `assertTakingEntries`, then `spendAttempt`, then `assertOtp`, then `clear`, then the account lookup with `playerRepository.getByEmail`.
  - Validators: `email` must be `isEmail` and is normalised with `trim().toLowerCase()` (not express-validator's `normalizeEmail`, which strips dots); `code` must be 6 digits.

- [ ] **Step 4: Run the tests and check they pass.** Same command, then the full suite. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "Add the public registration form with email codes"`, after adding the files.

### Task 6: Paying through the form

**Files:**
- Modify: `src/services/formEntry.service.ts`, `src/repository/player.repository.ts` (`create` accepts `_id` and `gender`), the routes, controller and validator for forms
- Test: `test/formEntryOrder.test.ts`, which mocks `getGateway` to `fakeGateway` as in Task 2

**Interfaces:**
- Consumes: `assertCanEnter` and `EntrantFacts` (Task 3); `paymentService.checkOpenOrder`, `openOrder` and `syncOrder` (Task 2); `assertTakingEntries` and `assertFormToken` (Task 5); `normaliseIndianMobile` (Task 5).
- Produces:
  ```ts
  interface StartOrderInput { formToken: string; firstName: string; lastName: string; phone: string; skillLevel: 'beginner' | 'intermediate' | 'advanced' | 'professional'; dateOfBirth?: string; gender?: 'male' | 'female'; guardianConsent?: boolean }
  type StartOrderResult = { alreadyEntered: true } | { alreadyEntered: false; orderId: string; gateway: GatewayKey; checkout: GatewayCheckout };
  interface OrderStatusView { status: 'paid' | 'pending' | 'failed'; formId: string; tournamentName: string; categoryName: string; amount: number }
  startOrder(formId: string, input: StartOrderInput): Promise<StartOrderResult>
  orderStatus(gatewayOrderId: string): Promise<OrderStatusView>
  ```
- Produces, in routes:
  - `POST /forms/:formId/orders`, with `limitByIp('auth', 100, 15 * 60)`. The validator requires names, a `phone` that passes `normaliseIndianMobile` (else `Enter a 10-digit mobile number.`) and `skillLevel`, and treats `dateOfBirth` as optional ISO-8601, `gender` as optional `male`/`female` and `guardianConsent` as optional boolean.
  - `GET /forms/orders/:orderId`, with `limitByIp('form-read', 300, 15 * 60)`.
- **`startOrder` order of operations (the decision this task carries):**
  1. `email = assertFormToken(input.formToken, formId)`; `player = getByEmail(email)`. A suspended or inactive player is refused with the suspended message.
  2. `isNew = !player || player.status is pending or otp_verified`. `playerId = player?._id ?? new ObjectId()`.
  3. Facts:
     - New: `{ dateOfBirth: input.dateOfBirth, gender: input.gender, guardianConsent: !!input.guardianConsent }`. A missing value is refused with `Date of birth is required.` or `Gender is required.`
     - Verified: the account's value wins and the input fills only what's missing. Consent is `!!player.guardianConsentAt || !!input.guardianConsent`.
  4. Load the form and category, then `checkOpenOrder(playerId, …, category.registrationFee, form.gateway)`. `paid` → return `{ alreadyEntered: true }`.
  5. `assertTakingEntries(formId)`, then `assertCanEnter(playerId, tournamentId, categoryId, facts)`. A paid payment for the player and category is refused with `You have already paid for this category.`
  6. Save the account, only now:
     - New: `create({ _id, firstName, lastName, email, phone, dateOfBirth, gender, status: 'verified', authProvider: 'email', guardianConsentAt? })`. On a duplicate-key error, read the player by email again and continue as verified.
     - Pending: update the names, phone, date of birth and gender, and set status `verified`.
     - Verified: save only the missing `dateOfBirth`, `gender`, `guardianConsentAt`, `lastName` and `phone`.
  7. Build the profile `{ firstName, lastName, phone (normalised), age: ageAt(facts.dateOfBirth, now), gender: facts.gender, skillLevel, photo: player?.profileImage }`. Then `openOrder({ gateway: form.gateway, playerId, …, amount: category.registrationFee, profile, customer: { id: playerId, name, email, phone }, email, formId, accountCreated: isNew, returnUrl: ${WEB_URL}/enter/${formId}/done?order_id={order_id} }, reusable)`.
- **`orderStatus`:** `syncOrder`, then the names from the payment's tournament and category. An unknown order gives 404.

- [ ] **Step 1: Write the failing tests.** Each starts from a token gained through `/code` + `/verify`, as in Task 5.

```ts
it('makes a verified, password-less account for a new email and opens an order for the plain fee', async () => {
  const res = await order({ firstName: 'Asha', lastName: 'Rao', phone: '+91 98765 43210', skillLevel: 'advanced', dateOfBirth: '2000-01-01', gender: 'female' });
  expect(res.body.data).toMatchObject({ alreadyEntered: false, gateway: 'cashfree', checkout: { gateway: 'cashfree' } });
  const p = await Player.findOne({ email: 'asha@kria.test' }).select('+password').lean();
  expect(p).toMatchObject({ status: 'verified', authProvider: 'email', phone: '9876543210', gender: 'female' }); expect(p?.password).toBeUndefined();
  const pay = await Payment.findOne({ gatewayOrderId: res.body.data.orderId }).lean();
  expect(pay).toMatchObject({ amount: 600, currency: 'INR', email: 'asha@kria.test', formId, accountCreated: true, profile: { firstName: 'Asha', phone: '9876543210', skillLevel: 'advanced' } });
  expect(fake.customers[0].phone).toBe('9876543210');                       // Review Focus 3
});
it('refuses a short phone number', ...);                                     // 400 'Enter a 10-digit mobile number.'
it('makes no account when the category refuses the new player', ...);       // women's category, gender male → 400, Player count 0
it('refuses under 13, and 13–17 without the guardian tick; saves consent when ticked', ...);
it('asks a new player for date of birth and gender', ...);                   // exact messages
it('puts the entry on a verified account and keeps its own date of birth and gender', ...);
it('fills a verified account's missing gender from the form, without touching its name or phone', ...);
it('finishes an unfinished sign-up with the form's details', ...);           // pending → verified, names replaced
it('refuses a suspended account', ...);
it('reuses the open order on a second Pay, with the latest details', ...);   // fake.created === 1
it('turns an open order already paid into the entry, without a new order', ...);   // { alreadyEntered: true }
it('honours money paid on an order opened before the fee changed, and opens a new order at the new fee (Review Focus 5)', ...);
it('refuses a player who already paid', ...);                                // 'You have already paid for this category.'
it('refuses an expired form token', ...);                                    // vi.setSystemTime +31 min → timed-out message
it('refuses at Pay when the form closed meanwhile', ...);                    // 400 'This form isn't taking entries'
it('makes one account when the same new email pays twice at once', ...);     // Promise.all of two orders → 1 Player
it('reports an order pending, then paid once the gateway has the money, making the entry without a webhook', ...);
it('reports a failed order as failed', ...);
it('answers 404 for an unknown order', ...);
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run test/formEntryOrder.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement `startOrder`, `orderStatus`, the validator, the controller and the routes**, following the order of operations above.

- [ ] **Step 4: Run the tests and check they pass.** Run `npx vitest run test/formEntryOrder.test.ts`, then the full suite and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -am "Take paid entries through the registration form"`, after adding the test.

### Task 7: The "you're in" email

**Files:**
- Create: `src/templates/entry-confirmed.ejs`
- Modify: `src/services/payment.service.ts` (`fulfil`)
- Test: `test/entryConfirmedEmail.test.ts`

**Interfaces:**
- Consumes: `fulfil`'s `created` flag (Task 2).
- Produces: when `fulfil` made the registration, it calls `mailService.sendEmail(payment.email, 'entry-confirmed.ejs', { firstName, tournamentName, categoryName, amount, orderId, newAccount: !!payment.accountCreated }, \`Kria - You're in: ${categoryName}\`)`.
  - The call isn't awaited, and its failure is only logged, as in `refund.service.ts`.
  - The template prints the new-account sentence from Global Constraints only when `newAccount` is set.
  - A payment with no `email` sends nothing.

- [ ] **Step 1: Write the failing tests:**

```ts
it('emails the player once their entry is made, with the tournament, category, amount and order id', ...);
it('adds the new-account sign-in line only for an account the form created', ...);   // render the template with ejs and check the exact sentence
it('sends one email when the webhook is redelivered and the return page checks too (Review Focus 4)', async () => {
  await cashfreeWebhook(app, paidEvent(orderId, 600)); await cashfreeWebhook(app, paidEvent(orderId, 600)); await paymentService.syncOrder(orderId);
  expect(sent.mock.calls.filter(c => c[1] === 'entry-confirmed.ejs')).toHaveLength(1);
});
it('still makes the entry and answers 200 when the email fails', ...);
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run test/entryConfirmedEmail.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implement the template, in the style of `otp.ejs`, and the send in `fulfil`.**

- [ ] **Step 4: Run the tests and check they pass.** Same command, then the full suite. Expected: PASS.

- [ ] **Step 5: Commit.** `git add src/templates/entry-confirmed.ejs test/entryConfirmedEmail.test.ts && git commit -am "Email players when their paid entry is made"`

## Web client (`D:/kria/client`; first run `git checkout -b registration-forms`)

### Task 8: Razorpay and the fee maths out of the web

**Files:**
- Delete: `src/pages/PlayerTournamentDetailPage.tsx` and `src/pages/PlayerTournamentDetailPage.test.tsx`. Nothing routes to them, because `/player/*` redirects home. `src/pages/player-tournament/` stays.
- Modify:
  - `src/api/payment.ts`: keep only `getMyPayments` and `getTournamentPayments`;
  - `src/pages/organizer/components/PaymentsSection.tsx` and its test;
  - `src/pages/PlayerProfilePage.tsx`: move its Razorpay field reads to `gatewayOrderId` and `gatewayPaymentId`;
  - `netlify.toml`: in the CSP, swap `https://*.razorpay.com` in `script-src`, `connect-src` and `frame-src` for the Cashfree SDK and checkout hosts, from the Cashfree JS SDK docs (expected: `https://sdk.cashfree.com`, `https://*.cashfree.com`). Update its comment too;
  - `index.html:78`: remove the Razorpay comment;
  - `src/pages/PrivacyPage.tsx`, `src/pages/TermsPage.tsx` and their tests: Razorpay becomes Cashfree. "Payments" and "Entries and fees" describe the form: entries for paid categories are made on the organizer's form on kria.club; the player pays the entry fee, with nothing added, through Cashfree to Kria; refunds as today.

**Interfaces:**
- Produces: the client `Payment` type in PaymentsSection is `{ _id; playerId; categoryId; registrationId?; gateway: string; gatewayOrderId: string; gatewayPaymentId?: string; amount: number; status: PayStatus; createdAt: string }`.
- Produces: a `GATEWAY_LABEL: Record<string, string>` in `src/lib/gateways.ts`, `{ cashfree: 'Cashfree', razorpay: 'Razorpay' }`, plus `GATEWAYS = [{ key: 'cashfree', label: 'Cashfree' }] as const` for the dropdown (Task 9).

- [ ] **Step 1: Update the failing tests.**
  - PaymentsSection fixtures use `gateway: 'cashfree'`, `gatewayOrderId: 'order_x'` and amounts of 500 and 800.
  - The summary shows `Received ₹1,300` and `Not completed 2`, and no "Fees and GST" or "Players paid".
  - An opened row has no fee lines, and shows `Cashfree` and the Copy order ID button.
  - A refund-due row reads `Kria refunds this through Cashfree, and it shows Refunded once done.`
  - The Privacy and Terms tests expect `Cashfree` and not `Razorpay`.

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run src/pages/organizer/components/PaymentsSection.test.tsx src/pages/PrivacyPage.test.tsx src/pages/TermsPage.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement the edits listed in Files.** The PaymentsSection summary becomes three metrics:
  - `Received`: the sum of the paid amounts, with the sub-line `From N paid entries`;
  - `Refund due`: a count;
  - `Not completed`: the existing sub-line.

- [ ] **Step 4: Run the tests and check they pass.** Same command, then the full `npx vitest run` and `npx tsc --noEmit`. Expected: PASS, and `grep -ri razorpay src index.html netlify.toml` finds only `GATEWAY_LABEL`.

- [ ] **Step 5: Commit.** `git commit -am "Remove Razorpay and the fee breakdown from the web"`, after `git rm`-ing the deleted page and adding `src/lib/gateways.ts`.

### Task 9: The registration form drawer in the dashboard

**Files:**
- Create: `src/api/registrationForm.ts`, `src/pages/organizer/components/RegistrationFormDrawer.tsx` and `RegistrationFormDrawer.test.tsx`
- Modify: `src/pages/organizer/components/CategoriesSection.tsx` (the `MoreMenu` items, around line 222) and `CategoriesSection.test.tsx`

**Interfaces:**
- Consumes: the server routes from Task 4, and `GATEWAYS` from Task 8.
- Produces:
  ```ts
  export type RegistrationFormView = { _id: string; tournamentId: string; categoryId: string; gateway: 'cashfree'; status: 'open' | 'closed'; url: string };
  getCategoryForm(categoryId: string): Promise<RegistrationFormView | null>
  saveCategoryForm(categoryId: string, gateway: string): Promise<RegistrationFormView>
  setFormStatus(formId: string, status: 'open' | 'closed'): Promise<RegistrationFormView>
  ```
  These unwrap the response with `response.data?.data ?? null`.
- Produces: `RegistrationFormDrawer({ category, onClose }: { category: { _id: string; name: string; registrationFee: number }; onClose: () => void })`, using the existing `Drawer` from `../ui`.
  - States: loading; no form (a Gateway select and a "Publish form" button); open form (the link, a copy button using the existing `CopyButton` pattern from PaymentsSection, a Gateway select that saves on change, and "Close form"); closed form ("Reopen form").
  - Errors show with `serverMessage`.
- Produces: in `CategoriesSection`, a paid category with fee above 0 gets a MoreMenu item `Registration form` (icon `Link` from lucide) when not `readOnly`. It opens the drawer.

- [ ] **Step 1: Write the failing tests**, with msw on `https://api.kria.club/forms/...`:

```ts
it('publishes a Cashfree form and shows its link to copy', ...);   // PUT body { gateway: 'cashfree' }; link text https://kria.club/enter/f1
it('closes and reopens a published form', ...);
it('shows the server message when publishing fails', ...);
// CategoriesSection.test.tsx:
it('offers Registration form only on paid categories', ...);       // free category's menu has no item
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run src/pages/organizer/components/RegistrationFormDrawer.test.tsx src/pages/organizer/components/CategoriesSection.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement the API module, the drawer and the menu item.**

- [ ] **Step 4: Run the tests and check they pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "Let organizers publish a registration form from a paid category"`, after adding the files.

### Task 10: The public form page

**Files:**
- Create: `src/api/formEntry.ts`, `src/pages/enter/enterView.ts` and `enterView.test.ts`, `src/pages/enter/checkout.ts`, `src/pages/enter/EnterPage.tsx` and `EnterPage.test.tsx`
- Modify: `src/App.tsx` (a lazy route `/enter/:formId`), `package.json` (`npm install @cashfreepayments/cashfree-js`)

**Interfaces:**
- Consumes: the server routes from Tasks 5 and 6.
- Produces, in `formEntry.ts`:
  - `getPublicForm(formId)`
  - `sendFormCode(formId, email)`
  - `verifyFormCode(formId, email, code): Promise<VerifyResult>`
  - `startFormOrder(formId, input): Promise<StartOrderResult>`
  - `getFormOrder(orderId): Promise<OrderStatusView>`
  - The types mirror the server's types from Tasks 5 and 6.
- Produces, in `enterView.ts`:
  - `normaliseIndianMobile(raw: string): string | null`, with the same rule as the server;
  - `ageOn(dob: string, today: Date): number`;
  - `guardianNeeded(dob: string, today: Date): boolean` (13 ≤ age < 18);
  - `tooYoung(dob: string, today: Date): boolean` (age < 13, shown as `Kria is for players 13 and over.`).
- Produces, in `checkout.ts`: `openCheckout(checkout: GatewayCheckout): Promise<void>`. For `gateway: 'cashfree'` it runs `const cf = await load({ mode: checkout.mode }); await cf.checkout({ paymentSessionId: checkout.paymentSessionId, redirectTarget: '_modal' })`. When the promise settles, success or error, the page navigates to `/enter/${formId}/done?order_id=${orderId}`. Methods that leave the page come back through Cashfree's `return_url`, which is the same URL.
- **Page steps:**
  1. Load: tournament name, category, fee (`inr`), dates, venue and spots left. A closed form shows `closedReason` and nothing else.
  2. Email → "Send code".
  3. Code (6 digits) → "Continue", with "Send a new code".
  4. Details: first name, last name, phone, skill level (the four choices).
     - A new player also gives date of birth and gender, and gets the guardian checkbox when `guardianNeeded`.
     - An existing account is filled in. Its date of birth and gender show read-only with "Change these in the Kria app", or are asked for if missing.
     - `alreadyEntered` → `You're already in` and stop.
  5. "Pay ₹600" → `startFormOrder`. `{ alreadyEntered: true }` → show `You're already in` in place, with no navigation. Otherwise `openCheckout`.
  - Server errors show inline with `serverMessage`. A timed-out token returns the player to the email step with the server's message.

- [ ] **Step 1: Write the failing tests.** `enterView.test.ts` covers the phone cases from Task 5 and the age edges (exactly 13, exactly 18). `EnterPage.test.tsx` uses msw and `vi.mock('@cashfreepayments/cashfree-js')`:

```ts
it('shows why a closed form takes no entries, and no email field', ...);
it('walks a new player from email to code to details, then opens Cashfree with the session', async () => {
  // ...fill, submit
  expect(checkoutSpy).toHaveBeenCalledWith({ paymentSessionId: 'session_1', redirectTarget: '_modal' });
  expect(orderBody).toMatchObject({ phone: '9876543210', dateOfBirth: '2000-01-01', gender: 'female', skillLevel: 'advanced' });
});
it('asks for the guardian tick for a 15-year-old and blocks under 13', ...);
it('fills in an existing account and shows its date of birth and gender read-only', ...);
it('stops at "You're already in"', ...);
it('sends a timed-out player back to the email step with the message', ...);
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run src/pages/enter`. Expected: FAIL.

- [ ] **Step 3: Implement the API module, `enterView`, `checkout`, the page and the route.** The layout follows the site design (`client/docs/superpowers/specs/2026-12-08-website-revamp-design.md`) and works at a 360px width.

- [ ] **Step 4: Run the tests and check they pass.** Same command, then the full suite and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "Add the public registration form page with Cashfree checkout"`, after adding the files and `package*.json`.

### Task 11: The return page

**Files:**
- Create: `src/pages/enter/EnterDonePage.tsx` and `EnterDonePage.test.tsx`
- Modify: `src/App.tsx` (a lazy route `/enter/:formId/done`)

**Interfaces:**
- Consumes: `getFormOrder` (Task 10).
- Produces: a page that reads `order_id` from the query string only, so it works after a reload or on another device.
  - It polls `getFormOrder` every 3 s while the status is `pending`, up to 20 times. It then shows `Still waiting for your bank. We'll email you once your entry is in.`
  - `paid`: `You're in`, with the tournament, category and amount, and a line pointing to the Kria app to follow the draw.
  - `failed`: `Payment didn't go through`, with a "Try again" link to `/enter/:formId`.
  - A missing or unknown `order_id`: `We couldn't find this payment.` with a link back to the form.

- [ ] **Step 1: Write the failing tests**, with fake timers and msw:

```ts
it('shows You're in when the order is paid', ...);
it('keeps checking while pending, then shows You're in', ...);
it('shows Payment didn't go through with Try again', ...);
it('gives up after 20 checks with the still-waiting message', ...);
it('works from the URL alone, after a reload', ...);   // render with only the route params; no prior state
it('handles a missing order id', ...);
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx vitest run src/pages/enter/EnterDonePage.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement the page and the route.**

- [ ] **Step 4: Run the tests and check they pass.** Same command, then the full suite. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "Add the registration form's return page"`, after adding the files.

## App (`D:/kria/mobile`, branch `registration-forms`)

### Task 12: Register on the web, and gateway-neutral payment history

**Files:**
- Modify:
  - `src/api/tournaments.ts`: `TournamentCategory.registrationFormUrl?: string`, and `MyEntry.payment.gatewayOrderId?` in place of `razorpayOrderId`;
  - `src/app/category/[categoryId].tsx`: the footer, around line 147;
  - `src/lib/entryView.ts`: the first step of `howItWorks` for a paid category;
  - `src/api/payment.ts`: `Invoice` gets `gateway?`, `gatewayOrderId?` and `gatewayPaymentId?`, and loses `razorpay*`, `baseAmount` and `feeBreakdown`;
  - `src/lib/paymentsView.ts`: delete `FEE_LABELS`; `feeLines(inv)` returns `[{ label: 'Entry fee', value: rupees(inv.amount), total: true }]`;
  - `src/app/profile/invoices.tsx`: the id rows and the mailto subject use `gatewayOrderId` and `gatewayPaymentId`.
- Test: `__tests__/CategoryScreen.test.tsx`, `__tests__/paymentsView.test.ts`, `__tests__/PaymentsScreen.test.tsx`
- Docs (outside git): update `D:/kria/LAUNCH-AUDIT.md` §10.
  - "When the web dashboard takes paid entries" now names Cashfree: LIVE keys, a webhook pointing to `https://api.kria.club/payments/webhook/cashfree`, `CASHFREE_*`, `WEB_URL` and `API_URL` on the VPS, and running the migration before deploy.
  - The "Payment wording" decision is resolved.
  - The Razorpay `name` and old fee notes are gone.
  - Add: re-check Play's payments policy before the app build with the Register on the web button ships.

**Interfaces:**
- Consumes: `registrationFormUrl` on categories (Task 4); the gateway fields on payments (Task 2).
- Produces:
  - A paid category with `registrationFormUrl`, when the blocker isn't `CLOSED`, shows `<Button label="Register on the web" onPress={() => Linking.openURL(c.registrationFormUrl)} />`. Without a URL, the `ORGANISER` text stays.
  - `howItWorks` step 1 for a paid category with a URL is `{ title: 'Register on the web', body: "Fill in the organiser's form and pay the entry fee in your browser." }`. Without a URL, it's unchanged.

- [ ] **Step 1: Update the failing tests:**

```ts
// CategoryScreen.test.tsx
it('a paid category with a form opens it in the browser', async () => {
  // category({ registrationFormUrl: 'https://kria.club/enter/f1' })
  fireEvent.press(screen.getByText('Register on the web'));
  expect(Linking.openURL).toHaveBeenCalledWith('https://kria.club/enter/f1');
});
it('a paid category without a form keeps the organiser line', ...);   // existing ORGANISER text, no button
it('a closed paid category shows no web button', ...);
// paymentsView.test.ts: 'builds fee lines' → expects [{ label: 'Entry fee', value: '₹600', total: true }]
// PaymentsScreen.test.tsx: fixtures use gatewayOrderId/gatewayPaymentId; the sheet shows them; mailto subject uses gatewayOrderId
```

- [ ] **Step 2: Run the tests and check they fail.** Run `npx jest __tests__/CategoryScreen.test.tsx __tests__/paymentsView.test.ts __tests__/PaymentsScreen.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement the edits listed in Files.**

- [ ] **Step 4: Run the tests and check they pass.** Same command, then the full `npx jest` (including `noInAppPayment.test.ts`, unchanged) and `npx tsc --noEmit`. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -am "Open paid categories' registration form in the browser; drop fee rows from payments"`. Then update LAUNCH-AUDIT.md §10, which is outside git.

## Manual check with the sandbox keys (after Task 12)

Not a code task. Do it before merging any branch, and report what happened.

1. Put the sandbox `CASHFREE_*` values in the server `.env`. Expose the local server through a tunnel, and set `API_URL` to the tunnel's address.
2. In the dashboard, publish a form on a paid category, then open its link in a private window.
3. As a new email, pay with Cashfree's sandbox UPI and card test details. Check:
   - the entry shows in Registrations;
   - Payments shows Paid;
   - the email arrived;
   - the new account can sign in to the app with an emailed code.
4. Pay again with the same email: the page says You're already in.
5. Reject the entry, refund it in the Cashfree sandbox dashboard, and check the payment turns Refunded.
