# Accounts, Ordering & Admin — how it all works

This covers everything a customer or staff member signs into, every order step, and every email and text the
site sends. It was written from the code as of **Dec 21 2026**. Paths are relative to the repo root.

Related docs: `docs/ARCHITECTURE.md` (the one-page system map), `docs/RUNBOOK.md` (when things break),
`docs/COUNTER-OFFLINE-SOP.md` (paper tickets), `docs/VENDORS.md` (who owns which account).

> **In flux right now:** the Facebook button on the customer sign-in popup, and the admin login / God Mode
> screen, are being changed in other work. Re-check sections 1.3 and 4.2 after those land.

---

## Contents

1. [Customer accounts](#1-customer-accounts): sign up, verify, log in, social login, forgot password
2. [Customer profile & settings](#2-customer-profile--settings): dashboard, edit profile, avatar, claim counter orders, unsubscribe, privacy
3. [Ordering](#3-ordering): cart → checkout → payment → confirmation page → status → pickup → final charge
4. [Admin](#4-admin): setup, logins, roles, God Mode, every tab and what it does
5. [Every email and text](#5-every-email-and-text-the-site-sends)
6. [Scheduled jobs](#6-scheduled-jobs)
7. [Environment variables](#7-environment-variables)
8. [Known issues to fix before launch](#8-known-issues-to-fix-before-launch)

---

## 1. Customer accounts

All sign-in runs on **NextAuth (Auth.js v5)** with **JWT sessions** (no database sessions). Customer records are
`customer` documents in **Sanity**.

| What | Where |
|---|---|
| Auth config (providers, callbacks, session) | `src/auth-config.ts` (re-exported from `src/auth.ts`) |
| NextAuth route | `src/app/api/auth/[...nextauth]/route.ts` |
| Sign-in / sign-up popup | `src/components/AuthModal.tsx` (lazy loaded by `LazyAuthModal.tsx`) |
| Full-page sign-up | `src/app/register/page.tsx` |
| `/login` | Redirects to `/?auth=login`, which opens the popup |
| Route guard for internal/admin pages | `src/proxy.ts` (Next 16 "proxy", formerly middleware) |

Customer sessions last **30 days**. Open the popup from anywhere with `openAuthModal('login' | 'register' | 'forgot')`.

### 1.1 Sign up (email + password)

`POST /api/auth/register` — `src/app/api/auth/register/route.ts`

1. Rate limit: 5 sign-ups per minute per IP (in memory).
2. Required: email, password, phone (10+ digits). Optional: name, username, address, favorite cut, bio.
3. Password rules: 8+ characters with an uppercase letter, a lowercase letter and a number.
4. Username: lowercased, `a-z 0-9 _ -`, max 30. If blank, one is made from the name or email plus a random number.
5. Rejects an email or chosen username that already exists.
6. Password is hashed with **bcrypt** (10 rounds). A random butcher-animal avatar is assigned.
7. Creates the `customer` with `emailVerified: false` and a **24-hour verify token**.
8. Sends the **"Confirm your email"** email (section 5).

Old counter (walk-in) orders are **not** linked by phone at sign-up, on purpose. See 2.3.

### 1.2 Verify email

Link in the email → `GET /api/auth/verify-email?token=…` → `src/app/api/auth/verify-email/route.ts`

- Invalid / already verified / expired → redirects to `/verify-email?status=invalid|already|expired`.
- Success: sets `emailVerified: true`, clears the token, mints a **single-use auto sign-in token valid 2 minutes**,
  sends the **Welcome email** and a **welcome text** (if a phone is on file), then redirects to
  `/verify-email?status=success&auto=…`. That page signs the customer in automatically with the token.

### 1.3 Log in

The single `Credentials` provider in `src/auth-config.ts` checks, in this order:

1. **Auto sign-in token** (from email verification).
2. **God Mode** (dev and Netlify previews only, see 4.3).
3. **Staff username + 4–6 digit PIN** (admin, see 4.2).
4. **Built-in admin accounts** from env vars (admin, see 4.2).
5. **Customer email + password**, checked with bcrypt against the `customer` document.

### 1.4 Social login (Google, Apple, Facebook)

- A provider is switched on **only** when both its env vars are set: `AUTH_GOOGLE_ID/SECRET`,
  `AUTH_APPLE_ID/SECRET`, `AUTH_FACEBOOK_ID/SECRET`.
- The buttons come from the `PROVIDERS` list in `AuthModal.tsx`; production hides any that are not configured.
  Apple has no button yet. (Facebook button is being worked on.)
- First social sign-in creates a `customer` (`emailVerified: true`, username from the email, random avatar) and
  sends the **Welcome email**. Later sign-ins match the existing customer by email.
- Callback URLs to register with each provider: `https://<domain>/api/auth/callback/google` (and `/apple`, `/facebook`).

### 1.5 Forgot / reset password

- `POST /api/auth/forgot-password`: always answers "If an account exists, a reset link has been sent" so emails
  can't be fished for. Admin env-var accounts are never reset this way. Saves a **1-hour reset token** and sends
  the **Reset your password** email (Resend, then SendGrid, then optional SMTP fallback). In development the
  response also returns the link.
- Reset page: `src/app/reset-password/page.tsx` → `POST /api/auth/reset-password` sets the new bcrypt hash and
  clears the token. **See section 8: this endpoint currently also accepts an email with no token.**

### 1.6 Sign out

`signOut()` from `next-auth/react` (the **Sign Out** button on the dashboard). Rotating `NEXTAUTH_SECRET` signs
everyone out.

---

## 2. Customer profile & settings

### 2.1 Dashboard

- `/dashboard` → redirects to `/dashboard/<username>` (or to the admin console if the user is an admin; to `/login`
  if signed out).
- Page: `src/app/dashboard/[username]/page.tsx`, UI: `src/app/dashboard/DashboardClient.tsx`.
- What's on it: profile card and contact details, avatar picker, live order tracker, order history and
  "Your Last Purchase" quick reorder / Buy Again, Butcher Card (stamp card, `src/components/dashboard/ButcherCard.tsx`),
  Cut Collector (`/dashboard/cut-collector`), standing orders (`StandingOrdersSection`), restock alerts,
  gift cards, claim counter orders, newsletter toggle, Sign Out.

### 2.2 Editing the profile

| Endpoint | Fields it accepts | Notes |
|---|---|---|
| `PATCH /api/profile` | name, phone, address, avatar, birthday, preferredPickupTime, bio, favoriteCut, email, username, newsletter | Whitelist only, so nobody can set `isAdmin`. Email and username are checked for format and duplicates. |
| `PUT /api/user` | name, email, phone, avatar | Older endpoint. No duplicate-email check. |
| `POST /api/profile/avatar` | image file | Image only, max 5 MB, stored in Sanity assets. |

After a save, the client calls `update()` so the session picks up the new name/phone/avatar without signing out.

### 2.3 Claiming past counter orders

`POST /api/account/claim-orders` (component `ClaimCounterOrders.tsx`). The customer enters their phone, gets a
**texted 6-digit code (10 minutes)**, enters it, and only then are walk-in orders with that phone linked to their
account. Rate limited, with a wrong-code limit.

### 2.4 Unsubscribe, opt-outs and privacy

- Every marketing email has a signed unsubscribe link → `/api/unsubscribe?e=…&t=…` (the token is checked, so
  nobody can unsubscribe someone else). Sets `newsletter: false` and `marketingEmailOptOut: true`.
- Texts: replying **STOP** (or STOPALL, UNSUBSCRIBE, CANCEL, END, QUIT) is handled by `POST /api/webhooks/sms` and
  stored in Sanity; START or YES opts back in; `sendOrderSms` refuses to text
  an opted-out number. Marketing texts only go out 8 AM to 9 PM Central.
- Data access / delete request: `POST /api/privacy/data-request` verifies the phone by texted code
  (`start`, `verify`), then `export`s or `delete`s (anonymizes) that person's data.

---

## 3. Ordering

### 3.1 The flow

```
/online-orders (menu + cart)
   └─> /checkout  (CheckoutClient.tsx: contact, store, pickup slot, payment choice, card consent)
         └─> POST /api/checkout
               ├─ Pay in store ──> order saved right away ──> email + text ──> /order/success
               └─ Card ─────────> Stripe (in-page Payment Element, or hosted Checkout)
                                    └─> /order/success?payment_intent=… | ?session_id=…
                                          ├─ GET /api/checkout/verify   (shows paid / not paid)
                                          └─ Stripe webhook  ─> fulfillStripeOrder()
                                                                 save order, stock, email, texts
```

### 3.2 `POST /api/checkout` (`src/app/api/checkout/route.ts`)

Safety checks first:
- Same-origin check (blocks cross-site posts). 20 checkouts per 10 minutes per IP (stops card-testing bots).
- Cart not empty, item cap, name plus email or phone required.
- **Prices are always looked up on the server** (`src/lib/serverPrices.ts`); a price sent by the browser is never
  charged. If a price changed since it was added to the cart, the server answers `409` and the customer sees the new
  price before paying.
- **Capacity**: orders per pickup slot and units per item per day (`409` when full).

Money:
- **Illinois sales tax** per item and per store (`src/lib/tax.ts`). It's an estimate; final tax is on the weighed total.
- Optional **promo code** (`/api/promo-codes/validate`) and **gift card** (`/api/gift-cards/validate`). Gift cards
  are a payment, not a discount, so tax is worked out before they apply.
- Optional tip.
- **Deposit on every card order** (`getDepositSummary` in `src/app/online-orders/storefrontData.ts`):

  | Estimated subtotal | Deposit charged today |
  |---|---|
  | under $50 | $10 |
  | $50–$100 | $20 |
  | $100–$200 | $40 |
  | $200–$400 | $75 |
  | over $400 | $100 |

  The deposit is never more than the estimate. Holiday pre-orders can use their own deposit (site settings,
  default $50).
- **Weight buffer**: cut-to-order items can come in up to +5% heavier, capped at **+$15 over the estimate**. The
  customer ticks a consent box (`buildCardConsentText`) agreeing to the most they can be charged; that consent is
  stored on the order.
- **No card holds.** The deposit is a real charge today and the card is saved (Stripe Customer + saved payment
  method). The weighed balance is a new charge at pickup.

Payment branches:
- **Pay in store**: saves the order (`status: pending`), lowers stock, sends confirmation email + text, returns no
  Stripe URL so the browser goes straight to `/order/success`.
- **Card, in-page**: creates a Stripe Customer, then a PaymentIntent for the deposit (or a SetupIntent if nothing is
  due today) and the browser shows the Stripe Payment Element (`StripePaymentElementBox.tsx`).
- **Card, hosted**: creates a Stripe Checkout Session.
- Large carts: the full item list is saved to Sanity keyed by the Stripe ID because Stripe metadata is limited to
  500 characters per value.

### 3.3 Order confirmation page — `/order/success`

`src/app/order/success/page.tsx`
- Reads `session_id` or `payment_intent` from the URL and calls `GET /api/checkout/verify` to confirm payment.
- Shows the order summary, deposit, estimated balance, pickup time/store and the pickup QR code
  (`src/components/shared/OrderPickupQr.tsx`).
- **Polls `/api/orders/status` every 10 seconds** so the customer sees the stage change live (Placed → Cutting →
  Ready → Picked up).
- Offers **cancel** while the order is still `pending` or `paid` (`POST /api/orders/self-cancel`, which also
  refunds the deposit). After cutting starts, the customer is told to call.
- Curbside: `POST /api/orders/curbside-checkin` ("I'm here").

### 3.4 Fulfillment — `src/lib/fulfillStripeOrder.ts`

Called by the **Stripe webhook** (`POST /api/webhooks/stripe`, `checkout.session.completed`) and also by the success
page, whichever comes first. Runs **once per payment** (creating the order doc is the lock; webhook events are also
de-duplicated in `src/lib/webhookDedupe.ts`). Steps:
1. Save the `order` in Sanity.
2. Lower stock in one transaction.
3. **Order Confirmed** email to the customer.
4. **Order Confirmed** text to the customer.
5. **New order** text to the shop (`SEAN_PHONE_NUMBER`).
6. Mark the Stripe payment as handled so a retry never re-sends.

If fulfillment fails, the webhook returns 500 and Stripe retries. `payment_intent.payment_failed` is logged too.
In production the webhook refuses unsigned events (`STRIPE_WEBHOOK_SECRET` required).

### 3.5 Order statuses

Defined in `src/sanity/schemaTypes/order.ts`:

| Status | Meaning | Admin board column |
|---|---|---|
| `pending` | Placed, pay at pickup | 1 · Placed |
| `paid` | Deposit paid, waiting to be cut | 1 · Placed |
| `processing` | Being cut | 2 · Cutting |
| `ready_paid` / `ready_pending` | Weighed and ready (paid / balance due) | 3 · Ready |
| `completed` | Picked up | 4 · Picked Up |
| `no_show` | Not collected | No-Show |
| `awaiting_payment` | Walk-in waiting on the card reader | — |
| `payment_failed` | Saved card declined at pickup | Pickup & Pay "failed" list |
| `cancelled` | Cancelled | — |

Moving an order into **Ready** (`POST /api/admin/order-status`) sends the **Order Ready** email and text once.

### 3.6 Pickup and the final charge

- Staff weigh items (`WeighAtPickupPanel.tsx`, `WeighItemsLayoutView.tsx`) and save the weights.
- `POST /api/admin/charge-balance` charges the saved card for the weighed total minus the deposit (or refunds part
  of the deposit if it came in under), records the result on the order, and sends the **Final Receipt** email.
  `action: 'counter'` records that they paid at the register instead.
- Card declined → `POST /api/admin/send-pay-link` makes a Stripe payment link for the balance, marks the order
  `payment_failed` and texts + emails the link.
- Card present: Stripe Terminal readers per store (`/api/admin/terminal/readers|charge|status|cancel`).
- Refunds and voids: `POST /api/admin/refund-order` (`void | full_refund | partial_refund`) sends the
  **Refund confirmation** email and text.
- No-show: `POST /api/admin/order-noshow` (owner only), with the deposit kept as counter credit or waived, and the
  items returned to stock or written off.

---

## 4. Admin

### 4.1 Pages

| URL | What |
|---|---|
| `/admin/login` | Admin sign-in (`src/app/admin/login/page.tsx`) |
| `/admin`, `/admin-dashboard` | Redirect to `/admin-dashboard/<username>` |
| `/admin-dashboard/<username>` | The admin console (`src/app/admin/AdminDashboardClient.tsx`) |
| `/admin/signup` | Staff self sign-up from an invite link |
| `/admin/inventory` | Inventory |
| `/admin/paper-mode` | Printable paper ticket sheet for when the site is down |
| `/studio` | Sanity Studio (content editing) |

`src/proxy.ts` sends anyone who isn't signed in as an admin to `/admin/login` for `/admin*`, `/admin-dashboard*` and
the internal pages (pitch deck, costs, launch checklist, design system, checkout-details, etc.). The admin pages
also check `isAdmin` on the server. Admin sessions **expire after 8 hours** (one shift) even though the cookie
lasts longer.

### 4.2 Ways to sign in as admin

1. **Staff username + PIN** (main way at the counter). Username such as `butcher` or `sean` plus a 4–6 digit PIN.
   PINs are stored as salted hashes (`STAFF_PIN_SALT`/`STAFF_PIN_PEPPER`) on `staffMember` documents. 5 wrong
   PINs from one IP locks that username for 15 minutes. Every login and lockout goes in the audit log.
2. **Env-var accounts**: `ADMIN_EMAIL/ADMIN_PASSWORD` (owner), `BUTCHER_ADMIN_EMAIL/PASSWORD` and
   `DEPOT_ADMIN_EMAIL/PASSWORD` (managers for each store). These can't use forgot-password.
3. **A customer with `isAdmin: true`** in Sanity (role `manager`).
4. **God Mode** (dev and staging only, see 4.3).

Inside the console, the **PIN lock screen** (`StaffPinLockScreen.tsx`) lets staff switch who is operating, so the
audit log records the right person. An optional master PIN works only when `MASTER_STAFF_PIN` is set.

### 4.3 God Mode

`src/lib/godMode.ts`. Allowed only on `localhost` and `*.netlify.app` previews. **Always off on hofherrmeatco.com**
and off everywhere when `ALLOW_STAGING_GOD_MODE=false`. On previews it is on by default unless the cookie
`hofherr_god_mode=false` is set. The **"⚡ Enter God Mode"** button on `/admin/login` signs in as the owner.
On allowed hosts there are also built-in test logins (`admin@`, `butcher@`, `depot@hofherrmeats.com`). Every God
Mode login is audit-logged. (Being reworked in another thread.)

### 4.4 Roles

`owner`, `manager`, `butcher`, `cashier` (`src/lib/adminAudit.ts`). Owner-only actions: download all data
(`/api/admin/backup`), customer CSV export, dispute packets, refunds, no-shows, staff management/audit,
staff photos, owner-side in-store orders.

### 4.5 Setting up admins

- **Staff**: an owner or manager sends an invite link. The new staff member opens `/admin/signup`, enters their
  details, gets a code by email and text (`/api/admin/staff-signup/start`), confirms it (`/verify`), and receives
  the **Staff welcome + PIN** email. Owners manage staff under **Staff & Audit**.
- **Owner/store logins**: set the env vars in Netlify (section 7).
- **Make an existing customer an admin** (scripts in the repo root, need `.env.local`):
  ```bash
  node make-admin.mjs someone@example.com          # sets isAdmin: true
  node reset-admin-pass.mjs someone@example.com 'NewPass123'
  node get-admin.js                                # lists admins
  ```

### 4.6 Console tabs

Main row (switch store between **Butcher** and **Depot** with the store filter):

| Tab | What it does |
|---|---|
| **Pickup & Pay** | Today's pickups for the store: weigh, charge balance, failed cards, pay links, terminal (`CounterPickupTab.tsx`) |
| **Walk-In** | In-store POS drawer for counter sales and paper-ticket backfill (`InStorePosDrawer.tsx`, `PaperTicketBackfill.tsx`) |
| **Live Orders & Queue** | Board by stage (Placed / Cutting / Ready / Picked Up / No-Show / Behind), pickup window load, kitchen throttle, packing lists |
| **Customers** | Customer list with VIP tiers by spend, order history, CSV export (owner) |
| **Restock Requests** | "Tell me when it's back" requests; filling one sends the **Back in stock** email |
| **Close Out** | End-of-day totals, card vs cash, tax (`CloseOutPanel.tsx`) |

Second row:

| Tab | What it does |
|---|---|
| **Print & Sizes** | Print studio for labels, signs and social sizes |
| **Product Identity** | Brand/product identity sheets |
| **Google SEO** | Edit page titles and descriptions (`/api/admin/seo`) |
| **Staff & Audit** | Staff list, PINs, photos, invite links, audit log (owner) |
| **Safety & Alerts** | Health checks: keys set, master PIN, webhooks, low stock (`/api/admin/safety-status`) |
| **Emails (10)** | Preview every transactional email and send a test (`/api/debug-email/send-test`) |
| **SMS (2)** | Edit the Order Confirmed and Order Ready text templates (saved in Sanity) |
| **Subscribers & Outreach** | Newsletter list, segments (for example "bought brisket"), send a newsletter |
| **Download All Data** | Owner only. Full backup download |
| **Paper Mode Sheet** | Printable fallback sheet |

Other admin APIs: inventory and stock operations, product photos, order item edits, wholesale invoices (Stripe
Net-15/30), dispute evidence packets.

---

## 5. Every email and text the site sends

Email goes through `sendEmail()` in `src/lib/email.ts`: **Resend first, SendGrid as fallback**. From address is
`EMAIL_FROM`, reply-to `EMAIL_REPLY_TO` (default `butcher@hofherrmeatco.com`). All templates live in
`src/lib/email-templates.ts`. Texts go through `sendOrderSms()` in `src/lib/sms.ts`: **Bird first, Twilio as
fallback**, and a console dry run when neither is configured.

| Email | Subject (start) | Sent when | Sent from |
|---|---|---|---|
| Verify email | Confirm your email — Hofherr Meat Co. | Sign up | `api/auth/register` |
| Welcome | Quality Meats. No Compromise. Welcome, … | Email verified, or first social sign-in | `api/auth/verify-email`, `auth-config.ts` |
| Password reset | Reset Your Password | Forgot password | `api/auth/forgot-password` |
| Newsletter welcome | You're on the List — Butcher Dispatch | Newsletter sign-up | `api/newsletter-signup` |
| Order confirmed | Order Confirmed — <store> #<number> | Order placed (pay in store or card) | `api/checkout`, `lib/fulfillStripeOrder.ts`, `api/order-confirmation` (resend) |
| Order ready | Your Hofherr Order … is Weighed & Ready | Status moves to Ready | `api/admin/order-status` |
| Final receipt | Final Receipt — … (total) | Balance charged at pickup | `api/admin/charge-balance` |
| Refund / void | Order … Cancelled & Refunded / Partial Refund Issued … | Refund or void | `api/admin/refund-order` |
| Pay link | Complete Payment ($…) — Order #… | Saved card declined | `api/admin/send-pay-link` |
| Back in stock | Back in Stock: <item> | Restock request filled | `api/restock-request` |
| Abandoned cart | Your Hofherr Meat Co. Cuts Are Still Waiting in Your Cart | Cart left 2–24 h, no order since, not emailed in 48 h | `api/cron/abandoned-cart` |
| Staff verification code | Verify Your Hofherr Staff Email — Code: … | Staff sign-up started | `api/admin/staff-signup/start` |
| Staff welcome + PIN | Welcome to Hofherr Meat Co. — Your Personal Staff PIN | Staff sign-up confirmed | `api/admin/staff-signup/verify` |
| Daily close-out report | [Hofherr] Daily report ([Hofherr CHECK] when Stripe and Sanity disagree) | Daily, to the owner | `api/cron/daily-report` |
| Low stock digest | Low Stock Digest (N items) | Daily stock reset | `api/cron/daily-stock-reset` |

Texts: welcome (on verify), Order Confirmed, Order Ready (both editable in the **SMS** tab), new order to the shop,
claim-order and privacy codes, pay link, refund, no-show, staff codes, restock alerts. All carry "Reply STOP to opt out".

To preview or test any email: Admin → **Emails** tab → **Send test**.

---

## 6. Scheduled jobs

| Job | Endpoint | Trigger |
|---|---|---|
| Abandoned cart emails | `POST /api/cron/abandoned-cart` | needs a scheduler (see below) |
| Daily close-out report | `POST /api/cron/daily-report` | `.github/workflows/daily-report.yml` |
| Morning stock reset + low-stock digest | `GET /api/cron/daily-stock-reset` | needs a scheduler |
| Remove guest names/phones after 24 months | `POST /api/cron/anonymize-guests` (`?dryRun=1` to count) | needs a scheduler |
| Stock check, social posts | `/api/stock-check`, `/api/social/*` | `vercel.json` crons (only run on Vercel, not Netlify) |
| Sanity backup | — | `.github/workflows/sanity-backup.yml` |

All cron endpoints accept `Authorization: Bearer <CRON_SECRET>` or a signed-in admin.

---

## 7. Environment variables

Names only. Values live in Netlify and the password manager, never in the repo.

| Area | Variables |
|---|---|
| Auth | `AUTH_SECRET` or `NEXTAUTH_SECRET`, `AUTH_URL`/`NEXTAUTH_URL`, `AUTH_GOOGLE_ID/SECRET`, `AUTH_APPLE_ID/SECRET`, `AUTH_FACEBOOK_ID/SECRET` |
| Admin logins | `ADMIN_EMAIL/PASSWORD`, `BUTCHER_ADMIN_EMAIL/PASSWORD`, `DEPOT_ADMIN_EMAIL/PASSWORD`, `STAFF_PIN_SALT`, `STAFF_PIN_PEPPER`, `MASTER_STAFF_PIN` (optional), `ALLOW_STAGING_GOD_MODE` |
| Data | `NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET`, `SANITY_API_WRITE_TOKEN`, `SANITY_WEBHOOK_SECRET` |
| Payments | `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` |
| Email | `RESEND_API_KEY`, `SENDGRID_API_KEY` (fallback), `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SMTP_HOST/PORT/USER/PASS/SECURE` (reset fallback) |
| Texts | `BIRD_API_KEY`, `BIRD_ACCESS_KEY`, `BIRD_WORKSPACE_ID`, `BIRD_CHANNEL_ID`, `BIRD_FROM_NUMBER`, `TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER` (fallback) |
| Shop contacts | `SEAN_PHONE_NUMBER` (new-order texts), `OWNER_EMAIL`, `SHOP_EMAIL`, `ALERT_EMAIL`, `ADMIN_ALERT_EMAIL`, `SHOP_ALERT_EMAIL` |
| URLs / jobs | `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_BASE_URL`, `CRON_SECRET` |

---

## 8. Known issues to fix before launch

Found while writing this doc. None are fixed yet.

1. **Password reset without a token (serious).** `POST /api/auth/reset-password` falls back to looking the customer
   up by **email alone** when no token is sent, so anyone who knows a customer's email can set a new password and
   sign in as them. Fix: require a valid, unexpired token and drop the email-only branch.
2. **Unverified emails can sign in.** Password login doesn't check `emailVerified`, so the verify step is optional
   in practice. Decide whether to block sign-in (or checkout) until verified.
3. **Lockouts and rate limits are in memory.** The PIN lockout and sign-up rate limit use a `Map` in the server
   process. On Netlify each function instance has its own copy and it resets on cold start. Move to Sanity
   (like `pinThrottle`) or a store such as Upstash. Note `RUNBOOK.md` says 8 wrong PINs / 5 minutes, but the
   login code uses 5 / 15 minutes. Make them agree.
4. **Hard-coded test passwords** (`hofherr123`, the God Mode key) are in `auth-config.ts`. They only work off the
   live domain, but anyone with a Netlify preview URL can use them. Consider `ALLOW_STAGING_GOD_MODE=false` on
   previews shared outside the team.
5. **`PUT /api/user`** can change the email without the duplicate check that `PATCH /api/profile` does. Retire it or
   add the check.
6. **`payment_failed`** is used by the code but isn't in the order status list in the Sanity schema, so Studio
   shows it as an unknown value.
7. **Vercel crons don't run on Netlify.** The `vercel.json` schedules and the abandoned cart, stock reset and
   anonymize jobs need Netlify Scheduled Functions or a GitHub Actions schedule.
8. Typo route `src/app/admin-dashbaord/` duplicates `admin-dashboard`. Remove it once nothing links to it.
