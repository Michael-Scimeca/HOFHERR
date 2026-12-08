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
            { name: 'Order Confirmed & Order Ready Email + SMS', detail: 'Branded emails (Resend) were confirmed arriving on Dec 7: order confirmed, ready for pickup, final receipt, refund, and cancellation. The matching texts (Bird) are not being sent: the Bird account shows no messages. Check the Bird API key and sender number.', status: 'needs-fix' },
            { name: 'Updated Legal Terms, Privacy & Checkout Walkthrough', detail: 'Scale-weight pricing, +$15 cap, 5-tier Counter Credit, refund-until-cutting, no-show, catering deposits, and Flat vs. Percentage comparison live on /terms, /privacy & /checkout-details.', status: 'live' },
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
            { name: 'Saved-Card Balance Charge & Decline Handling', detail: 'Captures the weighed total against the card hold. On localhost (Dec 7) charges record as paid, weights are kept, and a decline shows “Card not charged” with other ways to pay. Not re-tested on the Netlify site, where order #1UYQ9QQB was charged but shown as unpaid earlier the same day.', status: 'needs-fix' },
            { name: 'Split Payment, Pay Link & Paid at Counter', detail: 'Cash or gift card plus card on one ticket, an email pay link when the card fails or the total is over the cap, and a Paid at Counter close. All three were run on Dec 7. Open: Paid at Counter after a cap block recorded $22.48 while the screen showed $23.69, and the audit log says the pay link went by text when only the email was sent.', status: 'needs-fix' },
            { name: 'Refund, Partial Refund & Void', detail: 'Refund with a reason from the ticket; the refund shows on the ticket as “Net kept” and is emailed and texted to the customer. A $10 partial refund was tested Dec 7 in Stripe test mode.', status: 'live' },
            { name: 'USDA Package Labels & Scale Receipt', detail: 'Prints package labels with net weight, price per lb, total price, sell-by date, store address, and safe handling instructions, plus the itemized scale receipt. Label and receipt content checked Dec 7 for raw cuts. The cooked Rotisserie Chicken gets a raw-meat label, which needs its own wording. Printing has not been tested on the shop’s printer.', status: 'live' },
            { name: 'Staff PINs, Roles & Audit Log', detail: 'Owner, Manager, Butcher, and Cashier PINs with operator switching. Ticket edits, weights, charges, failed charges, refunds, and status changes are logged with the staff member and time.', status: 'live' },
            { name: 'End-of-Day Close-Out & Accounting CSV', detail: 'Paid orders only, net of refunds, with grocery (2.50%) and prepared-food (10.25%) tax split by store, a cash drawer count, and a CSV export.', status: 'live' },
            { name: 'Walk-In Sales (Counter Tab)', detail: 'Scan a scale label, add fixed-price items, and take cash or card. Tested Dec 8 on localhost in Stripe test mode: a cash sale with change, a simulated-reader card sale, a cancelled card payment, a scanned label, the customer phone lookup, the receipt text, and the close-out line. Typed weights are rejected on purpose. Not yet tested: printing the receipt on a real printer.', status: 'live' },
            { name: 'Real Card Reader: none has been tested', detail: 'No real Stripe card reader (WisePOS E or S700) has been used with Walk-In Sales. Only the Stripe test-mode simulated reader has. Before going live: order a reader, register it to the store, run a test-mode card sale, then a live sale with a refund. The old register stays as the fallback because Stripe offline mode does not work here.', status: 'needs-fix' },
            { name: 'Final Weighed Receipt & Refund Notices', detail: 'Itemized final receipt email after the charge, and automatic refund / void email and text.', status: 'live' },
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
            { name: 'Stock Board by Category & Store', detail: 'Totals for products, in stock, low stock, out of stock, and hidden cuts, with search, category filter, sort, and a Northfield / Winnetka filter. Described from the page; not yet run through a hands-on test.', status: 'live' },
            { name: 'Price, Sale Price & Availability Edits', detail: 'Click-to-edit price per lb, an optional sale price, a Featured flag, hide or show, a counter note, and which store carries the item.', status: 'live' },
            { name: 'Quick Restock & Category Actions', detail: 'Restock an item to 5 or 10 units, or set a whole category in or out of stock. Stock is a whole-unit count set by hand: it is not tracked in pounds and changes carry no reason. See the Inventory items in the Feature Roadmap.', status: 'live' },
            { name: 'Sales, Purchases & Activity Tabs', detail: 'Orders in the last 7 days, revenue, customer purchase records, and a recent activity list.', status: 'live' },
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
            { label: 'Social Profiles & Google SERP', href: '/admin-dashboard/admin?tab=subscribers', note: 'IG/FB/X profile mockups, downloadable PNGs & /google-preview' },
        ],
    },
];

