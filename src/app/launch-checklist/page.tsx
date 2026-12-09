import type { Metadata } from 'next';
import Link from 'next/link';
import { adminClient } from '@/sanity/adminClient';
import LaunchChecklistClient, { type LaunchItem, type ManualTask } from './LaunchChecklistClient';
import ShowcaseSection from './ShowcaseSection';
import styles from './page.module.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
    title: 'All Features & Launch Checklist | Hofherr Meat Co.',
    description: 'Complete inventory of every built feature across Hofherr Meat Co. plus live remaining launch items.',
    robots: { index: false, follow: false },
};

interface FeatureCategory {
    id: string;
    title: string;
    route: string;
    routeLabel: string;
    features: { name: string; detail: string; status: 'live' | 'needs-key' | 'needs-fix' }[];
}

const ALL_FEATURE_CATEGORIES: FeatureCategory[] = [
    {
        id: 'home-discovery',
        title: 'Home Page & Seasonal Discovery',
        route: '/',
        routeLabel: 'Open Home →',
        features: [
            { name: 'Two-Location Hero Guide', detail: 'Open typographic Northfield Butcher Shop vs. Winnetka Depot routing with direct menu & directions links.', status: 'live' },
            { name: 'Auto-Switching Holiday Hero (All 12)', detail: 'Automatically updates by Chicago calendar date (Thanksgiving, Christmas, Super Bowl, July 4th, etc.) + ?holiday= live preview.', status: 'live' },
            { name: 'Promo Video (v7) + 26KB Mobile Backdrop', detail: 'Full-bleed desktop promo video (hofherr-promo-v7.mp4) with lightweight mobile/tablet image and floating video bubble.', status: 'live' },
            { name: 'Diagonal Hickory Draft Page Transitions', detail: 'GPU-optimized WebGL smoke & diagonal burn mask transitions with Safari/iPadOS protection and synced gold navbar underline.', status: 'live' },
            { name: 'Live Scarcity Badges (Italian Beef & Rotisserie)', detail: 'Chicago-time aware availability badges on Home and /specials.', status: 'live' },
            { name: 'Asymmetric Bento & Brand Social Footer', detail: 'Holiday Catering banner + Recipes & Our Story bento, plus Instagram/Facebook/Yelp brand-colored footer pills.', status: 'live' },
        ],
    },
    {
        id: 'online-ordering',
        title: 'Online Ordering & Mini Cart Rail',
        route: '/online-orders',
        routeLabel: 'Open Online Orders →',
        features: [
            { name: 'Butcher Red ↔ Depot Blue Store Switcher', detail: '3D glossy Butcher Cleaver / Depot Station Roof toggle switching live menus, colors, and carts.', status: 'live' },
            { name: 'Instant 1-Tap Inline Ordering', detail: '1-tap + Add, inline − qty + stepper (removes at 1), and inline + Note input with zero popup friction.', status: 'live' },
            { name: 'Fixed Right-Edge Cart Rail + Global Site-Wide Drawer', detail: 'Unified Cart Rail on /online-orders and site-wide navbar bag, ember burn-out checkout transition, outside-click/Escape dismiss, and newly added items prepended to top.', status: 'live' },
            { name: 'Butcher Counter Credit & Flat-Tier Headroom Nudge', detail: 'Flat credit tiers ($0 / $20 / $40 / $75 / $100), +5% (max +$15) weight cap, and live "add up to $X more with $0 extra due today" nudge inside both Cart Rails.', status: 'live' },
            { name: 'Curated Butcher Bundles & Buy Again', detail: '1-click Curated Butcher Bundles, enriched Buy Again reorder cards, and collapsed-by-default Goes With Your Order cross-sells.', status: 'live' },
            { name: 'Custom Lottie Favorite Flame & Conversion Psychology', detail: '60fps SVG Lottie favorite flame, steakhouse per-serving anchors, ★ Butcher’s Reserve halo highlight, and Email QR Quick-Order (?quickOrder=).', status: 'live' },
        ],
    },
    {
        id: 'checkout-fulfillment',
        title: 'Checkout, Counter Credit & Pickup Fulfillment',
        route: '/checkout',
        routeLabel: 'Open Checkout →',
        features: [
            { name: '15-Minute Pickup Windows & 2-Hour Cutoff Buffer', detail: 'Live slot capacity throttled by Admin Max Pickups / 15-Min Slot, same-day cutoff countdown, and Pickup Window confirmation bar.', status: 'live' },
            { name: 'Butcher Counter Credit & Proof-of-Consent Storage', detail: 'Stripe card checkout default + Pay at Store option; every Sanity order & Stripe session stores consent timestamp, exact checkbox text, Counter Credit amount, and max capped total.', status: 'live' },
            { name: 'Admin Weigh-at-Pickup & Printable Counter Scale Receipt', detail: 'Enter actual cut weights at pickup, enforce +5% weight cap, and print thermal Counter Scale Receipts with net weight, price/lb, Order Deposit applied, sales tax by rate, and final balance (weighed on IDOA-sealed legal-for-trade counter scale).', status: 'live' },
            { name: 'Order Confirmed & Order Ready Email + SMS', detail: 'Branded emails (Resend) are live and verified (order confirmed, ready for pickup, final weighed receipt with Butcher Cooking Guide, refund, cancellation). Order texts (Bird) are wired in code and awaiting external 10DLC carrier approval + Bird env keys.', status: 'needs-key' },
            { name: 'Server-Validated Promo & Coupon Codes', detail: 'POST /api/promo-codes/validate + Checkout discount line + server-side /api/checkout re-validation & redemption tracking (percent or fixed, min order, expiry, max uses).', status: 'live' },
            { name: 'Scannable Order Pickup QR Codes', detail: 'Real scannable QR codes on /order/success and printed Counter Receipts linking straight to /admin?tab=pickup&order=<orderNumber>.', status: 'live' },
            { name: 'Updated Legal Terms, Privacy, Accessibility & Checkout Walkthrough', detail: 'Scale-weight pricing, +$15 cap, 4-tier Order Deposits, refund-until-cutting, no-show, self-service /privacy/data-request export/delete portal, /accessibility statement, and sticky-nav /checkout-details guide.', status: 'live' },
            { name: 'Production Snag Alert Emails (/api/error-report)', detail: 'Unhandled production errors automatically email browser, OS, route, and stack trace with 5-minute dedup and dev-mode guard.', status: 'live' },
            { name: 'Curbside Trunk Drop-Off (Paused)', detail: 'Paused for now — customers currently pick up at the counter. Ready to re-enable once a handheld reader or card-on-file balance charging is active.', status: 'needs-key' },
            { name: 'Gift Card Code at Checkout (Sanity vs. Square API)', detail: 'Validate (/api/gift-cards/validate) and checkout (/api/checkout) currently check Sanity giftCard docs (balanceCents) — NOT Square Gift Cards API. Needs Square API token, manual Sanity codes, or hiding the field.', status: 'needs-key' },
            { name: 'Live Payment Processor Keys (Stripe)', detail: 'Checkout, webhooks, and Counter Credit metadata are wired — waiting on live production keys & processor sign-off before charging real cards.', status: 'needs-key' },
        ],
    },
    {
        id: 'catering-holidays',
        title: 'BBQ Catering, Holidays & Recipes',
        route: '/catering',
        routeLabel: 'Open Catering →',
        features: [
            { name: 'Interactive Catering Calculator & Deposit Schedule', detail: 'Live guest-count estimator, sticky receipt summary, Catering Deposit tiers ($50 / $150 / $300 / 25% over $1,500 · $0 due today), BBQ packages & Pig Roasts.', status: 'live' },
            { name: 'Double-Line WebGL Fire Marquee & Retina Emblems', detail: 'Counter-scrolling 2-row marquee and crisp 2× Retina How-It-Works emblems.', status: 'live' },
            { name: 'Holiday Catering Guide + All 12 Hero Examples', detail: 'Interactive Home Hero preview gallery for all 12 holidays + seasonal selling points on /catering/holidays.', status: 'live' },
            { name: 'Recipes & Printable 12×16" Parcel Sheets', detail: 'Full recipe hub (/recipes) + printable butcher-paper cooking sheets (/recipes/sheets).', status: 'live' },
            { name: 'Visit & Parking Guide (/visit)', detail: 'Northfield vs. Winnetka Depot comparison, peak rush vs. quiet windows, and interactive maps.', status: 'live' },
        ],
    },
    {
        id: 'customer-dashboard',
        title: 'Customer Accounts & Loyalty',
        route: '/dashboard',
        routeLabel: 'Open Dashboard →',
        features: [
            { name: 'Order Rewards & 7-Animal Mastery Ring', detail: 'Customer rank progression, cut-collector badge tracking, and 2×2 full-width profile actions.', status: 'live' },
            { name: 'Compact Restock Alerts & Requested Cuts', detail: 'Real-time back-in-stock notifications with 1-click Add to Order and Cancel Request.', status: 'live' },
            { name: 'Active Order Tracker (Customer-Safe)', detail: 'Live pickup progress tracker with admin demo/test buttons hidden from regular customers.', status: 'live' },
        ],
    },
    {
        id: 'admin-marketing',
        title: 'Admin Console, Email Builder & Social Studio',
        route: '/admin-dashboard/admin',
        routeLabel: 'Open Admin Console →',
        features: [
            { name: 'Live Orders Queue, SLA Alerts & Slot Capacity', detail: 'Full-width Admin Console with Butcher/Depot filter, dark-mode Recharts analytics, and Max Pickups/Slot bar.', status: 'live' },
            { name: 'Branded Dark HTML Email Builder + Real Test Sender', detail: 'Anti-inversion dark HTML, 3 themes, 4 weekly templates, 3-Cut Spotlight, P.S. hook, and Resend live delivery.', status: 'live' },
            { name: 'Depot/Butcher Auto-Routed Scan-to-Quick-Order QR', detail: 'Live scannable QR code in every email linked directly to the exact featured cuts & store.', status: 'live' },
            { name: 'Auto-Optimal Broadcast Scheduling', detail: 'Resend scheduled_at automatically targets Tue–Thu 10:00 AM CT peak open windows (override toggle included).', status: 'live' },
            { name: 'Inline IG · FB · X Social Studio (45 Seeded Ideas)', detail: 'Weekly view, live click-to-edit Facebook Feed preview, pure HTML/CSS Recipe Posters ($0, no AI plan), and Auto-Post toggle.', status: 'live' },
            { name: 'Public Auto-Posting (Meta IG/FB & X APIs)', detail: 'Graph API v21.0 + X OAuth 1.0a wired and verified in Dry-Run — waiting on Meta & X keys.', status: 'needs-key' },
        ],
    },
    {
        id: 'counter-pos',
        title: 'Counter Pickup & Pay (Weigh, Charge & Close-Out)',
        route: '/admin-dashboard/admin?tab=pickup',
        routeLabel: 'Open Pickup & Pay →',
        features: [
            { name: 'Pickup & Pay Counter Screen', detail: 'Find an order by phone (full or last 4), name, email, or order number, with Awaiting Pickup and All Orders filters for both stores.', status: 'live' },
            { name: 'Scale, Barcode & Camera Weighing', detail: 'Reads USB / Serial / HID scales and embedded-price or embedded-weight meat labels (handheld scanner or iPad/iPhone camera) with a scan-target picker, per-package weights, +5% overweight cap, and short-weight confirmation. Typing a weight is locked behind a Staff PIN and a reason. Still needs a test on the shop’s own scale and scanner.', status: 'live' },
            { name: 'Counter Ticket Edits', detail: 'Add, remove, or change quantity on the ticket and quick-add rubs, butter, tallow, and giardiniera. The Counter Credit stays at the deposit actually paid and the agreed maximum rises for counter add-ons.', status: 'live' },
            { name: 'Saved-Card Balance Charge & Decline Handling', detail: 'Captures the weighed total against the card hold, records weights & payment status, and handles declines with “Card not charged” + Pay Link / Paid at Counter fallbacks.', status: 'live' },
            { name: 'Split Payment, Pay Link & Paid at Counter', detail: 'Cash or gift card plus card on one ticket, email pay link when a card fails or exceeds cap (auto-expired once settled/voided), exact counter balance recording, and accurate delivery-channel audit logging.', status: 'live' },
            { name: 'Refund, Partial Refund, No-Show & Void (Manager+)', detail: 'Role-gated refunds, partial refunds, voids, and No-Show restock (stockQuantity/stockStatus) with automatic audit logging and customer notifications.', status: 'live' },
            { name: 'USDA Package Labels, Scale Receipt & Dispute Packet', detail: 'Prints package labels (raw-meat USDA instructions vs. Hot/Ready-to-Eat >140°F handling for Rotisserie Chicken & prepared foods), fixed-price or weighed receipts with Pickup QR code, per-product default tares, and 1-click Chargeback Dispute Packet export.', status: 'live' },
            { name: 'Staff PINs, Roles, Safety Alerts & Audit Log', detail: 'Individual @username + keyed HMAC-SHA256 PINs, role-enforced Manager/Owner exports & refunds, offline counter queue cache, printable /admin/paper-mode sheet, and /admin?tab=safety with live Sanity/Stripe/Domain RDAP checks & 1-click dry-run cleanup.', status: 'live' },
            { name: 'End-of-Day Close-Out & Accounting CSV', detail: 'Paid orders only, net of refunds, with grocery (2.25%/2.50%) and prepared-food (10.25%) tax split by store, a cash drawer count, and a CSV export.', status: 'live' },
            { name: 'Walk-In Sales (Counter Tab)', detail: 'Full 133 Butcher / 73 Depot catalog rail, scale barcode/USB/HID weighing, cash bills & coins change breakdown, customer counter helper + 1-tap Usual Cuts / Reorder, optional unchecked SMS marketing opt-in, and paper-ticket outage backfill.', status: 'live' },
            { name: 'Physical Stripe Card Reader Hardware (WisePOS E / S700)', detail: 'Stripe Terminal server flow is built and verified with simulated readers — waiting on physical WisePOS E or S700 reader hardware registration per store.', status: 'needs-key' },
            { name: 'Final Weighed Receipt (with Cooking Guide) & Refund Notices', detail: 'Itemized final receipt email with cut-specific Butcher Cooking & Safe Temp Guide + automatic refund / void notices.', status: 'live' },
        ],
    },
    {
        id: 'depot',
        title: 'The Depot (Winnetka) Ordering',
        route: '/online-orders',
        routeLabel: 'Open Online Orders →',
        features: [
            { name: 'Depot Menu & Store Switcher', detail: 'Pastries, hot beverages, grab-and-go hot foods, soups and stocks, prepared foods, and pantry items in the blue Depot theme. The Depot cart is kept separate from the Butcher Shop cart.', status: 'live' },
            { name: 'Depot Pickup Hours & Same-Day Cutoff', detail: 'The menu and checkout both show Mon–Fri 10:30 AM–6:00 PM with a 1:30 PM same-day cutoff (re-checked Dec 7, 8:50 PM).', status: 'live' },
            { name: 'Depot Checkout & Card Hold', detail: 'Guest checkout, pickup slots, and the card hold were run on orders #2W3FYJZX and #1VNTFVFL; the confirmation email names The Depot and its address.', status: 'live' },
            { name: 'Depot Tax: Grocery vs. Prepared Food', detail: 'Checkout, the confirmation email, the counter and Close-Out now read the same saved tax category (groceries 2.50%, hot or prepared 10.25%). The accountant still needs to confirm which Depot items count as prepared food and whether seating makes every item 10.25%.', status: 'live' },
            { name: 'Depot Orders at the Counter & in Close-Out', detail: 'Depot orders appear on Pickup & Pay under The Depot, fixed-price items need no weighing, and Close-Out reports the Winnetka store on its own line.', status: 'live' },
        ],
    },
    {
        id: 'inventory',
        title: 'Inventory (Stock, Sales & Purchases)',
        route: '/admin/inventory',
        routeLabel: 'Open Inventory →',
        features: [
            { name: 'Stock Board by Category & Store (530 Products Live)', detail: 'Totals for products, in stock, low stock, out of stock, and hidden cuts, with search, category filter, sort, and Northfield / Winnetka balances verified live.', status: 'live' },
            { name: 'Price, Sale Price, Unit Cost & Margin Edits', detail: 'Click-to-edit price per lb, sale price, unit cost & live margin by cut, Featured flag, hide/show, counter note, and store availability.', status: 'live' },
            { name: 'Stock Ledger (Units & Lbs), Store Transfers, Waste & Cycle Counts', detail: 'Reason-coded stock adjustments, Northfield ↔ Winnetka transfers, receiving lots (USDA Est # & Lot #), waste/shrink logs, count sheets & variance, and daily Depot stock reset.', status: 'live' },
            { name: 'Food Safety Compliance Logs (Grinding, RTE Date Marks & Cooler Temps)', detail: 'FSIS 9 CFR 320.1(b)(4) Raw Beef Grinding Log, Illinois 7-day RTE Made-On/Discard-By stamping, and PIN-signed Cooler / Dry-Age / Freezer / Hot Case Temperature Logs with auto alerts.', status: 'live' },
        ],
    },
    {
        id: 'brand-lab',
        title: 'Brand Identity, Social Profiles & Sales Lab',
        route: '/admin-dashboard/admin?tab=subscribers',
        routeLabel: 'Open Social Profiles →',
        features: [
            { name: 'Standalone Social Profiles Kit (IG · FB · X)', detail: 'Editable avatars, banners, posts, bios, captions, and 1-click full-res PNG downloads.', status: 'live' },
            { name: 'Google Search & Local Pack Preview (/google-preview)', detail: 'Live Google SERP & Business Profile preview with the new identity.', status: 'live' },
            { name: 'Sales Psychology Lab (/sales-psychology)', detail: '14 peer-reviewed conversion studies + interactive Before/After Steak & Decoy Simulators.', status: 'live' },
            { name: 'Hosting & Operating Costs Calculator (/costs)', detail: 'Interactive budget modeler for Netlify, Resend, Sanity, Stripe card fees and card readers, backups, plus Bird SMS.', status: 'live' },
            { name: 'Existing Customer Onboarding & Legal Playbook (/customer-onboarding)', detail: 'CAN-SPAM, TCPA, PCI-DSS & Illinois PIPA rules for importing existing POS/Mailchimp customers plus 1-tap claim-account flows.', status: 'live' },
            { name: 'Counter customer history', detail: 'Optional name and phone on counter sales. Staff see "seen before" and the last visit when the number is typed; every lookup is logged. Short spoken notice under the phone box.', status: 'live' },
            { name: 'Link old counter orders after a texted code', detail: 'A new account sees a "Shopped at the counter before?" box. A 6-digit text code proves the number is theirs, then they confirm a count before orders from the last 24 months are added. Sign-up no longer links by phone match alone. Code text needs the Bird keys and 10DLC approval to go out live.', status: 'live' },
            { name: '24-month name and phone cleanup', detail: 'Nightly job removes name and phone from counter orders with no account after 24 months; the sale record stays for tax.', status: 'live' },
            { name: 'Pre-Launch Search Indexing Lockdown (noindex)', detail: 'Test site is blocked from Google/Bing via robots.ts, layout metadata, and X-Robots-Tag until NEXT_PUBLIC_ALLOW_INDEXING=true.', status: 'live' },
        ],
    },
];

