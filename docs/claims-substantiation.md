# Hofherr Meat Co. — Farm, Grade, Origin & Claims Substantiation Log

> **Purpose:** Maintain written substantiation for every quality, farm-origin, USDA grade, award, review, and audience claim published on `hofherrmeatco.com` (FTC Advertising Substantiation Policy & Illinois Consumer Fraud Act `815 ILCS 505`).
>
> **Owner:** Sean Hofherr / Shop Management · **Review Cadence:** Quarterly (and before any seasonal/holiday menu launch).

---

## 1. Farm Traceability & Origin Claims

| Public Claim on Site | Where Shown | Required Substantiation on File | Verification Status |
|---|---|---|---|
| **100% Traceable Sourcing** / Midwest family farms (IL, WI, IN, MI) | `/`, `/selections`, `/our-story` | Current supplier roster + ranch/farm lot sheets & weekly delivery invoices linking each beef, pork, poultry, and lamb SKU to its farm/processor | ☐ Verify quarterly |
| **Humanely Raised / Pasture-Raised** | `/selections`, `/our-story` | Written producer attestations or third-party certifications (e.g., Certified Humane, GAP, or direct farm spec sheets) for every product carrying the claim | ☐ Verify per farm |
| **Slagel Family Farm / Ferndale Market / Named Farm Partners** | `/selections`, `/online-orders`, `/catering/holidays` | Active vendor invoices within the last 90 days; remove any farm name immediately if sourcing changes | ☐ Verify quarterly |

---

## 2. USDA Grade, Aging & Cut Claims

| Public Claim on Site | Where Shown | Required Substantiation on File | Verification Status |
|---|---|---|---|
| **USDA Prime** | `/online-orders`, `/selections`, `/catering/holidays` | USDA grade stamps / box labels / distributor invoices confirming USDA Prime grade on every cut labeled "Prime" | ☐ Keep box labels / invoices |
| **Dry-Aged (e.g., 30 / 45-Day Dry-Aged)** | `/online-orders`, `/selections` | Dry-aging locker date logs (hang date → cut date) matching advertised aging days | ☐ Maintain locker log |
| **House-Made Sausages, Stocks, Giardiniera & Rubs** | `/selections`, `/online-orders` | In-house production recipes & allergen matrices (including Sesame, Big 9 allergens) | ☐ Maintain recipe binder |

---

## 3. Reviews & Star-Rating Display Compliance

| Platform | Compliance Rule | Current Implementation | Status |
|---|---|---|---|
| **Google Reviews** | Must be fetched live via Google Places API (`src/lib/googleReviews.ts`) with reviewer display name, `"Google review"` attribution, and link to Google Maps — never copied permanently into Sanity or hardcoded. | `src/app/our-story/page.tsx` renders `<TestimonialWall>` exclusively from live `getGoogleReviews()` (24h cache). Homepage `4.7★ · 200+ Google Reviews` stat should be verified quarterly against the live Google Business Profile. | ☑ Compliant in code |
| **Yelp Reviews** | Yelp Terms of Service prohibit copying or republishing Yelp review text outside Yelp's official widgets. | All 13 hardcoded Yelp reviews were removed from `src/app/our-story/page.tsx`. Footer links outbound to Hofherr's official Yelp page only. | ☑ Compliant in code |

---

## 4. Press, Awards & Audience Claims

| Public Claim on Site | Where Shown | Substantiation Record |
|---|---|---|
| **America's Test Kitchen — *Proof* Podcast & PBS Weekends** (Dec 2022 Italian Beef challenge) | `/`, `/our-story` | Archived episode link & press kit clip on file |
| **2009 North Shore Chili Cookoff Winner / 2010 Lake Bluff Ribfest Winner** | `/our-story` | Award certificates / press clippings on file |
| **Email / Audience Counts** | Newsletter / marketing copy | Do not publish numeric subscriber counts (e.g. `"1,200+"`) unless backed by a dated export from Mailchimp/Sanity matching or exceeding the stated number. (Removed from homepage.) |

---

## 5. Quarterly Sign-Off Log

| Date | Reviewed By | Changes / Notes |
|---|---|---|
| 2026-12-06 | Engineering / Compliance Audit | Removed copied Yelp reviews from `/our-story`; restricted `<TestimonialWall>` to live Google Places API; created substantiation log for Sean's vendor/grade records. |
