# Compliance changes — December 6, 2026

General information for the developer and shop owner, not legal or tax advice.
Items under "Needs a professional" must be confirmed before taking live payments.

## What changed

### Sales tax (was: flat 2.25% on everything)
- New single source of truth: `src/lib/tax.ts`.
  - Two categories: **grocery** (2.50%) and **general** (10.25% — hot/made-to-order food,
    coffee and prepared drinks, soft drinks, candy, catering, merchandise).
  - Rates are keyed by store (Northfield / Winnetka) and by date, with history back to
    2018 so refunds and old orders use the rate in effect on the sale date.
  - Items are classified by name, or explicitly with the new **Sales Tax Category** field
    on products in Sanity (use it for anything sold both hot and cold).
- Wired into: checkout API, checkout page, cart drawer, online-orders cart rail, admin
  weigh-at-pickup panel + printed Counter Scale Receipt, customer dashboard, order
  confirmation email, order success page.
- Tax is shown as separate lines per rate, computed per category and rounded once.
- Gift cards are applied after tax (they are a payment, not a discount).
- `deposit_taxable_on_receipt` removed; orders now carry `tax_timing: at_pickup_on_final_weight`
  to match the Terms (tax is calculated on the final weighed total).
- Tests: `tests/tax.test.ts` (run `npm test`).

### Checkout prices
- `/api/checkout` no longer trusts any price from the browser. `src/lib/serverPrices.ts` looks each
  item up in Sanity (sale price, then regular price), then in the built-in lists; unknown or
  quote-only items are refused, and a changed price returns a 409 so the cart is updated and the
  customer confirms the new total before anything is charged.
- The built-in fallback catalog moved to `src/app/online-orders/fallbackCatalogData.ts`.

### Saved card / deposit
- One consent wording everywhere (`buildCardConsentText` in `storefrontData.ts`): how the
  card is used, how the later amount is calculated, the maximum, receipt, where refund terms are.
- The pickup balance charge now emails a Stripe receipt.
- Counter receipt says "Net wt" and lists tax by rate.

### Texts and email
- `/api/sms-signup` requires `consent: true`, stores a consent record (number, wording, time, IP)
  and sends a compliant welcome text. Wording lives in `src/lib/smsConsent.ts`. No public form
  uses this endpoint yet; when one is built it MUST show `SMS_MARKETING_CONSENT_TEXT` beside an
  unchecked checkbox.
- One-click unsubscribe: `/api/unsubscribe` + `src/lib/unsubscribe.ts`. Newsletter, welcome and
  abandoned-cart emails now carry the unsubscribe link and the full postal address, and
  unsubscribed addresses are skipped.
- Removed the unverified "Join 1,200+" subscriber claim.
- Mailchimp removed. The email list lives on the site (Sanity: customers with the newsletter box
  ticked + `newsletterSubscriber` docs from the signup form) and everything sends through Resend.

### Wording
- Terms: sales tax, receipts, when cutting starts, catering deposit + tax, safe handling,
  allergens, consumer advisory, new sections for gift cards, texts & emails,
  accessibility.
- Privacy: analytics/maps, consent records, every vendor named, retention periods, how to
  use your rights, text-messaging non-sharing statement, children.
- FAQ: new "Payment, Tax & Policies" group generated from the live tax and deposit settings.
- Gift cards page: no fees, no tax at purchase, not redeemable for cash.
- Catering/BBQ quotes and emails state the prepared-food tax rate.
- Product cards show "Contains: …" when allergens are set; allergen list in Sanity now covers
  all nine major allergens (added sesame, fish, peanuts).

## Needs a professional (accountant)
1. Verify both addresses in the MyTax Illinois Tax Rate Finder. The 2.50% / 10.25% figures
   come from IDOR bulletins, not a direct address lookup.
2. Which period the Butcher Counter Credit deposit is reported in (86 Ill. Adm. Code 130.430).
3. Whether The Depot's seating makes ALL of its food high-rate. If yes, set
   `DEPOT_ALL_FOOD_AT_GENERAL_RATE = true` in `src/lib/tax.ts`.
4. Whether a forfeited no-show deposit is taxable.
5. Candy at 10.25% vs 9.25%; use tax on free promotional items (House Compound Butter).
6. Catering delivery / service charges: taxable or not.

## Needs a professional (attorney)
- Final Terms and Privacy text and the SMS program.

## Before going live
- Stripe: set statement descriptor "HOFHERR MEAT CO";
  complete PCI SAQ A.
- Twilio/Bird: register the A2P 10DLC brand and campaign before any marketing text.
- Set each product's Sales Tax Category in Sanity where the name is ambiguous
  (e.g. "Rotisserie Chicken" defaults to hot = 10.25%; "Pulled Pork", "Rib Tips" default to
  grocery = 2.50% — change them if they are sold hot).
- Catering is quoted without tax; make sure invoices add 10.25% on prepared food.
- Keep supplier paperwork for "USDA Prime", "dry-aged", "Amish", "heritage", "wagyu" claims.
- Re-check rates every January 1 and July 1 and add a new dated row in `src/lib/tax.ts`.