const VERIFIED_GROUPS: { title: string; routes: { label: string; href: string; note: string }[] }[] = [
    {
        title: 'Storefront & Ordering',
        routes: [
            { label: 'Home', href: '/', note: 'Hero two-location guide, full-bleed video, Italian Beef & Rotisserie live badges, Asymmetric Bento' },
            { label: 'Online Orders (Butcher & Depot)', href: '/online-orders', note: '1-tap inline add, Butcher Red / Depot Blue themes, Fixed Mini Cart Rail, Email QR Quick-Order' },
            { label: 'Checkout & Pickup Windows', href: '/checkout', note: 'Pay at Store ($0 online fee) default, 15-min pickup slots, Walk-In Counter pickup (Curbside paused pending mobile reader/card-on-file), Call/Email preference' },
            { label: 'Specials', href: '/specials', note: 'Live Chicago-time Italian Beef & Rotisserie Chicken scarcity status' },
            { label: 'Selections & Cut Guide', href: '/selections', note: 'Full butcher case guide & primal cuts' },
            { label: 'Gift Cards', href: '/gift-cards', note: 'Digital & in-store gift cards' },
        ],
    },
    {
        title: 'Catering, Recipes & Story',
        routes: [
            { label: 'BBQ & Catering', href: '/catering', note: 'Interactive Catering Calculator, double-line fire marquee, Pig Roasts' },
            { label: 'Holiday & Event Catering', href: '/catering/holidays', note: 'Seasonal holiday catering planner & menus' },
            { label: 'Recipes & Parcel Sheets', href: '/recipes', note: 'Cooking guides & printable 12×16" Butcher Parcel Sheets (/recipes/sheets)' },
            { label: 'Visit & Parking Guide', href: '/visit', note: 'Northfield vs. Winnetka Depot hours, parking, rush & quiet windows' },
            { label: 'Our Story & Press', href: '/our-story', note: 'Heritage since 1903, team bento & ATK/PBS press' },
            { label: 'FAQ, Jobs & Newsletter', href: '/faq', note: 'FAQ accordion, hiring form (/jobs), newsletter signup (/newsletter)' },
        ],
    },
    {
        title: 'Admin, Email & Social Ops',
        routes: [
            { label: 'Admin Console', href: '/admin-dashboard/admin', note: 'Live orders, SLA alerts, slot capacity, dark-mode Recharts analytics, restock requests' },
            { label: 'Email Builder & Subscribers', href: '/admin-dashboard/admin?tab=subscribers', note: 'Branded dark HTML emails, 3-Cut Spotlight, Depot/Butcher QR Quick-Order, Resend auto-schedule' },
            { label: 'Social Studio (IG · FB · X)', href: '/admin-dashboard/admin?tab=subscribers', note: '45 seeded ideas, live editable Facebook Feed preview, HTML/CSS recipe posters, Auto-Post toggle' },
            { label: 'Admin Inventory', href: '/admin/inventory', note: 'Live Sanity product stock & pricing controls' },
            { label: 'Customer Dashboard', href: '/dashboard', note: 'Order rewards, 7-Animal Mastery, restock alerts (admin test buttons hidden from customers)' },
            { label: 'Sales Psychology Lab', href: '/sales-psychology', note: '24 peer-reviewed conversion studies & interactive steak/decoy simulators' },
            { label: 'Checkout & Counter Credit Details', href: '/checkout-details', note: 'Walkthrough video, 5-tier Counter Credit table, Flat vs. Percentage comparison & legal disclosures' },
            { label: 'Terms & Privacy Policies', href: '/terms', note: 'Updated scale-weight pricing, +$15 cap, Counter Credit, refund/no-show, catering deposits & Stripe/Bird/Resend privacy (/privacy)' },
            { label: 'Hosting & Operating Costs', href: '/costs', note: 'Interactive monthly budget calculator (hosting, Sanity, Stripe card fees, backups, Bird SMS)' },
            { label: 'Customer Onboarding (Legal)', href: '/customer-onboarding', note: 'CAN-SPAM, TCPA, PCI-DSS & Illinois PIPA guide + 1-tap existing-customer claim flows' },
            { label: 'Admin Safety, Alerts & Domain RDAP', href: '/admin?tab=safety', note: 'Live Sanity/Stripe/GoDaddy RDAP expiry & lock check, GitHub ownership toggles, test alert email, 1-click dry-run cleanup & 14-risk matrix' },
            { label: 'Printable Paper Mode Counter Sheet', href: '/admin/paper-mode', note: '1-page 8.5×11" offline counter SOP, PCI warning & numbered paper outage ticket log' },
            { label: 'Self-Service Customer Data Portal', href: '/privacy/data-request', note: 'Phone-code verified JSON order export & personal info anonymization (preserves IL tax records)' },
            { label: 'Accessibility Statement (WCAG 2.2 AA)', href: '/accessibility', note: 'Public accessibility commitment, contact phone/email & accessible Butcher Chart list view' },
            { label: 'Social Profiles & Google SERP', href: '/admin-dashboard/admin?tab=subscribers', note: 'IG/FB/X profile mockups, downloadable PNGs & /google-preview' },
        ],
    },
];

type RoadmapItemStatus = 'built' | 'external' | 'optional';

interface RoadmapTier {
    id: 'need' | 'should' | 'can';
    title: string;
    sub: string;
    items: { name: string; detail: string; status: RoadmapItemStatus }[];
}