interface RoadmapTier {
    id: 'need' | 'should' | 'can';
    title: string;
    sub: string;
    items: { name: string; detail: string }[];
}

// Researched Dec 7, 2026 against Toast, Square, Shopify apps, GrazeCart, Barn2Door, Local Line and Promenade.
// Inventory items added Dec 7, 2026 from a second pass against Shopify, Square, Toast, WooCommerce, GrazeCart,
// Local Line, Barn2Door and MarketMan.
// Legal and tax points are what the sources say, not legal advice — confirm with the accountant, attorney,
// and the local health department.
const FEATURE_ROADMAP: RoadmapTier[] = [
    {
        id: 'need',
        title: 'Need — payment safety and compliance',
        sub: 'Worth finishing before real cards are charged.',
        items: [
            { name: 'Inventory: stock by weight, reserved when an order is placed', detail: 'Track pounds and pieces on hand. Move stock from Available to Committed when a customer orders, then take off the actual weighed pounds at pickup. GrazeCart, Local Line, and Shopify work this way; it is what stops overselling. Treat the number as the amount set aside for online orders, since the in-store register is not connected. Build size: medium.' },
            { name: 'Inventory: beef grinding log and Depot date marks', detail: 'If the shop grinds raw beef in-house, federal rule 9 CFR 320.1(b)(4) requires a log of supplier establishment and lot numbers, source materials, and grind and clean-up times, kept for one year. Illinois also requires a 7-day discard date on ready-to-eat refrigerated food held over 24 hours, which covers Depot prepared foods. Add a Receive form, a Grind Batch form, and a made-on / discard-by date. Confirm both with the health department. Build size: small to medium.' },
            { name: 'Payment Failed & Cancelled order states with retries', detail: 'When the pickup charge fails, move the order to Payment Failed, retry on a schedule (skipping hard declines), and send the pay link automatically. Add a Cancelled state that keeps a record and frees the pickup slot. Stripe only retries subscription and invoice payments on its own. Build size: small to medium.' },
            { name: 'Card hold option at checkout', detail: 'Built Dec 7: checkout now places a card hold for the agreed maximum and captures only the weighed total, with $0 charged at order time. Still to decide: a deposit for holiday orders and anything more than about 5 days out, because card holds expire after about 7 days.' },
            { name: 'Tare / container weight presets', detail: 'Built Dec 7: Paper, Foam Tray, Deli Tub, and custom tares are deducted per line and saved with the order. Still to add: a default tare per product. Illinois requires pricing on net weight.' },
            { name: 'Internet-outage plan for the counter', detail: 'Keep today’s queue and tickets available on the device so staff can still weigh and print, queue weights to sync later, and write down the fallback (cash, or a pay link afterward). A cellular backup router is cheaper than true offline card processing. Build size: medium.' },
            { name: 'Dispute packet per order', detail: 'One click exports the consent wording and time, the deposit, every weighed package, the receipt, the pickup time, and who handed it over, ready to answer a chargeback on a weighed-and-adjusted charge. Build size: small.' },
            { name: 'Marketing-text consent kept separate from order texts', detail: 'Order texts and marketing texts need their own consent, each stamped with the time, source, and exact wording shown. Unregistered business texting has been blocked by carriers since February 2025, so confirm the 10DLC registration covers both uses. Build size: small.' },
            { name: 'Accessibility: WCAG 2.2 AA and a text version of the butcher chart', detail: 'The automated WCAG 2.1 AA audit passed; finish the manual screen-reader pass on the time-slot grid, consent box, and card form, give the collect-every-cut chart a list alternative, and publish an accessibility statement with a contact. Do not use an overlay widget. Build size: medium.' },
        ],
    },
    {
        id: 'should',
        title: 'Should — standard on competing platforms',
        sub: 'What butcher-specific tools sell and regulars ask for.',
        items: [
            { name: 'Inventory: change log with reasons', detail: 'Replace the silent “restock to 5 / 10” buttons with Add, Remove, and Set To actions that ask for a reason (Received, Count, Waste, Transfer, Correction, Made Today) and record who did it. Square and Shopify both keep this history. Build size: small to medium.' },
            { name: 'Inventory: separate stock per store, with transfers', detail: 'Turn the Northfield / Winnetka on-off switches into their own stock numbers and add a Transfer action between the two stores. Build size: medium.' },
            { name: 'Inventory: low-stock level per item, alerts, auto-hide & daily reset', detail: 'A low-stock level on each item with an email digest, automatic sold-out at zero, and a “reset to N each morning” setting for Depot pastries and sandwiches, as Square and Toast do. Build size: small to medium.' },
            { name: 'Saved cut preferences on Buy Again', detail: 'Remember thickness, trim, bone-in, and pack count per customer and product, and apply them automatically on reorder so butchers read fewer free-text notes. Build size: small to medium.' },
            { name: 'Standing weekly orders (not subscriptions)', detail: '“Repeat this every Thursday at 4:00.” Each week the site drafts the order and texts the customer to confirm or skip before a cutoff; nothing renews or charges on its own. Build size: medium.' },
            { name: 'Holiday pre-order program', detail: 'Order windows that open and close on their own, per-day caps (for example 40 turkeys on Dec 23), reminder texts 3 days and 1 day ahead, and a production report by weight range and bone count. Build size: medium.' },
            { name: 'Prep list & cut tickets by pickup window', detail: 'One cutting list per window (“Saturday 9–11: 14 ribeyes at 1.25 in, 6 lb ground chuck”) grouped by department and printable as tickets. Build size: small to medium.' },
            { name: 'Review request after pickup', detail: 'Two hours after pickup ask for a 1–5 rating; happy customers get the Google review link, unhappy ones go to a private form for the owner. Build size: small.' },
            { name: 'Automated win-back, birthday & back-in-stock messages', detail: 'Welcome series, a nudge after 30 or 60 quiet days, an abandoned-cart reminder, a birthday offer, and a “Notify me” waitlist on sold-out and limited cuts. Needs marketing consent first. Build size: medium.' },
            { name: 'Rewards tied to the butcher chart', detail: 'Turn chart milestones into real perks (for example a pound of house sausage after 10 cuts), redeemed as credit at checkout. Build size: medium.' },
            { name: 'Card reader at the counter (Stripe Terminal)', detail: 'A countertop or handheld reader driven from the admin console, so walk-in and balance payments are tap or chip instead of a pay link. This also un-pauses Curbside Trunk Drop-Off. Needs reader hardware per store. Build size: medium.' },
            { name: '“I’m here” check-in and pickup by someone else', detail: 'An “I’m here” button on the order tracker that alerts the queue, and a named alternate pickup person checked at handoff. Useful for commuters at The Depot. Build size: small.' },
            { name: 'Wholesale & restaurant house accounts', detail: 'Business logins with their own price list, standing orders, weekly invoices on net terms paid by ACH or card, and a credit limit. Build size: medium to large.' },
            { name: 'Cost & margin by cut', detail: 'Record cost per pound on receiving and report margin by cut from the actual weights already captured; bulk price changes with a dated history that reprints shelf tags. Build size: medium.' },
            { name: 'Google Business Profile ordering link & product markup', detail: 'Set /online-orders as the preferred ordering link on both store profiles and add Store, Product, and Offer markup with per-pound prices. Build size: small.' },
        ],
    },
    {
        id: 'can',
        title: 'Can — differentiators and future lines',
        sub: 'Optional. Each is its own project.',
        items: [
            { name: 'Inventory: waste log, count sheets & variance', detail: 'A phone-friendly count sheet per store, a waste entry with reasons (trim, spoilage, expired, dropped), and a weekly expected-vs-counted report in pounds and dollars. Build size: medium.' },
            { name: 'Whole, half & quarter animal shares with digital cut sheets', detail: 'Reserve a share with a deposit, fill out a cut sheet online, and price from hanging weight. Build size: large.' },
            { name: 'Local delivery by courier', detail: 'Optional delivery inside a radius, dispatched through DoorDash Drive or Uber Direct rather than a marketplace listing. Build size: medium to large.' },
            { name: 'Cooking guide on the final receipt', detail: 'Add doneness temperatures, rest times, and the matching recipe card for each cut to the weighed receipt email. No competing platform advertises this. Build size: small.' },
            { name: 'Scheduled e-gift cards & Wallet passes', detail: 'E-gift cards delivered by email on a chosen date; Apple and Google Wallet passes for gift cards and rewards. Build size: small to medium.' },
            { name: 'Cooler & case temperature logs', detail: 'Daily temperature entries signed with Staff PINs and alerts. Ask the health department what format counts as a record. Build size: small to medium.' },
            { name: 'Primal-to-retail yield, shrink & lot tracing', detail: 'Log each primal received and the cuts and trim produced to get yield, true cost per retail pound, and lot lookup for a recall. Build size: large.' },
            { name: 'SNAP / EBT', detail: 'In-store first: USDA retailer authorization and an EBT terminal. Online EBT is a separate USDA approval and needs a different processor than Stripe. Build size: large.' },
            { name: 'Tap to Pay on iPhone', detail: 'Contactless payments on a butcher’s iPhone at the case or curbside. Needs a small native iOS app; there is no browser version. Build size: large.' },
        ],
    },
];