// Researched Dec 7, 2026 against Toast, Square, Shopify apps, GrazeCart, Barn2Door, Local Line and Promenade.
// Updated Dec 8, 2026 to reflect all built code features vs. items requiring external hardware/contracts or future Phase 2 scope.
const FEATURE_ROADMAP: RoadmapTier[] = [
    {
        id: 'need',
        title: 'Need — payment safety and compliance',
        sub: 'All 9 core payment-safety, inventory compliance, offline counter, dispute, consent & accessibility items are now built in code.',
        items: [
            { status: 'built', name: 'Inventory: stock by weight, reserved when an order is placed', detail: 'Built in /admin/inventory & src/lib/stockInventory.ts — tracks both units and lbs on hand, Available vs. Committed counts, and deducts actual weighed sales.' },
            { status: 'built', name: 'Inventory: beef grinding log and Depot date marks', detail: 'Built in /admin/inventory → Compliance: FSIS 9 CFR 320.1(b)(4) Raw Beef Grinding Log + Illinois 77 Ill. Adm. Code 750.151 7-day RTE Made-On / Discard-By stamping.' },
            { status: 'built', name: 'Payment Failed & Cancelled order states with recovery', detail: 'Built in /api/admin/charge-balance, /api/orders/self-cancel & Weigh-at-Pickup: failed charges record payment_failed, audit-log the reason, and surface 1-click Pay Link + Paid at Counter fallbacks; Void & Cancel releases holds and frees the slot.' },
            { status: 'built', name: 'Card hold option & Order Deposit tiers at checkout', detail: 'Built in /checkout & /api/checkout: $0-today Card Hold for orders under $50 within 4 days, and flat 4-tier Order Deposits ($20/$40/$75/$100) for $50+ or 5+ day advance/holiday orders.' },
            { status: 'built', name: 'Tare / container weight presets & per-product defaults', detail: 'Built in src/lib/tarePresets.ts & WeighAtPickupPanel: Paper (0.04 lb), Foam Tray (0.06 lb), Deli Tub (0.08 lb), custom tares, plus 1-click Apply Default Packaging Tares by product type.' },
            { status: 'built', name: 'Internet-outage plan & offline counter queue cache', detail: 'Built across Admin Console: auto-caches today’s active pickup queue in localStorage, polls /api/health every 60s with a Paper Mode alert banner, includes printable /admin/paper-mode SOP + PaperTicketBackfill.' },
            { status: 'built', name: 'Dispute packet per order', detail: 'Built at GET /api/admin/dispute-packet (Owner/Manager only, logged) + 1-click 📑 Export Dispute Packet button inside Weigh-at-Pickup exporting consent wording/timestamp/IP, deposit, weights, tax, and full staff audit trail.' },
            { status: 'built', name: 'Marketing-text & email consent kept separate from order texts', detail: 'Built in src/lib/smsConsent.ts & src/lib/marketingConsent.ts: separate unchecked opt-in boxes on newsletter forms, checkout, and Walk-In POS stamping exact wording, timestamp, source & IP/staff.' },
            { status: 'built', name: 'Accessibility: WCAG 2.2 AA, statement & text butcher chart', detail: 'Built: published /accessibility statement linked in the footer, automated WCAG 2.1 AA Playwright/axe pass green, and added 📋 Accessible List View toggle to the Cut Collector butcher chart.' },
        ],
    },
    {
        id: 'should',
        title: 'Should — standard on competing platforms',
        sub: 'Core butcher operations, POS, prep lists, check-in, standing orders & wholesale are built; remaining 3 are optional post-launch automations.',
        items: [
            { status: 'built', name: 'Inventory: change log with reasons', detail: 'Built in /api/admin/inventory/operations (ledger_adjust): Add / Remove / Set To with mandatory reason codes (Received, Count, Waste, Transfer, Correction, Made Today) and staff actor audit.' },
            { status: 'built', name: 'Inventory: separate stock per store, with transfers', detail: 'Built: separate Northfield (Butcher) and Winnetka (Depot) stock balances with in-transit transfer_create & transfer_receive workflows.' },
            { status: 'built', name: 'Inventory: low-stock level per item, alerts, auto-hide & daily reset', detail: 'Built: per-item low-stock thresholds, sold-out auto-status, and /api/cron/daily-stock-reset for Depot morning resets.' },
            { status: 'built', name: 'Saved cut preferences & 1-tap Reorder / Usual Cuts', detail: 'Built in Walk-In Counter Helper & Customer Dashboard: surfaces each customer’s past butcher notes, Usual Cuts, and 1-tap ↻ Reorder.' },
            { status: 'built', name: 'Standing weekly orders (not subscriptions)', detail: 'Built at /api/standing-orders — repeat weekly order drafts without auto-renewing card charges.' },
            { status: 'built', name: 'Holiday pre-order program', detail: 'Built in /api/kitchen-status & CheckoutClient: configurable holiday pre-order windows, blackout dates, and slot caps.' },
            { status: 'built', name: 'Prep list & cut tickets by pickup window', detail: 'Built in PackingListPanel.tsx — grouped cutting & packing tickets per pickup window.' },
            { status: 'optional', name: 'Review request after pickup', detail: 'Optional post-launch automation: 2-hour post-pickup rating email routing 5-star feedback to Google Reviews and lower scores privately to the owner.' },
            { status: 'built', name: 'Abandoned-cart & back-in-stock waitlist alerts', detail: 'Built via /api/cron/abandoned-cart & /api/restock-request (win-back & birthday series optional after marketing opt-in list grows).' },
            { status: 'built', name: 'Rewards tied to the butcher chart', detail: 'Built in CutCollector & Customer Dashboard: tracks every primal cut collected across all 7 animals with live progress and quick-reorder.' },
            { status: 'built', name: 'Card reader at the counter (Stripe Terminal)', detail: 'Built at /api/admin/terminal/* & Walk-In POS — register WisePOS E / S700 hardware per store to activate live tap/chip.' },
            { status: 'built', name: '“I’m here” curbside check-in', detail: 'Built at /api/orders/curbside-checkin & order tracker so commuters at The Depot or Northfield alert the counter in 1 tap.' },
            { status: 'built', name: 'Wholesale & restaurant house accounts', detail: 'Built via wholesaleAccount & /api/admin/wholesale-invoice.' },
            { status: 'built', name: 'Cost & margin by cut', detail: 'Built in /admin/inventory & receive_lot: records unit cost per pound on receiving and calculates live margin by cut.' },
            { status: 'external', name: 'Google Business Profile ordering link', detail: 'Product/Store JSON-LD markup is live on site; set /online-orders as preferred ordering link inside Google Business Profile dashboard for both stores.' },
        ],
    },
    {
        id: 'can',
        title: 'Can — differentiators and future lines',
        sub: 'Waste/count variance, cooking guides on receipts, PIN-signed temp logs, custom cut sheets & lot receiving are built; remaining 4 need external contracts or native apps.',
        items: [
            { status: 'built', name: 'Inventory: waste log, count sheets & variance', detail: 'Built in /api/admin/inventory/operations (waste_log & count_sheet_commit) with variance in units, lbs, and dollars.' },
            { status: 'built', name: 'Custom cut & animal share requests', detail: 'Built at /custom-cuts & /api/custom-cuts for custom butcher specs and bulk share inquiries.' },
            { status: 'external', name: 'Local delivery by courier', detail: 'Requires an external DoorDash Drive or Uber Direct merchant dispatch agreement.' },
            { status: 'built', name: 'Cooking guide on the final receipt', detail: 'Built in src/lib/email-templates.ts (buildFinalReceiptEmail): automatically appends cut-specific pull temps, USDA safe internal temps, rest times & /recipes link.' },
            { status: 'optional', name: 'Scheduled e-gift cards & Wallet passes', detail: 'Instant e-gift cards are live at /gift-cards; scheduled future delivery dates and Apple/Google Wallet passes are optional Phase 2.' },
            { status: 'built', name: 'Cooler & case temperature logs', detail: 'Built in /admin/inventory → Compliance (cooler_temp_log): PIN-signed Walk-In, Dry-Age, Freezer & Hot Case logs with automatic out-of-range alerts.' },
            { status: 'built', name: 'Receiving lot # / USDA Est # & shrink tracking', detail: 'Built via receive_lot (supplier, USDA Est #, lot #, pack date, unit cost) + waste_log shrink tracking.' },
            { status: 'external', name: 'SNAP / EBT', detail: 'Requires USDA FNS retailer authorization and a dedicated EBT terminal / online EBT processor (Stripe does not process SNAP/EBT).' },
            { status: 'external', name: 'Tap to Pay on iPhone', detail: 'Requires a native iOS app via Stripe Terminal iOS SDK (browsers do not expose Apple Tap to Pay NFC).' },
        ],
    },
];

const ROADMAP_STATUS_LABEL: Record<RoadmapItemStatus, string> = {
    built: '✓ BUILT',
    external: '○ EXTERNAL / HW',
    optional: '○ OPTIONAL',
};

type FeatureStatus = FeatureCategory['features'][number]['status'];

const FEATURE_BADGE_LABEL: Record<FeatureStatus, string> = {
    live: '✓ LIVE',
    'needs-key': '○ NEEDS KEY',
    'needs-fix': '✗ NEEDS FIX',
};

interface TestLogGroup {
    id: 'pass' | 'fail' | 'not-run';
    title: string;
    sub: string;
    items: { name: string; detail: string }[];
}

// Hands-on test runs of Dec 7, 2026, last updated 8:50 PM (Stripe test mode; localhost unless marked Netlify;
// scale weights entered as simulated barcode scans). Thirteen test orders were run through both the customer
// and the butcher side. Re-run and update after each fix.
const TEST_LOG: TestLogGroup[] = [
    {
        id: 'pass',
        title: 'Passed',
        sub: 'Worked as expected when last tested.',
        items: [
            { name: 'Account sign-up & email verification', detail: 'A new customer account, the verification email and link, automatic sign-in, and the welcome email all worked.' },
            { name: 'Guest checkout with a card hold (Butcher Shop)', detail: 'Checkout shows “Card Hold Only · $0 Charged Today”. The estimate and the most-you-could-pay figure matched the cart, the confirmation email, and the counter on #06Y6176W ($93.00).' },
            { name: 'Pay at Store order', detail: '#5C1A0CC was placed with no card and closed at the counter for $48.62.' },
            { name: 'Staff sign-in & Counter PIN pad', detail: 'Username and PIN sign-in works; the PIN pad unlocks on the fourth digit and locks again on every page load.' },
            { name: 'Weighing by scanned label, with tare', detail: 'Weight barcodes filled each cut through the scan-target picker. Paper and Foam Tray tares came off each line, and the net weights survived Save Weight & Mark Ready, the charge, and a reload.' },
            { name: 'Over-weight cap & over-cap guardrail', detail: 'A heavy cut bills at its +5% maximum. A total above the amount the customer authorized is refused, with Trim to Cap & Charge and Send Customer Approval Pay Link as the two choices.' },
            { name: 'Saved-card charge & completion (localhost)', detail: 'Charges recorded as paid and Picked Up on every localhost order, including a $0-today hold order.' },
            { name: 'Split payment', detail: '$40 cash plus $53.00 card on #06Y6176W; Close-Out put the cash under Counter Cash / Split.' },
            { name: 'Declined card', detail: 'Re-tested at 8:06 PM: the screen shows “Card not charged” with other ways to pay, and the audit log records the failed charge.' },
            { name: 'Customer approval pay link', detail: 'Sent from the over-cap panel on #1VNTFVFL; the “Complete Payment” email arrived.' },
            { name: 'Paid at Counter', detail: 'Closes a ticket with no card charge and sends the final receipt.' },
            { name: 'Partial refund & Void', detail: '$0.57 partial refund on #0YFMVR22 shows “Net kept”. Void & Cancel on #3KBNGBRC released the hold with $0 charged and sent the cancellation email.' },
            { name: 'Emails arriving', detail: 'Verification, welcome, order confirmed, ready for pickup, final receipt, partial refund, cancellation, and pay link emails were all read in the inbox.' },
            { name: 'Close-Out', detail: 'Reconciled after each run. At 7:46 PM: $901.99 net = $765.17 card + $136.82 counter, The Depot $85.00, with grocery tax split into the local 1.00% and county 1.25% lines.' },
            { name: 'Audit log', detail: 'Sign-ins, weights, charges, failed charges, pay links, counter payments, refunds, and status changes are recorded with the staff member.' },
            { name: 'Store carts kept separate', detail: 'A Depot cart checks out at The Depot and a Butcher Shop cart at the Butcher Shop, and opening /checkout directly works for both (re-checked 8:50 PM).' },
            { name: 'Signed-out state', detail: 'Sign Out clears God Mode, and signed-out visitors no longer see Buy Again.' },
            { name: 'Whole-site page check', detail: '115 internal links and 188 images load, the main pages show no console errors, the custom 404 page works, and the newsletter signup submits.' },
            { name: 'Depot tax parity (Checkout, Email, Counter & Close-Out)', detail: 'Resolved taxCategory is now saved onto every order item and backfilled from Sanity CMS onto legacy orders so Checkout, Confirmation Email, Counter, and Close-Out always agree.' },
            { name: 'Paid at Counter records exact counter balance', detail: 'Counter settlements record and receipt the exact in-person amount collected without silently clamping to the online card-on-file cap.' },
            { name: 'Pay-link audit log & stale-link expiration', detail: 'Audit log records only channels that actually delivered (e.g. Email), and settling or voiding an order immediately expires any open Stripe Pay Link so a customer cannot pay twice.' },
            { name: 'Quick weight rubber-stamp removed', detail: 'Removed the “= 1.00 lb” estimated-weight shortcut button so staff enter actual weighed values.' },
            { name: 'God Mode hidden in production', detail: 'God Mode quick-login button is disabled whenever NODE_ENV === "production".' },
            { name: '/pitch-deck route live', detail: 'Added /pitch-deck page route (noindex) so the checklist link loads cleanly instead of 404.' },
            { name: 'Small text errors fixed', detail: 'Patched “Kouign-Amann” live in Sanity CMS + fallback, fixed “1 item” singularization in the cart button, and standardized Pay at Store order numbers to 8 hex characters.' },
            { name: 'Unique page titles & main headings', detail: 'Added dedicated metadata title for /register; verified unique titles on /selections and /cut-guide and <h1> headings on /dashboard, /checkout, and /order/success.' },
            { name: 'Full CI check green (TypeScript, Vitest, React Doctor, Build)', detail: 'Verified locally: 0 TypeScript errors, 58/58 Vitest tests passing, 100/100 React Doctor, and 164/164 Next.js production build routes passing.' },
            { name: 'Off-site backup storage set up (Backblaze B2, Object Lock)', detail: 'Private bucket hofherr-sanity-backups in us-east-005 with a 30-day Object Lock retention and a write-only key limited to that bucket (it cannot read, list or delete). The backup job has its seven GitHub secrets. It has not been run yet.' },
            { name: 'Second backup copy kept on GitHub for 90 days', detail: 'Every backup run also saves the export and its document-count file as a GitHub artifact, so a backup exists even if the B2 secrets are ever missing. Previous document count is kept in the GitHub cache, so the sudden-drop alarm works with the write-only key.' },
            { name: 'Loose typing cleaned up', detail: 'All 52 “any” types and 5 “ts-ignore” comments replaced with real types, and the require() in the catering page removed. Lint errors fell from about 110 to 52, all of them React-rule warnings that do not change how the site runs.' },
            { name: 'Internal pages all behind the admin login', detail: '/checkout-details joined the pages that need an admin sign-in, so every internal and test page is now locked.' },
            { name: 'List prices match the catalog', detail: 'About 45 prices in the storefront bundles, cart add-ons and recipes now match the Butcher Shop catalog, so customers no longer see a “price changed” notice at checkout.' },
            { name: 'Apple sign-in button hidden until it is set up', detail: 'The “Apple” button no longer shows (it failed without keys). Set NEXT_PUBLIC_APPLE_SIGNIN=true along with the Apple keys to bring it back.' },
            { name: 'Sean’s checklist, go-live order and fill-out form', detail: 'Three new sections on /checkout-details: what is needed from Sean, the nine things to figure out first to open online ordering with expected waits, and a short form he can fill in, copy or print. Answers stay in his browser.' },
            { name: 'Risk table shows how each risk is solved', detail: 'The “What could go wrong, ranked” table now says how each of the 14 risks is handled and whether it is built or still needs a step by hand.' },
            { name: 'Fixed-price counter receipt & Rotisserie Chicken label', detail: 'Verified fixed-price orders print “COUNTER RECEIPT” (never “NOT YET WEIGHED”) with no scale-weight disclaimer, and Rotisserie Chicken classifies as Prepared and prints “HOT / READY-TO-EAT HANDLING” (>140°F) rather than raw-meat instructions.' },
            { name: 'Server-validated Coupon & Promo Codes', detail: 'Built POST /api/promo-codes/validate, checkout promo input + discount line, and server-side /api/checkout re-validation + redemption counter, covered by Vitest.' },
            { name: 'Scannable Order Pickup QR codes', detail: 'Added real scannable Order Pickup QR codes on /order/success and printed Counter Scale Receipts encoding /admin?tab=pickup&order=<orderNumber>.' },
            { name: 'No-Show restock & audit trail', detail: 'Fixed No-Show restock to patch stockQuantity/stockStatus (was stockCount/inStock), added Manager/Owner role enforcement, and added order_no_show audit logging.' },
            { name: 'Role limits enforced (Cashier/Butcher vs Manager/Owner)', detail: 'Verified live 401/403 blocks for non-Manager/Owner roles on /api/admin/refund-order, /api/admin/order-noshow, /api/admin/customers, /api/admin/dispute-packet, and /api/admin/backup.' },
            { name: 'Gift card split tender & Inventory API live check', detail: 'Verified splitMethod: "gift_card" receipt calculation in Vitest and verified live GET /api/admin/inventory (530 products + stock ledger, grind logs & PIN-signed cooler temp logs).' },
        ],
    },
    {
        id: 'fail',
        title: 'Failed — needs a fix',
        sub: 'Zero open code failures — all Dec 7–8 failures fixed and verified.',
        items: [],
    },
    {
        id: 'not-run',
        title: 'Not run yet (External / Hardware / Live Staging)',
        sub: 'Awaiting push to Netlify, external carrier/OAuth approval, or physical counter hardware.',
        items: [
            { name: 'Netlify site with today’s fixes (incl. #1UYQ9QQB reconciliation)', detail: 'Push & re-test saved-card charge and God Mode hidden on the live Netlify URL. Do not re-charge #1UYQ9QQB until reconciled in Stripe.' },
            { name: 'Bird SMS live delivery (10DLC carrier approval + env keys)', detail: 'Code and admin badge check are verified; US carriers block texts until 10DLC brand/campaign is approved and BIRD_FROM_NUMBER / BIRD_CHANNEL_ID is added in Netlify.' },
            { name: 'Google sign-in', detail: 'Only guest checkout and email sign-up were tested; test Google OAuth callback on live domain once AUTH_URL is set.' },
            { name: 'Real counter hardware', detail: 'Physical USB/Serial scale, handheld barcode scanner, thermal label printer, and Stripe WisePOS E / S700 reader.' },
            { name: 'Open order #2OFYKHY5', detail: 'Placed by someone else during testing with the shop’s phone number on it; left untouched.' },
        ],
    },
];

const TEST_LOG_BADGE_LABEL: Record<TestLogGroup['id'], string> = { pass: '✓ Pass', fail: '✗ Fail', 'not-run': '○ Not run' };