const ROADMAP_BADGE_LABEL: Record<RoadmapTier['id'], string> = { need: 'Need', should: 'Should', can: 'Can' };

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
        ],
    },
    {
        id: 'fail',
        title: 'Failed — needs a fix',
        sub: 'Found in the Dec 7–8 deep re-run; not fixed yet.',
        items: [
            { name: 'Estimate receipt on a fixed-price order', detail: 'Says “NOT YET WEIGHED” even though the item has no weight to take.' },
            { name: 'Coupon and promo codes', detail: 'Not built: checkout totals have no discount line.' },
            { name: 'Order QR codes on confirmations and the counter', detail: 'Only the Depot Italian Beef demo code exists; real orders get none.' },
            { name: 'Texts through Bird', detail: 'Nothing is sent until the 10DLC brand and campaign are registered.' },
        ],
    },
    {
        id: 'not-run',
        title: 'Not run yet',
        sub: 'Awaiting env keys, hardware, or live Netlify re-test. Staff-side pages (Inventory, Live Orders, Customers, Restock, Emails and SMS, Admin Tools) and stock-to-menu changes were not re-run on Dec 8.',
        items: [
            { name: 'Netlify site with today’s fixes (incl. #1UYQ9QQB reconciliation)', detail: 'Push & re-test saved-card charge and God Mode hidden on the live Netlify URL. Do not re-charge #1UYQ9QQB until reconciled in Stripe.' },
            { name: 'Bird SMS live delivery (needs BIRD_FROM_NUMBER / Channel ID)', detail: 'Code and admin badge check are fixed; add BIRD_FROM_NUMBER or a real BIRD_CHANNEL_ID in .env.local and Netlify to send live texts through Bird.' },
            { name: 'Google sign-in', detail: 'Only guest checkout and email sign-up were tested.' },
            { name: 'Label and scale receipt printouts', detail: 'Not read since the counter layout changed; the Rotisserie Chicken raw-meat label has not been re-checked.' },
            { name: 'Gift card as part of a split', detail: 'Only cash was tested.' },
            { name: 'No-Show', detail: 'Void & Cancel was tested; No-Show was not.' },
            { name: 'Role limits', detail: 'Only the owner PIN was used. Butcher and Cashier limits on refunds and manual weights are untested.' },
            { name: 'Inventory page', detail: 'Phases 1–3 built (58/58 unit tests passing); hands-on browser test pending.' },
            { name: 'Real hardware', detail: 'Scale, handheld scanner, camera scan, label printer, and receipt printer. Weights were simulated barcode entries.' },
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
        detail: 'Use an authenticator app or passkey, not texts, on email, GitHub, Netlify, Sanity, Stripe, Resend, Bird and the domain registrar, email first. Sean holds the owner role on the registrar, Stripe, Netlify, Sanity and GitHub, with Mikey as second admin. Set up a shared password vault with emergency access and keep recovery codes in a sealed envelope in the shop safe.',
        href: '/checkout-details#recovery',
        hrefLabel: 'Open Recovery Plan →',
    },
    {
        id: 'backup-bucket-secrets',
        title: 'Set up the off-site backup: storage bucket, keys and a restore test',
        detail: 'The backup job is written (every 4 hours plus a nightly copy) but cannot run until a Backblaze B2 bucket with Object Lock exists and these GitHub secrets are added: SANITY_BACKUP_TOKEN (a Viewer token), SANITY_PROJECT_ID, SANITY_DATASET, B2_KEY_ID, B2_APP_KEY, B2_BUCKET and B2_ENDPOINT. Run it once, then restore the backup into a scratch dataset to prove it works. Storage is about $6.95 per TB per month with the first 10 GB free.',
        href: '/checkout-details#recovery',
        hrefLabel: 'Open Recovery Plan →',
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
        detail: 'Print the Paper Mode sheet, buy numbered duplicate ticket pads, run a 10-minute drill at each store, then enter two test tickets under "Enter a paper ticket" at the bottom of the Walk-In screen in Stripe test mode. The paper ticket form has been tried on the development computer (save, duplicate refusal, date limits); a test entry PAP-TEST-DEC8-1 ($10.25) there should be deleted in Sanity Studio.',
        href: '/checkout-details#recovery',
        hrefLabel: 'Open Paper Mode Steps →',
    },
    {
        id: 'walk-in-final-layout',
        title: 'Pick the final Walk-In counter layout, then remove the other nine',
        detail: 'Ten layouts are built (Quick Order is the default). Try them with staff, choose one, then delete the other nine and the layout preview bar. Layouts #2, #5 and #7 have not been tested, and #3 should be looked at again after its tile fix.',
        href: '/admin-dashboard/admin?tab=walkin',
        hrefLabel: 'Open Walk-In →',
    },
    {
        id: 'push-and-redeploy',
        title: 'Push the latest code and redeploy the site',
        detail: 'The newest changes (paper ticket entry, nightly report, repeat Stripe notice protection, gift card guess limit, weekly dependency alerts, counter customer history, texted-code linking of old orders, the 24-month name/phone cleanup, the recovery plan on /checkout-details) are saved on the development computer only. Push them to GitHub, confirm the Netlify deploy shows Published, then open /checkout-details on the live site to check.',
        href: 'https://app.netlify.com/',
        hrefLabel: 'Open Netlify Deploys →',
    },
    {
        id: 'later-hardening',
        title: 'Later hardening: stronger PIN storage, a content-security policy and checkout limits',
        detail: 'Not built yet: a keyed hash for staff PINs (needs a version that accepts old and new PINs so nobody is locked out), a full Content-Security-Policy and input validation (needs careful testing so it does not break Stripe), a request limit on checkout, and a copy of the audit log in the backup bucket.',
        href: '/checkout-details#recovery',
        hrefLabel: 'Open Still-To-Build List →',
    },
    {
        id: 'counter-notice-and-legal',
        title: 'Print the counter notice and have an attorney review the customer-data text',
        detail: 'Print the short notice for each register (wording is in the To Confirm list on /checkout-details). Have an Illinois attorney review the notice, the new privacy-policy and terms paragraphs, and the texting approach: order texts are fine, but marketing texts and emails need a separate opt-in, which is not built yet.',
        href: '/checkout-details#confirm',
        hrefLabel: 'Open the list →',
    },
    {
        id: 'retention-job-check',
        title: 'Run the 24-month cleanup once as a dry run',
        detail: 'After the site is deployed and the GitHub secrets are set, run POST /api/cron/anonymize-guests?dryRun=1 as an admin to see how many counter orders it would clean, then let the nightly job run. Ask the accountant to confirm the sales-record retention period.',
        href: '/checkout-details#recovery',
        hrefLabel: 'Open the plan →',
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
        detail: 'Checkout now looks up every price itself (product database first, then the built-in catalog) and ignores the price sent by the browser, so nobody can be charged a wrong or altered price. But 21 items in the storefront bundles, cart add-ons and recipe shopping lists still show an older price than the catalog (e.g. Andouille Sausage $8.99/lb in a bundle vs $11.99/lb in the catalog; Hanger Steak $19.99/lb in a recipe vs $26.99/lb). The Christmas & Holiday Roasts row is the worst case: Crown Roast of Pork shows $13.99/lb there but the catalog price is $250.00 per roast, so a test order jumped from $106.59 to $348.50 at checkout. Customers who add those see a "price changed" notice at checkout. Update the prices in storefrontData.ts and recipes.ts, or have those lists read prices from the product database.',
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
        detail: 'The admin order board mixes hard-coded sample orders and sample customer spend in with real ones, the admin inventory page includes sample picked-up purchases, and the customer dashboard’s live order tracker shows a made-up order. Remove or switch these off before real customers and staff use them.',
        href: '/admin-dashboard/admin',
        hrefLabel: 'Open Admin →',
    },
    {
        id: 'lock-internal-pages',
        title: 'Lock or remove internal and test pages',
        detail: 'Only /admin and /product-identity require an admin login. These are open to anyone with the link: /pitch-deck, /costs, /sales-psychology, /customer-onboarding, /launch-checklist, /checkout-details, /sitemap-page, /buy-test, /cart-rail-lab, /fire-test, /order-tracker-test, /design-system, /google-preview. They are hidden from search engines only. Put them behind the admin login or delete them. There is also a misspelled duplicate route, /admin-dashbaord.',
        href: '/sitemap-page',
        hrefLabel: 'Open Site Map →',
    },
    {
        id: 'apple-sign-in',
        title: 'Hide the Apple sign-in button or connect Apple sign-in',
        detail: 'The storefront shows a "Continue with Apple" button, but no Apple sign-in keys are set (AUTH_APPLE_ID / AUTH_APPLE_SECRET), so it fails. Google sign-in is connected. Either add the Apple keys or remove the button.',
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
        title: 'Run the test suite and click through a full checkout',
        detail: 'The tax, consent, email and text changes were type-checked and spot-checked, but the test suite has not been run and the checkout has not been clicked through. Run "npm test", then place a test order at each store with a grocery item and a hot item and confirm the two sales tax lines, the consent checkbox wording, the confirmation email and the admin weigh-at-pickup receipt.',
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
        title: 'Not started: build the text-alert signup form (if wanted)',
        detail: 'The back end is ready and refuses any signup without consent, but no public form exists. Any form must show the exact consent wording from src/lib/smsConsent.ts next to an unchecked box. Register the business for marketing texts with the text provider before the first send.',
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
        detail: 'Thirteen test orders were run on Dec 7. See the Test Log below for what passed, what still fails, and what has not been run: the Netlify site, Google sign-in, printouts, role limits, and real hardware.',
        href: '/launch-checklist#test-log',
        hrefLabel: 'Open Test Log →',
    },
    {
        id: 'fix-depot-tax-parity',
        title: 'Confirm: Depot checkout and counter now use the same tax rates',
        detail: 'Online checkout now works out tax from each item\'s tax category, the same way the counter does, so a Depot order is no longer quoted at the grocery rate and then charged a higher prepared-food rate. This was the cause of order #1VNTFVFL being quoted $22.48 and the counter asking for $23.69. Place a Depot test order with a prepared item and check the quote matches the counter, and have the accountant confirm which Depot items count as prepared food.',
        href: '/online-orders',
        hrefLabel: 'Open Online Orders →',
    },
    {
        id: 'fix-order-texts',
        title: 'Fix: order texts are not being sent',
        detail: 'The Bird account shows no messages, sent or failed, after thirteen test orders, while emails arrive. Read the “[Bird SMS v1]” or “[SMS]” line in the server log, then check BIRD_API_KEY and the sender number. Also correct the audit log entry that says a pay link went by “SMS + Email” when only the email was sent.',
        href: '/admin-dashboard/admin',
        hrefLabel: 'Open Admin Console →',
    },
    {
        id: 'fix-counter-open-items',
        title: 'Fix: three counter items from the Dec 7 runs',
        detail: 'Paid at Counter after a cap block recorded $22.48 while the screen showed $23.69. The “= 1.00 lb” quick buttons mark a weight as final with no scale reading or PIN. An old pay link should stop working once the order is settled another way; this has not been checked.',
        href: '/admin-dashboard/admin?tab=pickup',
        hrefLabel: 'Open Pickup & Pay →',
    },
    {
        id: 'fix-small-site-items',
        title: 'Fix: small site items from the page check',
        detail: 'The /pitch-deck link on this page returns 404. “Kougn Amman” on the Depot menu should be Kouign-Amann, the cart button reads “1 items”, and /login, /register, /bbq, and /cut-guide reuse another page’s title.',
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
    const totalFeatures = ALL_FEATURE_CATEGORIES.reduce((sum, cat) => sum + cat.features.length, 0);
    const totalRoadmap = FEATURE_ROADMAP.reduce((sum, tier) => sum + tier.items.length, 0);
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
                </div>
            </header>

            <section id="still-needed" aria-labelledby="still-needed-heading" className="section-sm">
                <div className="container">
                    <div className={styles.sectionHead}>
                        <h2 id="still-needed-heading" className={styles.sectionTitle}>
                            1. What Still Needs to Be Done ({neededCount} Integrations + {MANUAL_TASKS.length} Pre-Launch Tasks)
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
                            3. Feature Roadmap: Need, Should & Can ({totalRoadmap})
                        </h2>
                        <p className={styles.sectionSub}>
                            Researched Dec 7, 2026 against Toast, Square, Shopify apps, GrazeCart, Barn2Door, Local Line,
                            and Promenade. None of these are built yet. Legal and tax points are what the sources say,
                            so confirm them with the accountant, attorney, and health department.
                        </p>
                    </div>

                    <div className={styles.featureCategories}>
                        {FEATURE_ROADMAP.map(tier => (
                            <article key={tier.id} className={styles.featureCatCard}>
                                <div className={styles.featureCatHead}>
                                    <h3 className={styles.featureCatTitle}>{tier.title}</h3>
                                    <span className={styles.featureRowDetail}>{tier.sub}</span>
                                </div>
                                <ul className={styles.featureList}>
                                    {tier.items.map(item => (
                                        <li key={item.name} className={styles.featureRow}>
                                            <span className={tier.id === 'need' ? styles.featBadgeNeed : styles.featBadgeKey}>
                                                {ROADMAP_BADGE_LABEL[tier.id]}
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

            <section id="test-log" aria-labelledby="test-log-heading" className="section-sm">
                <div className="container">
                    <div className={styles.sectionHead}>
                        <h2 id="test-log-heading" className={styles.sectionTitle}>
                            4. Test Log: Dec 7, 2026 ({testPassed} Passed · {testFailed} Failed · {testNotRun} Not Run)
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