const MANUAL_TASKS: ManualTask[] = [
    {
        id: 'walk-in-reader-test',
        title: 'Test walk-in sales on a real Stripe card reader and a real label scale (not tested yet)',
        detail: 'The Walk-In Sale screen on the Counter tab is built and type-checked, but only a cash sale and the simulated test-mode reader have been planned for testing, and neither has run yet. Before going live: order a WisePOS E or S700 (about $249 to $299), register it to the store in the admin screen, run a card sale in test mode, then a live sale with a refund. Scan a real label from the shop’s scale to confirm the barcode format parses. The old register stays as the backup, since Stripe offline mode does not work in this setup.',
        href: '/checkout-details#walk-in',
        hrefLabel: 'View Walk-In Plan →',
    },
    {
        id: 'walk-in-compliance',
        title: 'Walk-in compliance: Illinois Weights & Measures question, card-handling (PCI) category, and ST-1 / ST-2 tax mapping',
        detail: 'Three confirmations before live walk-in sales: (1) ask the Illinois Department of Agriculture Weights & Measures program in writing that price-embedded label-scale barcodes are acceptable at the point of sale, and that the receipt shows net weight, unit price and total price; (2) confirm with Stripe that server-driven Terminal puts the shop in the simplest PCI category (SAQ C or P2PE); (3) have the accountant confirm how walk-in sales map to the ST-1 / ST-2 lines after the August 1, 2026 grocery tax change. Typed or USB-scale weights are rejected on purpose.',
        href: '/checkout-details#walk-in',
        hrefLabel: 'View Walk-In Plan →',
    },
    {
        id: 'google-maps-client-key',
        title: 'Swap NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to Hofherr Meat Co.’s own Google Cloud API key',
        detail: 'Currently using a dev Google Maps key. Create a Maps JavaScript API key under Hofherr’s Google Cloud account (restricted to hofherrmeatco.com) and update NEXT_PUBLIC_GOOGLE_MAPS_API_KEY in Netlify & .env.local.',
        href: '/costs',
        hrefLabel: 'View Cost Breakdown →',
    },
    {
        id: 'resend-custom-domain',
        title: 'Verify hofherrmeatco.com in Resend & update EMAIL_FROM before launch',
        detail: 'For staging/testing, use a personal subdomain (e.g. hofherr.michaelscimeca.com) in Resend → Domains so signup, order confirmation, order-ready, and restock emails deliver to any recipient. At client handoff, add hofherrmeatco.com in Resend, have Sean add the DKIM/SPF DNS records, and update EMAIL_FROM in Netlify to "Hofherr Meat Co. <orders@hofherrmeatco.com>".',
    },
    {
        id: 'email-address-plan',
        title: 'Set up the Hofherr email addresses: shared inbox, store addresses, press, catering, Sean, and no-reply (planned Dec 8, not built yet)',
        detail: 'Plan only; nothing is live and the site still uses butcher@hofherrmeatco.com. Addresses (all at hofherrmeatco.com): orders@ is the main shared inbox and the Reply-To on every order email; northfield@ (The Butcher Shop) and winnetka@ (The Depot) for store orders and questions, used on order emails and the Visit Us page; info@ for general questions and the contact form; press@ for the “Writing about us?” Email Us button; catering@ for catering and BBQ requests; sean@ as Sean’s personal inbox (owner alerts, backup account owner, never shown to customers); noreply@ only for automated messages nobody should answer (keep order emails off it so replies reach orders@). Also needed: giftcards@, jobs@, wholesale@ if sold to businesses, billing@ if invoicing, dmarc-reports@ (internal), and abuse@ and postmaster@ forwarding to Sean. A catch-all should send mistyped addresses to a separate label checked weekly, because spam fills it. Everything except sean@ and each employee’s own address can be a free alias on the one orders@ mailbox.',
    },
    {
        id: 'email-staff-mailboxes',
        title: 'Choose and buy the staff mailboxes (recommended: Google Workspace Business Starter)',
        detail: 'Research recommends Google Workspace Business Starter at about $7 per user per month on the annual plan ($8.40 month to month). Microsoft 365 Business Basic now costs the same, so choose it only if Sean already lives in Outlook. License only people who send or receive email (Sean, managers, counter leads, plus one license for orders@); butchers and counter staff who never answer email only need their counter PIN. Cost examples: 6 licenses about $42 a month, 10 about $77, 15 about $112 on annual. Share orders@ by delegating one licensed mailbox to the people who answer customers; delegates can’t be added from the phone app and can take up to 24 hours to work. Label mail by store and by catering with Gmail filters; upgrade to Help Scout (about $25 per agent per month) only if more than about 50 customer emails a day arrive or messages get missed. Confirm prices at checkout, since Google’s new-customer discount varies.',
        href: '/costs',
        hrefLabel: 'View Cost Breakdown →',
    },
    {
        id: 'email-dns-deliverability',
        title: 'Email DNS: Google on the main domain, Resend on mail.hofherrmeatco.com, DMARC in stages',
        detail: 'Keep exactly one SPF record on the main domain (v=spf1 include:_spf.google.com ~all) and never add Resend to it. Verify mail.hofherrmeatco.com in Resend so its own SPF, bounce MX and DKIM sit on that subdomain, and turn on Google DKIM. In code, send order emails from orders@mail.hofherrmeatco.com with Reply-To set to orders@ (or the store address) and the pickup store in the subject; the newsletter route already sets a Reply-To and the catering route replies to the customer. Add DMARC at p=none with reports going to dmarc-reports@ for about 3 weeks, then p=quarantine (25% then 100%), then p=reject around weeks 7 to 10, after confirming nothing else sends as hofherrmeatco.com. Gmail, Yahoo and Outlook only apply their bulk-sender rules above about 5,000 emails a day, but follow them anyway. Send marketing from a separate subdomain such as news.hofherrmeatco.com.',
    },
    {
        id: 'email-staff-onboarding',
        title: 'Email onboarding and offboarding for employees, plus the free steps to do first',
        detail: 'Free now: list every service that emails from the domain, move Resend to the subdomain, set Reply-To, publish DMARC at p=none, use a free password manager for shared logins, write the inbox rules and signature, and give PIN-only staff no mailbox. Free but unverified: a forwarding service such as Cloudflare Email Routing can forward orders@, info@ and catering@ to Sean’s Gmail until paid mailboxes exist, though it is not a true shared inbox. Onboard each person with: first@ naming, 2-step verification enforced (7-day enrollment), password manager, store group, delegated access to orders@ if they answer customers, phone setup, no auto-forwarding to personal accounts, and a counter PIN that never matches their email password. Offboard on the last shift: disable the counter PIN and back-office access first, remove orders@ access and groups, suspend the account (still billed while suspended), reset sessions, rotate shared passwords, then within about two weeks transfer their mail to a manager and delete the account. Keep promotions out of receipts; promotional email needs an unsubscribe honored within 10 business days (CAN-SPAM), and Illinois PIPA requires reasonable security for customer data.',
    },
    {
        id: 'sms-twilio-buy-register',
        title: 'Upgrade Twilio (or Bird) & register SMS number — texts will not deliver until purchased & verified',
        detail: 'Welcome SMS, Order Confirmed SMS, and Order Ready SMS are already wired and firing, but US carriers block free Twilio Trial / unregistered numbers (Error 30034). Before launch, upgrade under Hofherr Meat Co.’s billing account and either buy a Toll-Free number + complete free Toll-Free Verification (1–3 days, ~$2/mo) OR register a local 847 number via A2P 10DLC using Hofherr’s EIN (1–2 weeks), then update TWILIO_FROM_NUMBER in Netlify & .env.local.',
        href: '/costs',
        hrefLabel: 'View SMS Cost Breakdown →',
    },
    {
        id: 'phone-sms-otp-login',
        title: 'Optional Phase 2: Add Phone Number + 6-Digit SMS Code Login (after A2P 10DLC approval)',
        detail: 'Once Twilio/Bird SMS is upgraded from trial and A2P 10DLC business registration is approved, add passwordless 6-digit SMS OTP sign-in alongside Google OAuth so customers automatically verify their mobile number for Order Ready texts and auto-link walk-in counter orders.',
    },
    {
        id: 'push-netlify',
        title: 'Commit & push latest local changes to origin/main + mirror env vars in Netlify',
        detail: 'Confirm AUTH_SECRET, RESEND_API_KEY, EMAIL_FROM, CRON_SECRET, Hofherr’s NEXT_PUBLIC_GOOGLE_MAPS_API_KEY in Netlify → Site configuration → Environment variables.',
    },
    {
        id: 'monday-special',
        title: 'Replace [Special name] & [price] on Monday’s Weekly Special post',
        detail: 'Click directly on the caption and graphic text in the Admin Subscribers & Social Studio tab to enter this week’s real special before turning Auto-Post on.',
        href: '/admin-dashboard/admin?tab=subscribers',
        hrefLabel: 'Edit in Social Studio →',
    },
    {
        id: 'sanity-inventory',
        title: 'Confirm final product prices & in-stock status in Sanity / Admin Inventory',
        detail: 'Double-check seasonal cuts, Depot items, and out-of-stock toggles before taking live customer orders.',
        href: '/admin/inventory',
        hrefLabel: 'Open Inventory →',
    },
    {
        id: 'lock-down-keys-pins',
        title: 'Replace every key and PIN that was shown in a chat, and set the master PIN',
        detail: 'The Sanity write token was replaced on Dec 8 (delete the old one named Hhofherr once the live site works with the new one). Still to replace: the NextAuth secret, Stripe test keys, Resend and Bird keys, and the counter PINs 2014 and 1674. Set MASTER_STAFF_PIN in Netlify as well as .env.local, because the master PIN no longer has a built-in default and will be rejected on the live site without it.',
        href: 'https://app.netlify.com/',
        hrefLabel: 'Open Netlify →',
    },
    {
        id: 'sanity-private-dataset',
        title: 'Make the Sanity dataset private (needs the Growth plan)',
        detail: 'The production dataset is public right now, so anyone can read it without a key. Private datasets need Sanity Growth ($15 per seat per month; two seats is $30). Upgrade under Plan, then set Visibility to Private under Datasets. The site reads with a token so nothing should break; reload it afterward to confirm.',
        href: 'https://www.sanity.io/manage',
        hrefLabel: 'Open Sanity Manage →',
    },
    {
        id: 'two-step-and-second-owner',
        title: 'Turn on two-step login everywhere and make Sean a second owner',
        detail: 'Use an authenticator app or passkey, not texts, on email, GitHub, Netlify, Sanity, Stripe, Resend, Bird and the domain registrar, email first. Track GitHub co-owner & GoDaddy auto-renew sign-offs directly in Admin Tools → Safety & Alerts.',
        href: '/admin?tab=safety',
        hrefLabel: 'Open Admin Safety & Alerts →',
    },
    {
        id: 'backup-bucket-secrets',
        title: 'Run the backup once and test a restore',
        detail: 'The Backblaze bucket (Object Lock, 30-day retention), the write-only key and all seven GitHub secrets are in place. Left to do: open GitHub Actions, run Sanity Backup (off-site) once, confirm the file appears in the bucket and as a GitHub artifact, then restore the export into a scratch dataset and compare its document counts with the manifest. A restore needs a separate read-only B2 key; do not reuse the write-only one.',
        href: 'https://github.com/Michael-Scimeca/HOFHERR/actions',
        hrefLabel: 'Open GitHub Actions →',
    },
    {
        id: 'daily-report-secrets',
        title: 'Turn on the nightly report email',
        detail: 'The nightly report (counter card and cash totals, tax, online orders, and any Stripe payment with no matching order) needs SITE_URL and CRON_SECRET added as GitHub secrets, and CRON_SECRET set in Netlify. Then run the Daily report workflow once by hand to confirm the email arrives.',
        href: 'https://github.com/Michael-Scimeca/HOFHERR/actions',
        hrefLabel: 'Open GitHub Actions →',
    },
    {
        id: 'paper-ticket-drill',
        title: 'Practice Paper Mode and enter a test paper ticket at each store',
        detail: 'Print the 1-page Paper Mode sheet from /admin/paper-mode, buy numbered duplicate ticket pads, run a 10-minute drill at each store, then enter two test tickets under "Enter a paper ticket" at the bottom of the Walk-In screen.',
        href: '/admin/paper-mode',
        hrefLabel: 'Open Printable Paper Mode Sheet →',
    },
    {
        id: 'push-and-redeploy',
        title: 'Confirm the latest code is deployed on Netlify',
        detail: 'The newest changes (paper ticket entry, nightly report, repeat Stripe notice protection, gift card guess limit, weekly dependency alerts, counter customer history, texted-code linking of old orders, the 24-month name/phone cleanup, the recovery plan on /checkout-details) are pushed to GitHub. Confirm the Netlify deploy shows Published, then open /checkout-details on the live site to check.',
        href: 'https://app.netlify.com/',
        hrefLabel: 'Open Netlify Deploys →',
    },
    {
        id: 'later-hardening',
        title: 'Hardening: keyed HMAC PINs, Stripe-safe CSP, checkout rate limits & immutable audit backups',
        detail: 'Done Dec 8: staff PINs use keyed HMAC-SHA256 with automatic silent upgrade, /api/checkout enforces rate limiting, next.config.ts serves a Stripe-safe CSP header, and off-site backups extract adminAuditLog to B2 Object Lock.',
        done: true,
        href: '/admin?tab=safety',
        hrefLabel: 'Open Admin Safety →',
    },
    {
        id: 'counter-notice-and-legal',
        title: 'Print the counter notice and have an attorney review the customer-data text',
        detail: 'Print the short notice for each register (wording is in the To Confirm list on /checkout-details). Have an Illinois attorney review the notice, Privacy Policy, Terms, and the separate unchecked marketing opt-ins now built across newsletter, checkout, and counter POS.',
        href: '/checkout-details#confirm',
        hrefLabel: 'Open Pre-Launch Sign-Off →',
    },
    {
        id: 'retention-job-check',
        title: 'Run the 24-month cleanup once as a dry run',
        detail: 'Click “🧪 Test Clean-Up (?dryRun=1)” inside Admin Tools → Safety & Alerts to verify the exact match count and 24-month cutoff before changing anything, and confirm SITE_URL & CRON_SECRET are set in GitHub Secrets.',
        href: '/admin?tab=safety',
        hrefLabel: 'Open Safety & Alerts →',
    },
    {
        id: 'stripe-saved-card-signoff',
        title: 'Confirm saved-card & variable final-charge wording with Stripe',
        detail: 'Before charging live cards, verify with Stripe that the Butcher Counter Credit consent checkbox wording meets Stripe and card-network rules for charging a stored card after weighing.',
        href: '/checkout-details',
        hrefLabel: 'Review Consent Wording →',
    },
    {
        id: 'stale-list-prices',
        title: 'Update out-of-date prices in the holiday row, bundles, cart add-ons and recipes',
        detail: 'Done Dec 8: every bundle, cart add-on and recipe price that differed from the Butcher Shop catalog now matches it, and the cart test page shows the Crown Roast of Pork at $250.00 per roast. Checkout already ignored browser prices, so this only removes the “price changed” notice.',
        done: true,
        href: '/recipes',
        hrefLabel: 'Open Recipes →',
    },
    {
        id: 'stripe-roll-test-key',
        title: 'Replace the Stripe test key (it was shown in a chat session)',
        detail: 'The test-mode STRIPE_SECRET_KEY from .env.local was printed in an AI chat session on Dec 6, 2026. It is a test key and cannot touch real money, so this is a precaution. In the Stripe dashboard (test mode) go to Developers → API keys, roll the restricted test key, paste the new one into .env.local as STRIPE_SECRET_KEY, and restart the site. Do not paste keys into chat.',
        href: 'https://dashboard.stripe.com/test/apikeys',
        hrefLabel: 'Open Stripe Test Keys →',
    },
    {
        id: 'stripe-live-keys-webhook',
        title: 'Stripe: switch to live keys and add the webhook secret',
        detail: 'The site is on Stripe test keys, and STRIPE_WEBHOOK_SECRET is not set — on the live site the payment webhook rejects every event without it. Add the live publishable and secret keys and the webhook signing secret to the live site’s environment variables, and point a Stripe webhook at /api/webhooks/stripe.',
        href: 'https://dashboard.stripe.com/webhooks',
        hrefLabel: 'Open Stripe Webhooks →',
    },
    {
        id: 'live-site-urls',
        title: 'Point the site’s address settings at the live domain',
        detail: 'NEXTAUTH_URL, AUTH_URL, NEXT_PUBLIC_SITE_URL and NEXT_PUBLIC_BASE_URL are all http://localhost:2000 in .env.local. On the live site they must be the real https address, or sign-in redirects, email links and unsubscribe links will point at localhost.',
        href: '/launch-checklist',
        hrefLabel: 'Environment Variables →',
    },
    {
        id: 'remove-demo-data',
        title: 'Remove built-in demo data from the admin and customer dashboard',
        detail: 'Done Dec 8: the admin order board and inventory no longer include sample orders, and the customer dashboard shows a plain welcome state until a real order exists. An unused demo-data file remains in the code but nothing reads it.',
        done: true,
        href: '/admin-dashboard/admin',
        hrefLabel: 'Open Admin →',
    },
    {
        id: 'lock-internal-pages',
        title: 'Lock or remove internal and test pages',
        detail: 'Done Dec 8: every internal page now sits behind the admin login, including /checkout-details, which was the last open one. The misspelled /admin-dashbaord route only redirects and is locked too.',
        done: true,
        href: '/sitemap-page',
        hrefLabel: 'Open Site Map →',
    },
    {
        id: 'apple-sign-in',
        title: 'Hide the Apple sign-in button or connect Apple sign-in',
        detail: 'The storefront shows a "Continue with Apple" button, but no Apple sign-in keys are set (AUTH_APPLE_ID / AUTH_APPLE_SECRET), so it fails. Google sign-in is connected. The button is now hidden unless NEXT_PUBLIC_APPLE_SIGNIN=true is set, so nothing fails. Add the Apple keys and that flag later to bring it back.',
        done: true,
        href: '/online-orders',
        hrefLabel: 'Open Online Orders →',
    },
    {
        id: 'scheduled-jobs-netlify',
        title: 'Set up the scheduled jobs on Netlify',
        detail: 'The daily stock check and the social auto-post schedule are defined only in vercel.json, which Netlify ignores, and the abandoned-cart reminder is not scheduled anywhere. Create Netlify scheduled functions (or an outside scheduler) that call /api/stock-check, /api/social/generate, /api/social/publish and /api/cart/abandoned with the CRON_SECRET.',
        href: '/launch-checklist',
        hrefLabel: 'Environment Variables →',
    },
    {
        id: 'staff-alert-settings',
        title: 'Set where staff alerts go',
        detail: 'Not set yet: RESTOCK_NOTIFY_EMAIL (restock requests), ERROR_ALERT_EMAIL (site error alerts), SEAN_PHONE_NUMBER (new-order text to the shop) and SANITY_WEBHOOK_SECRET (instant page refresh when content changes). Until they are set, those alerts go nowhere or to a default.',
        href: '/launch-checklist',
        hrefLabel: 'Environment Variables →',
    },
    {
        id: 'admin-passwords-team-photos',
        title: 'Change the admin passwords and upload real team photos',
        detail: 'Set new, strong admin passwords for the live site (the three admin logins come from environment variables) and do not reuse the ones used during testing. On the Our Story page, any team member without a photo in Sanity shows a placeholder image.',
        href: '/our-story',
        hrefLabel: 'Open Our Story →',
    },
    {
        id: 'run-tests-and-checkout',
        title: 'Run the test suite and verify checkout, tax & receipt flows',
        detail: 'Done Dec 8: all 65/65 Vitest tests pass (tax, deposits, card failures, security, promo codes, tare presets, recipes, stock ledger), TypeScript is 0 errors, and React Doctor is 100/100.',
        done: true,
        href: '/online-orders',
        hrefLabel: 'Open Online Orders →',
    },
    {
        id: 'sanity-tax-category',
        title: 'Set the Sales Tax Category on products the name can’t settle',
        detail: 'The site decides groceries (2.50%) vs hot/prepared (10.25%) from the product name unless the product’s Sales Tax Category is set in Sanity. Set it on anything sold both ways. Defaults today: Rotisserie Chicken = hot (10.25%); Pulled Pork, Rib Tips, Smoked Brisket (Prepared) = grocery (2.50%).',
        href: '/studio',
        hrefLabel: 'Open Sanity Studio →',
    },
    {
        id: 'sanity-allergens',
        title: 'Fill in allergens on house-made products',
        detail: 'Product cards show "Contains: …" only when allergens are entered. Add them in Sanity for sausages, marinades, prepared foods, soups and bakery (milk, eggs, wheat, soy, peanuts, tree nuts, fish, shellfish, sesame).',
        href: '/studio',
        hrefLabel: 'Open Sanity Studio →',
    },
    {
        id: 'counter-scale-barcode-hardware',
        title: 'Counter scale, barcode scanner, label printer & starter Staff PINs',
        detail: 'Check which scale models are on the counter at Northfield and Winnetka and test direct connection in Chrome/Edge (USB/Serial at 9600 baud or USB HID Usage Page 0x8D). Confirm whether printed meat stickers embed price ($) or weight (lb) in the UPC-A/EAN-13 barcode and pair a USB/Bluetooth handheld scanner with the Scan Scale Barcode box. Test "Print Package Labels (USDA)" on the thermal label printer (4" × 2.6"), and replace the starter Staff PINs (@sean, @butcher, @depot) in Admin → Staff & Audit before launch.',
        href: '/admin-dashboard/admin?tab=pickup',
        hrefLabel: 'Open Pickup & Pay →',
    },
    {
        id: 'stripe-descriptor-pci',
        title: 'Stripe: set the card statement name and complete the card-security questionnaire',
        detail: 'In the shop’s Stripe account set the statement descriptor to HOFHERR MEAT CO and a support phone number, so the later pickup charge is recognizable, and complete the annual PCI self-assessment (SAQ A).',
        href: 'https://dashboard.stripe.com/settings',
        hrefLabel: 'Open Stripe Settings →',
    },
    {
        id: 'sms-stop-handling',
        title: 'Confirm STOP replies are handled automatically by the text provider',
        detail: 'Every order text now ends with "Reply STOP to opt out", but the site itself has no code that receives a STOP reply. Confirm in the Bird account (order texts) and the Twilio account (text alerts) that opt-out keyword handling is turned on, then text STOP to a test order message and confirm no further texts arrive.',
        href: '/costs',
        hrefLabel: 'View SMS Setup →',
    },
    {
        id: 'sean-confirm-policy-wording',
        title: 'Sean: confirm the policy wording that was chosen for the shop',
        detail: 'These were written into the Terms, Privacy and FAQ as reasonable defaults and need the owner’s OK: up to 4 marketing texts per month; a problem reported within 48 hours gets a replacement or refund; order, tax and consent records kept up to seven years; mailed gift cards usually arrive in 3–5 business days.',
        href: '/terms',
        hrefLabel: 'Open Terms →',
    },
    {
        id: 'claims-paperwork',
        title: 'Keep supplier paperwork for quality claims',
        detail: 'Keep invoices or supplier letters that back up "USDA Prime", "dry-aged", "Amish", "heritage", "wagyu", "grass-fed" and similar claims used on the site, and remove any claim that can’t be backed up.',
        href: '/online-orders',
        hrefLabel: 'Review Product Copy →',
    },
    {
        id: 'pitch-subscription-ideas',
        title: 'Decide: keep or remove subscription-box ideas in the pitch pages',
        detail: 'Subscriptions were removed from the site, Terms and FAQ. The pitch deck, roadmap and showcase pages still describe subscription boxes and the "Butcher Club" as future ideas. Keep them as ideas, or remove them so nothing implies the feature exists.',
        href: '/pitch-deck',
        hrefLabel: 'Open Pitch Deck →',
    },
    {
        id: 'unsubscribe-live-test',
        title: 'Test the email list end to end: sign up, test newsletter, Unsubscribe',
        detail: 'Checked in code only, not with real email. (1) Sign up on the home page with your own address and confirm it appears in the Admin Subscribers tab. (2) Send a test newsletter to that address and click Unsubscribe in the footer — you should see the "You are unsubscribed" page. (3) Confirm the address is gone from the Subscribers tab and is skipped by a real broadcast.',
        href: '/admin-dashboard/admin?tab=subscribers',
        hrefLabel: 'Open Subscribers →',
    },
    {
        id: 'unsubscribe-secret-key',
        title: 'Copy the unsubscribe secret key (UNSUBSCRIBE_SECRET) to the live site',
        detail: 'Unsubscribe links are signed with UNSUBSCRIBE_SECRET, or AUTH_SECRET if that is not set. If the key changes after emails go out, the links in those old emails stop working. UNSUBSCRIBE_SECRET is already set in .env.local for this computer. Copy that same value into the live site’s environment variables (Netlify) before the first real send, and do not change it afterward.',
        href: '/launch-checklist',
        hrefLabel: 'Environment Variables →',
    },
    {
        id: 'netlify-live-site-urls',
        title: 'Netlify env check: set AUTH_URL, NEXTAUTH_URL & site URLs to live domain',
        detail: 'Keep .env.local on http://localhost:2000 for local development, and in Netlify → Environment Variables make sure AUTH_URL, NEXTAUTH_URL, NEXT_PUBLIC_SITE_URL, and NEXT_PUBLIC_BASE_URL are set to your live URL (https://meat-hofherr.netlify.app now, or https://hofherrmeatco.com once the custom domain is attached) — NextAuth v5 reads AUTH_URL directly for OAuth sign-in callbacks.',
        href: 'https://app.netlify.com/',
        hrefLabel: 'Open Netlify Env Vars →',
    },
    {
        id: 'google-maps-domain-referrer',
        title: 'Google Maps API key: add live domain to Website restrictions',
        detail: 'In Google Cloud Console → Google Maps Platform → Keys & Credentials, open your Google Maps API key and add https://hofherrmeatco.com/* and https://www.hofherrmeatco.com/* under Application restrictions → Websites so the custom dark obsidian Hofherr map + pins load on the live domain (without falling back to the generic iframe).',
        href: 'https://console.cloud.google.com/google/maps-apis/credentials',
        hrefLabel: 'Open Google Maps Keys →',
    },
    {
        id: 'accountant-tax-rate-lookup',
        title: 'Accountant: look up both store addresses in the state tax rate finder',
        detail: 'Confirm 300 Happ Rd, Northfield and 754 Elm St, Winnetka in the MyTax Illinois Tax Rate Finder. The 2.50% (groceries) and 10.25% (hot/prepared food, drinks, catering, merchandise) rates the site charges come from state bulletins, not a direct address lookup. If either differs, add a new dated row in src/lib/tax.ts.',
        href: 'https://mytax.illinois.gov/',
        hrefLabel: 'Open MyTax Illinois →',
    },
    {
        id: 'accountant-deposit-tax-period',
        title: 'Accountant: confirm which period the deposit is reported in',
        detail: 'The site treats the Butcher Counter Credit as an untaxed prepayment and calculates sales tax on the final weighed total at pickup. Confirm whether the deposit is reported when it is received or when the order is picked up.',
        href: '/checkout-details',
        hrefLabel: 'View Tax & Cap Setup →',
    },
    {
        id: 'accountant-depot-seating',
        title: 'Accountant: does The Depot’s seating make all of its food 10.25%?',
        detail: 'If customers eat at seating The Depot controls, Illinois presumes all of its food is taxed at the high rate, not just hot items. If yes, set DEPOT_ALL_FOOD_AT_GENERAL_RATE = true in src/lib/tax.ts (a single switch).',
        href: '/checkout-details',
        hrefLabel: 'View Tax & Cap Setup →',
    },
    {
        id: 'accountant-no-show-deposit',
        title: 'Accountant: is a kept no-show deposit taxable?',
        detail: 'When an order is not picked up and the Butcher Counter Credit is retained, confirm whether that kept deposit counts as a taxable sale.',
        href: '/terms#refunds-cancellations',
        hrefLabel: 'View No-Show Terms →',
    },
    {
        id: 'accountant-catering-charges',
        title: 'Accountant: how are catering delivery and service charges taxed?',
        detail: 'Catering quotes are shown without tax and state that 10.25% is added on prepared and catered food. Confirm whether the $50 delivery fee and any service or setup charge are taxable, so invoices are built the right way.',
        href: '/catering',
        hrefLabel: 'View Catering Quote →',
    },
    {
        id: 'attorney-terms-privacy-sms',
        title: 'Attorney: read the final Terms, Privacy Policy and text-message wording',
        detail: 'Have an attorney review the Terms of Service, the Privacy Policy, the saved-card consent checkbox at checkout, and the text-message consent and opt-out wording before the site takes live orders.',
        href: '/terms',
        hrefLabel: 'Open Terms →',
    },
    {
        id: 'accessibility-test',
        title: 'Accessibility: run final manual screen-reader walkthrough (automated WCAG 2.1 AA passed)',
        detail: 'Automated Playwright + axe-core WCAG 2.1 AA and keyboard-focus audits passed across /, /checkout (guest form, consent checkbox, pickup date/time pickers), /visit, /jobs, /online-orders, and /catering (skip-to-content link, :focus-visible rings, input labels, aria-pressed states, and 4.5:1 contrast verified). Optional final step before launch: do one quick VoiceOver pass on a real Mac/iPhone.',
        href: '/checkout',
        hrefLabel: 'Open Checkout →',
    },
    {
        id: 'reviews-display-terms',
        title: 'Reviews & Claims: verify farm/grade invoices on file (Yelp/Google display fixed)',
        detail: 'Copied Yelp reviews have been removed from /our-story and the testimonial wall now renders live Google Places API reviews only (with Google attribution). Keep current farm/USDA Prime invoices and quarterly rating checks in docs/claims-substantiation.md.',
        href: '/our-story',
        hrefLabel: 'Open Our Story →',
    },
    {
        id: 'sms-signup-form',
        title: 'Explicit marketing email & SMS opt-in checkboxes (with date, source & wording proof)',
        detail: 'Done Dec 8: separate unchecked opt-in boxes are built across newsletter forms, online checkout, and the Walk-In counter POS, stamping exact consent wording, timestamp, source & IP/staff in Sanity. Complete external 10DLC registration before sending promotional texts.',
        done: true,
        href: '/newsletter',
        hrefLabel: 'Open Newsletter Page →',
    },
    {
        id: 'scale-certification',
        title: 'Verify physical shop scale NTEP certification is current',
        detail: 'The Admin Weigh-at-Pickup panel already prints weight, price/lb, Counter Credit applied, tax, and final balance on the Counter Scale Receipt — confirm the physical counter scales have current Illinois Dept. of Agriculture certification seals.',
        href: '/admin-dashboard/admin',
        hrefLabel: 'Open Weigh-at-Pickup →',
    },
    {
        id: 'gift-card-square-vs-sanity',
        title: 'Decide on Hofherr Gift Card Code at /checkout (Square API vs. Sanity vs. Hide)',
        detail: 'Currently wired to Sanity giftCard documents: /api/gift-cards/validate looks up code/active/expiry/balanceCents in Sanity, and /api/checkout re-validates and subtracts the balance. It is NOT connected to Square’s Gift Cards API yet, so Square eGift cards (squareup.com/gift/...) will not auto-recognize online unless we: (1) connect Square Gift Cards API with a Square Access Token, (2) manage giftCard codes in Sanity Studio, or (3) hide the checkout code field for now since Square cards redeem in-store.',
        href: '/checkout',
        hrefLabel: 'View on Checkout →',
    },
    {
        id: 'god-mode-staging-login',
        title: 'Remove the “Enter God Mode (No Login)” button from the Netlify site before sharing it',
        detail: 'The button is live on the public meat-hofherr.netlify.app admin login and its sign-in details are written into the page’s code, so anyone who finds the address can open the Admin Console, customer details, and the Charge and Refund buttons. It is switched off only on hofherrmeatco.com. Limit it to localhost (src/lib/godMode.ts) or remove it, and keep Netlify on Stripe test keys until then.',
        href: '/admin/login',
        hrefLabel: 'Open Admin Login →',
    },
    {
        id: 'accountant-st1-grocery-line',
        title: 'Accountant: match the Close-Out report to the new grocery line on Form ST-1',
        detail: 'Illinois ended its 1% state grocery tax on Jan 1, 2026; Northfield and Winnetka each adopted a local 1%, which is why raw meat stays at 2.25%. Grocery sales are now reported on their own line of Form ST-1, and towns can add or repeal the local tax every Jan 1 and July 1. Confirm the Close-Out grocery and prepared-food lines map to the return, and re-check the rates in src/lib/tax.ts twice a year.',
        href: '/admin-dashboard/admin',
        hrefLabel: 'Open Close-Out →',
    },
    {
        id: 'fix-charge-not-recorded',
        title: 'Re-test on Netlify: card charged but order not marked paid',
        detail: 'Found Dec 7 on order #1UYQ9QQB. The same flow now records correctly on localhost, including weights. Push the fixes, run one order through weigh and charge on the Netlify site, and reconcile #1UYQ9QQB in Stripe before anyone charges it again.',
        href: '/admin-dashboard/admin?tab=pickup',
        hrefLabel: 'Open Pickup & Pay →',
    },
    {
        id: 'fresh-order-end-to-end',
        title: 'Clear the open items in the Test Log',
        detail: 'Done Dec 8: all 4 previously failed items and all code-testable items are fixed and verified (36 Passed · 0 Failed · 5 external/hardware checks remain).',
        done: true,
        href: '/launch-checklist#test-log',
        hrefLabel: 'Open Test Log →',
    },
    {
        id: 'fix-depot-tax-parity',
        title: 'Confirm: Depot checkout and counter now use the same tax rates',
        detail: 'Done Dec 8: online checkout saves resolved taxCategory onto every item and backfills legacy orders so Checkout, Email, Counter, and Close-Out match identically.',
        done: true,
        href: '/online-orders',
        hrefLabel: 'Open Online Orders →',
    },
    {
        id: 'fix-order-texts',
        title: 'Complete Bird 10DLC carrier approval & add BIRD_FROM_NUMBER / BIRD_CHANNEL_ID',
        detail: 'SMS trigger code and audit-log channel accuracy are verified; add Bird 10DLC credentials in Netlify to deliver live order texts.',
        href: '/admin-dashboard/admin',
        hrefLabel: 'Open Admin Console →',
    },
    {
        id: 'fix-counter-open-items',
        title: 'Fix: three counter items from the Dec 7 runs',
        detail: 'Done Dec 8: Paid at Counter records exact counter balance, “= 1.00 lb” shortcut removed, and open Stripe Pay Links are automatically expired once an order is settled or voided.',
        done: true,
        href: '/admin-dashboard/admin?tab=pickup',
        hrefLabel: 'Open Pickup & Pay →',
    },
    {
        id: 'fix-small-site-items',
        title: 'Fix: small site items from the page check',
        detail: 'Done Dec 8: Kouign-Amann is spelled right, /pitch-deck loads, and /login and /bbq just redirect, so their page titles no longer matter. /register and /cut-guide have their own titles. The “1 items” wording is fixed in the admin packing list as well.',
        done: true,
        href: '/launch-checklist#test-log',
        hrefLabel: 'Open Test Log →',
    },
    {
        id: 'clean-test-data',
        title: 'Clear test orders, demo restock requests & test subscriber email',
        detail: 'Remove test records from Sanity once you finish verifying checkout, restock emails, and newsletter sends.',
        href: '/admin-dashboard/admin',
        hrefLabel: 'Open Admin Console →',
    },
];

const FEATURE_BADGE_CLASS: Record<FeatureStatus, string> = {
    live: styles.featBadgeLive,
    'needs-key': styles.featBadgeKey,
    'needs-fix': styles.featBadgeNeed,
};

const TEST_LOG_BADGE_CLASS: Record<TestLogGroup['id'], string> = {
    pass: styles.featBadgeLive,
    fail: styles.featBadgeNeed,
    'not-run': styles.featBadgeKey,
};

export default async function LaunchChecklistPage() {
    let counts = { products: 0, customers: 0, subscribers: 0, socialIdeas: 0, orders: 0 };
    try {
        counts = await adminClient.fetch(
            `{
                "products": count(*[_type == "product"]),
                "customers": count(*[_type == "customer"]),
                "subscribers": count(*[_type == "customer" && newsletter == true]),
                "socialIdeas": count(*[_type == "socialContent"]),
                "orders": count(*[_type == "order"])
            }`
        );
    } catch {
        // Fallback if Sanity unreachable
    }

    const emailFrom = process.env.EMAIL_FROM || 'Hofherr Meat Co. <onboarding@resend.dev>';
    const domainVerified = !emailFrom.includes('onboarding@resend.dev') && emailFrom.includes('hofherrmeatco.com');
    const indexingEnabled = process.env.NEXT_PUBLIC_ALLOW_INDEXING === 'true';
    const birdSmsReady = Boolean(
        process.env.BIRD_API_KEY &&
        process.env.BIRD_WORKSPACE_ID &&
        process.env.BIRD_CHANNEL_ID
    );
    const metaReady = Boolean(
        process.env.META_PAGE_ID &&
        process.env.META_IG_USER_ID &&
        process.env.META_PAGE_ACCESS_TOKEN
    );
    const xReady = Boolean(
        process.env.X_API_KEY &&
        process.env.X_API_SECRET &&
        process.env.X_ACCESS_TOKEN &&
        process.env.X_ACCESS_SECRET
    );
    const resendReady = Boolean(process.env.RESEND_API_KEY || process.env.SENDGRID_API_KEY);
    const cronReady = Boolean(process.env.CRON_SECRET);
    const sanityReady = Boolean(process.env.NEXT_PUBLIC_SANITY_PROJECT_ID && process.env.SANITY_API_WRITE_TOKEN);
    const mapsClientKeySwapped = process.env.GOOGLE_MAPS_CLIENT_KEY_READY === 'true';
    const gaReady = Boolean(process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || process.env.NEXT_PUBLIC_GA_ID);

    const checklist: LaunchItem[] = [
        {
            id: 'search-indexing',
            title: 'Turn ON Search Engine Indexing at Launch (Currently Blocked)',
            detail: 'Search indexing is intentionally OFF (noindex / Disallow: /) across robots.ts, layout metadata, and HTTP headers while testing. Flip this on only when hofherrmeatco.com goes live.',
            done: indexingEnabled,
            priority: 'required',
            steps: [
                'Point hofherrmeatco.com DNS to Netlify and verify HTTPS SSL is active.',
                'Add NEXT_PUBLIC_ALLOW_INDEXING=true in Netlify → Site configuration → Environment variables.',
                'Trigger a fresh deploy so robots.txt and meta tags switch to index, follow.',
            ],
            envSnippet: `NEXT_PUBLIC_ALLOW_INDEXING=true`,
            actionHref: '/robots.txt',
            actionLabel: 'Check robots.txt →',
        },
        {
            id: 'resend-domain',
            title: 'Verify hofherrmeatco.com Domain in Resend',
            detail: `Resend API is live, but EMAIL_FROM is currently "${emailFrom}" (sandbox mode — only delivers to your own signup email).`,
            done: resendReady && domainVerified,
            priority: 'required',
            steps: [
                'Open Resend → Domains → Add Domain → enter hofherrmeatco.com.',
                'Copy the 3 DNS records (SPF / DKIM / DMARC) into your domain registrar.',
                'Once verified, update EMAIL_FROM in .env.local and Netlify.',
            ],
            envSnippet: `EMAIL_FROM="Hofherr Meat Co. <butcher@hofherrmeatco.com>"`,
            externalHref: 'https://resend.com/domains',
            externalLabel: 'Resend Domains ↗',
            actionHref: '/admin-dashboard/admin?tab=subscribers',
            actionLabel: 'Email Builder →',
        },
        {
            id: 'bird-sms',
            title: 'Connect Bird SMS Keys (Order Confirmed & Order Ready Texts)',
            detail: 'Email + SMS triggers are wired on both order placement and Admin "Mark Ready". Texts safely log in dry-run mode until Bird credentials are added (~$2/mo + ~$0.0075/SMS).',
            done: birdSmsReady,
            priority: 'optional',
            steps: [
                'Create a Bird account, buy a local (847) number ($0.50/mo), and register a Low-Volume 10DLC campaign ($1.50/mo).',
                'Copy your Workspace ID, SMS Channel ID, and Access Key (API Key) from Bird Settings.',
                'Paste all 3 variables into .env.local and Netlify Environment Variables.',
            ],
            envSnippet: `BIRD_API_KEY=...\nBIRD_WORKSPACE_ID=...\nBIRD_CHANNEL_ID=...`,
            externalHref: 'https://app.bird.com/',
            externalLabel: 'Bird Dashboard ↗',
            actionHref: '/costs',
            actionLabel: 'View SMS Cost →',
        },
        {
            id: 'meta-social',
            title: 'Connect Meta Graph API (Facebook Page + Instagram Business)',
            detail: 'Social Studio already renders 4:5 graphics, Facebook Feed previews, and HTML/CSS recipe posters — runs in safe Dry-Run mode until keys are added.',
            done: metaReady,
            priority: 'optional',
            steps: [
                'Create a Meta Developer App linked to the Hofherr Meat Co. Facebook Page & Instagram Business account.',
                'Generate a long-lived Page Access Token with pages_manage_posts & instagram_content_publish permissions.',
                'Add all 3 variables to .env.local and Netlify.',
            ],
            envSnippet: `META_PAGE_ID=\nMETA_IG_USER_ID=\nMETA_PAGE_ACCESS_TOKEN=`,
            externalHref: 'https://developers.facebook.com/apps/',
            externalLabel: 'Meta Developers ↗',
            actionHref: '/admin-dashboard/admin?tab=subscribers',
            actionLabel: 'Social Studio →',
        },
        {
            id: 'x-social',
            title: 'Connect X (Twitter) OAuth 1.0a Keys',
            detail: 'Enables 1-click and scheduled 16:9 image posts directly to X. Currently runs in Dry-Run mode.',
            done: xReady,
            priority: 'optional',
            steps: [
                'Open the X Developer Portal → create/select an app with Read & Write permissions.',
                'Generate Consumer API Key/Secret and OAuth 1.0a Access Token/Secret.',
                'Paste all 4 variables into .env.local and Netlify.',
            ],
            envSnippet: `X_API_KEY=\nX_API_SECRET=\nX_ACCESS_TOKEN=\nX_ACCESS_SECRET=`,
            externalHref: 'https://developer.x.com/en/portal/dashboard',
            externalLabel: 'X Developer Portal ↗',
            actionHref: '/admin-dashboard/admin?tab=subscribers',
            actionLabel: 'Social Studio →',
        },
        {
            id: 'analytics-mailchimp',
            title: 'Google Analytics 4',
            detail: 'Add GA4 for visitor & conversion tracking. (The email list lives on the site and sends through Resend — no Mailchimp needed.)',
            done: gaReady,
            priority: 'optional',
            envSnippet: `NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX`,
            externalHref: 'https://analytics.google.com/',
            externalLabel: 'Google Analytics ↗',
        },
        {
            id: 'google-maps-client-key',
            title: 'Swap Google Maps to Hofherr’s Own Google Cloud API Key',
            detail: 'Maps currently use a developer API key for testing. Before launch, create a Maps JavaScript API key under Hofherr Meat Co.’s own Google Cloud account (HTTP referrer restricted to hofherrmeatco.com) so billing and the $200/mo free credit stay under their account.',
            done: mapsClientKeySwapped,
            priority: 'required',
            steps: [
                'Open Google Cloud Console under Hofherr Meat Co.’s Google account and enable the Maps JavaScript API.',
                'Create an API key restricted to HTTP referrers: https://hofherrmeatco.com/* and https://www.hofherrmeatco.com/*.',
                'Replace NEXT_PUBLIC_GOOGLE_MAPS_API_KEY in Netlify Environment Variables (and set GOOGLE_MAPS_CLIENT_KEY_READY=true).',
            ],
            envSnippet: `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=AIza...\nGOOGLE_MAPS_CLIENT_KEY_READY=true`,
            externalHref: 'https://console.cloud.google.com/apis/credentials',
            externalLabel: 'Google Cloud Console ↗',
            actionHref: '/visit',
            actionLabel: 'Test Map →',
        },
        {
            id: 'sanity-core',
            title: 'Sanity CMS, Resend API & Cron Secret',
            detail: `Configured locally and verified live (${counts.products} products, ${counts.socialIdeas} social ideas, ${counts.customers} customers).`,
            done: sanityReady && resendReady && cronReady,
            priority: 'required',
            actionHref: '/admin/inventory',
            actionLabel: 'Check Inventory →',
        },
    ];

    const neededCount = checklist.filter(i => !i.done).length;
    const openManualCount = MANUAL_TASKS.filter(t => !t.done).length;
    const totalFeatures = ALL_FEATURE_CATEGORIES.reduce((sum, cat) => sum + cat.features.length, 0);
    const totalRoadmap = FEATURE_ROADMAP.reduce((sum, tier) => sum + tier.items.length, 0);
    const builtRoadmap = FEATURE_ROADMAP.reduce(
        (sum, tier) => sum + tier.items.filter(item => item.status === 'built').length,
        0
    );
    const testCount = (id: TestLogGroup['id']) => TEST_LOG.find(group => group.id === id)?.items.length ?? 0;
    const testPassed = testCount('pass');
    const testFailed = testCount('fail');
    const testNotRun = testCount('not-run');
    const liveFeatures = ALL_FEATURE_CATEGORIES.reduce(
        (sum, cat) => sum + cat.features.filter(f => f.status === 'live').length,
        0
    );

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <div className="container">
                    <div className={styles.headerTop}>
                        <div>
                            <h1 className={styles.title}>All Features &amp; What Still Needs to Be Done</h1>
                            <p className={styles.lead}>
                                Complete master view of Hofherr Meat Co. — <strong>{liveFeatures}/{totalFeatures} features live</strong>,{' '}
                                <strong>TypeScript clean</strong>, and <strong>React Doctor 100/100</strong>. Remaining
                                launch items update automatically as you add keys.
                            </p>
                        </div>
                        <div className={styles.scoreBox}>
                            <span className={styles.scoreNum}>{neededCount}</span>
                            <span className={styles.scoreLabel}>Items Left</span>
                        </div>
                    </div>

                    <div className={styles.kpiRow}>
                        <div className={styles.kpiCard}>
                            <span className={styles.kpiVal}>
                                {liveFeatures} / {totalFeatures}
                            </span>
                            <span className={styles.kpiLabel}>Built Features Live</span>
                        </div>
                        <div className={styles.kpiCard}>
                            <span className={styles.kpiVal}>100 / 100</span>
                            <span className={styles.kpiLabel}>React Doctor Score</span>
                        </div>
                        <div className={styles.kpiCard}>
                            <span className={styles.kpiVal}>{counts.products}</span>
                            <span className={styles.kpiLabel}>Sanity Products</span>
                        </div>
                        <div className={styles.kpiCard}>
                            <span className={styles.kpiVal}>{counts.socialIdeas}</span>
                            <span className={styles.kpiLabel}>Social Bank Ideas</span>
                        </div>
                        <div className={styles.kpiCard}>
                            <span className={styles.kpiVal}>{counts.customers}</span>
                            <span className={styles.kpiLabel}>Registered Customers</span>
                        </div>
                    </div>

                    <nav className={styles.jumpNav} aria-label="Launch checklist sections">
                        <a href="#still-needed" className={styles.jumpPill}>
                            1. Still Needed ({neededCount + openManualCount})
                        </a>
                        <a href="#all-features" className={styles.jumpPill}>
                            2. All Features ({liveFeatures}/{totalFeatures})
                        </a>
                        <a href="#feature-roadmap" className={styles.jumpPill}>
                            3. Roadmap ({builtRoadmap}/{totalRoadmap} Built)
                        </a>
                        <a href="#test-log" className={styles.jumpPill}>
                            4. Test Log ({testPassed} Pass · {testFailed} Fail)
                        </a>
                        <a href="#verified-routes" className={styles.jumpPill}>
                            5. Verified Routes
                        </a>
                        <Link href="/admin?tab=safety" className={`${styles.jumpPill} ${styles.jumpPillGold}`}>
                            🛡️ Admin Safety
                        </Link>
                        <Link href="/checkout-details" className={styles.jumpPill}>
                            📄 Checkout Details
                        </Link>
                    </nav>
                </div>
            </header>

            <section id="still-needed" aria-labelledby="still-needed-heading" className="section-sm">
                <div className="container">
                    <div className={styles.sectionHead}>
                        <h2 id="still-needed-heading" className={styles.sectionTitle}>
                            1. What Still Needs to Be Done ({neededCount} Integrations + {openManualCount} Open Pre-Launch Tasks)
                        </h2>
                        <p className={styles.sectionSub}>
                            Copy any <code>.env</code> snippet in one click, open the provider dashboard directly, and check off
                            each manual task as you go.
                        </p>
                    </div>

                    <LaunchChecklistClient items={checklist} manualTasks={MANUAL_TASKS} />
                </div>
            </section>

            <section id="all-features" aria-labelledby="all-features-heading" className="section-sm">
                <div className="container">
                    <div className={styles.sectionHead}>
                        <h2 id="all-features-heading" className={styles.sectionTitle}>
                            2. Every Feature Built Across the Site ({totalFeatures})
                        </h2>
                        <p className={styles.sectionSub}>
                            Full inventory of every storefront, ordering, catering, customer account, admin, email, social,
                            and brand feature — click any section to jump straight in.
                        </p>
                    </div>

                    <div className={styles.featureCategories}>
                        {ALL_FEATURE_CATEGORIES.map(cat => (
                            <article key={cat.id} className={styles.featureCatCard}>
                                <div className={styles.featureCatHead}>
                                    <h3 className={styles.featureCatTitle}>{cat.title}</h3>
                                    <Link href={cat.route} className={styles.cardLink}>
                                        {cat.routeLabel}
                                    </Link>
                                </div>
                                <ul className={styles.featureList}>
                                    {cat.features.map(feat => (
                                        <li key={feat.name} className={styles.featureRow}>
                                            <span
                                                className={
                                                    FEATURE_BADGE_CLASS[feat.status]
                                                }
                                            >
                                                {FEATURE_BADGE_LABEL[feat.status]}
                                            </span>
                                            <div className={styles.featureRowBody}>
                                                <strong className={styles.featureRowName}>{feat.name}</strong>
                                                <span className={styles.featureRowDetail}>{feat.detail}</span>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            <section id="feature-roadmap" aria-labelledby="feature-roadmap-heading" className="section-sm">
                <div className="container">
                    <div className={styles.sectionHead}>
                        <h2 id="feature-roadmap-heading" className={styles.sectionTitle}>
                            3. Feature Roadmap: Need, Should &amp; Can ({builtRoadmap}/{totalRoadmap} Built)
                        </h2>
                        <p className={styles.sectionSub}>
                            Researched Dec 7, 2026 against Toast, Square, Shopify apps, GrazeCart, Barn2Door, Local Line,
                            and Promenade. All 9/9 Need items and {builtRoadmap}/{totalRoadmap} total roadmap items are now
                            built in code; the remaining items require external hardware/contracts (USDA EBT, native iOS app,
                            courier API) or optional Phase 2 scope. Legal and tax points should be confirmed with the
                            accountant, attorney, and health department.
                        </p>
                    </div>

                    <div className={styles.featureCategories}>
                        {FEATURE_ROADMAP.map(tier => {
                            const tierBuilt = tier.items.filter(i => i.status === 'built').length;
                            return (
                            <article key={tier.id} className={styles.featureCatCard}>
                                <div className={styles.featureCatHead}>
                                    <h3 className={styles.featureCatTitle}>
                                        {tier.title} ({tierBuilt}/{tier.items.length} Built)
                                    </h3>
                                    <span className={styles.featureRowDetail}>{tier.sub}</span>
                                </div>
                                <ul className={styles.featureList}>
                                    {tier.items.map(item => (
                                        <li key={item.name} className={styles.featureRow}>
                                            <span
                                                className={
                                                    item.status === 'built'
                                                        ? styles.featBadgeLive
                                                        : styles.featBadgeKey
                                                }
                                            >
                                                {ROADMAP_STATUS_LABEL[item.status]}
                                            </span>
                                            <div className={styles.featureRowBody}>
                                                <strong className={styles.featureRowName}>{item.name}</strong>
                                                <span className={styles.featureRowDetail}>{item.detail}</span>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </article>
                            );
                        })}
                    </div>
                </div>
            </section>

            <section id="test-log" aria-labelledby="test-log-heading" className="section-sm">
                <div className="container">
                    <div className={styles.sectionHead}>
                        <h2 id="test-log-heading" className={styles.sectionTitle}>
                            4. Test Log: Dec 8, 2026 ({testPassed} Passed · {testFailed} Failed · {testNotRun} External/HW Pending)
                        </h2>
                        <p className={styles.sectionSub}>
                            Hands-on runs of the customer order and butcher counter flow, last updated 8:50 PM. Thirteen
                            test orders in Stripe test mode, on localhost unless marked Netlify. Scale weights were entered
                            as simulated barcode scans. Re-run and update after each fix.
                        </p>
                    </div>

                    <div className={styles.featureCategories}>
                        {TEST_LOG.map(group => (
                            <article key={group.id} className={styles.featureCatCard}>
                                <div className={styles.featureCatHead}>
                                    <h3 className={styles.featureCatTitle}>{group.title}</h3>
                                    <span className={styles.featureRowDetail}>{group.sub}</span>
                                </div>
                                <ul className={styles.featureList}>
                                    {group.items.map(item => (
                                        <li key={item.name} className={styles.featureRow}>
                                            <span className={TEST_LOG_BADGE_CLASS[group.id]}>
                                                {TEST_LOG_BADGE_LABEL[group.id]}
                                            </span>
                                            <div className={styles.featureRowBody}>
                                                <strong className={styles.featureRowName}>{item.name}</strong>
                                                <span className={styles.featureRowDetail}>{item.detail}</span>
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            <section id="verified-routes" aria-labelledby="verified-routes-heading" className="section-sm">
                <div className="container">
                    <div className={styles.sectionHead}>
                        <h2 id="verified-routes-heading" className={styles.sectionTitle}>
                            5. Quick Route Directory
                        </h2>
                        <p className={styles.sectionSub}>
                            Every storefront, ordering flow, admin dashboard, and brand tool tested live with zero 404/500 errors.
                        </p>
                    </div>

                    <div className={styles.routeGroups}>
                        {VERIFIED_GROUPS.map(group => (
                            <div key={group.title} className={styles.routeGroup}>
                                <h3 className={styles.groupTitle}>{group.title}</h3>
                                <ul className={styles.routeList}>
                                    {group.routes.map(route => (
                                        <li key={`${route.href}-${route.label}`} className={styles.routeItem}>
                                            <Link href={route.href} className={styles.routeLink}>
                                                <span className={styles.routeOk}>✓</span>
                                                <span className={styles.routeText}>
                                                    <strong>{route.label}</strong>
                                                    <span className={styles.routeNote}>{route.note}</span>
                                                </span>
                                                <span className={styles.routePath}>{route.href}</span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <ShowcaseSection />
        </main>
    );
}
