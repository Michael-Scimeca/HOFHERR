import type { Metadata } from 'next';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import Link from 'next/link';
import QRCode from 'qrcode';
import DepositCompareSimulator from './DepositCompareSimulator';
import CheckoutDetailsNav from './CheckoutDetailsNav';
import SeanFormModal from './SeanFormModal';
import styles from './page.module.css';
import { computeOrderTax, formatTaxRate, getTaxRate } from '@/lib/tax';
import { buildCardConsentText, MAX_OVERAGE_CAP, WEIGHT_TOLERANCE } from '@/app/online-orders/storefrontData';

export const metadata: Metadata = {
    title: 'Online Ordering & Checkout Details | Hofherr Meat Co.',
    description:
        'Walkthrough video, feature list, payment rules, customer disclosures and the reasoning behind the Hofherr Meat Co. online order and checkout flow.',
    robots: { index: false, follow: false },
};

interface DepositRow {
    range: string;
    deposit: string;
    note: string;
}

const DEPOSIT_ROWS: DepositRow[] = [
    { range: 'Under $50', deposit: 'None', note: 'Temp. card hold (≤ 4 days) or card saved via SetupIntent ($0 reserved, 5+ days out).' },
    { range: '$50 to $100', deposit: '$20', note: 'Flat Order Deposit on all online card orders (100% applied to your order).' },
    { range: '$100 to $200', deposit: '$40', note: 'Flat Order Deposit on all online card orders (100% applied to your order).' },
    { range: '$200 to $400', deposit: '$75', note: 'Flat Order Deposit on all online card orders (100% applied to your order).' },
    { range: 'Over $400', deposit: '$100', note: 'Flat Order Deposit on all online card orders (100% applied to your order).' },
];

const PERCENT_SCALE_ROWS: { order: string; pct25: string; flat: string }[] = [
    { order: '$42.50', pct25: '$10.63', flat: '$0 (card saved)' },
    { order: '$84.30', pct25: '$21.08', flat: '$20.00' },
    { order: '$123.96', pct25: '$30.99', flat: '$40.00' },
    { order: '$267.45', pct25: '$66.86', flat: '$75.00' },
    { order: '$489.80', pct25: '$122.45', flat: '$100.00' },
];

interface Point {
    title: string;
    body: string;
}

const DISCLOSURES: Point[] = [
    {
        title: 'How the price is set',
        body: 'Every by-the-pound item says the listed price is an estimate and that the final price is set by actual weight after the cut is made.',
    },
    {
        title: 'A stated maximum',
        body: 'Before agreeing, the customer sees "Most you could pay": the estimate plus a 5% weight allowance on cut-to-order items, never more than $15 over the estimate for the whole order.',
    },
    {
        title: 'Clear consent to the later charge',
        body: 'The checkbox starts unticked and spells out what the card networks ask for: the card is saved with Stripe, what is held or charged today, that the final balance is charged at pickup for the weighed price plus sales tax, and the stated maximum. The exact wording shown is stored with the order.',
    },
    {
        title: 'Flat Order Deposit on all $50+ card orders; $0 upfront under $50',
        body: 'Every online card order of $50 or more collects a flat Order Deposit ($20 / $40 / $75 / $100) applied 100% to the pickup ticket, saves the card with Stripe, and settles the remaining weighed balance at pickup. Orders under $50 charge $0 today — placing a temporary Stripe manual-capture hold (≤ 4 days out, with a 24h+ safety margin before Visa’s ~5-day hold expiry) or saving the card via SetupIntent ($0 reserved, 5+ days out).',
    },
    {
        title: 'Refund & hold release terms at the point of payment',
        body: 'Directly under the checkout button the customer is told that the temporary hold reduces available credit, only the exact weighed total is captured, and banks may take 3–7 business days to release any unused hold. For deposit orders it states the deposit is 100% applied to the order and refundable until 48 hours before pickup (or before cutting begins).',
    },
    {
        title: 'Pickup terms up front',
        body: 'Pickup hours, the same-day cutoff (two hours before close at the shop, 1:30pm at the Depot) and the next-business-day rule are shown before the customer shops.',
    },
    {
        title: 'Sales tax shown by rate',
        body: 'Tax is its own line, split by rate: groceries on one line, hot or prepared food and other items on another. It is labelled an estimate until the order is weighed.',
    },
    {
        title: 'What the phone number is for',
        body: 'The phone number is used for three things only: texts about that order (confirmed, ready), a one-time code when a customer links earlier counter orders to a new account, and a call if a butcher needs to ask about a substitution. Marketing texts need a separate opt-in that does not exist yet. Texts only go out once 10DLC carrier approval is complete; until then confirmations and ready alerts go by email. Quiet hours (8am–9pm Central) and STOP handling are enforced automatically.',
    },
    {
        title: 'A record for the customer',
        body: 'The confirmation page and email give the customer the order, pickup window, estimate, and a direct link to the Card-on-File & Weight-Adjustment Policy. A final receipt is emailed when charged, and the counter prints an 80mm thermal Counter Scale Receipt.',
    },
];

const PRICE_PROTECTIONS: Point[] = [
    {
        title: 'The server sets the price',
        body: 'For every item the checkout looks the price up itself: the product database first (sale price, then regular price), then the site’s built-in catalog. Whatever price the browser sends is ignored.',
    },
    {
        title: 'Changed prices stop the order',
        body: 'If a price is different from the one in the customer’s cart, nothing is charged. The cart updates, a message names the new price, and the customer confirms the new total.',
    },
    {
        title: 'Unknown and quote-only items are refused',
        body: 'An item that is not in the database or the catalog, or one priced "Call for Quote" or "From $16/person", cannot be checked out online. The customer is asked to remove it or call the shop.',
    },
    {
        title: 'The cap is enforced twice',
        body: 'The maximum is calculated on the server and stored with the consent. When staff charge the balance, the charge is clamped to that stored maximum even if the scale reads higher.',
    },
];

const SMALL_STUFF_STEPS: Point[] = [
    {
        title: 'The problem: a trip for one jar',
        body: 'The shop already stocks peanut butter, lemons and other small pantry items. People come in for just one of them because there is nowhere else close by except Walgreens. Each of those visits takes a spot at the counter and a few minutes of someone’s time for a very small sale, and it is a missed chance to sell them dinner too.',
    },
    {
        title: 'Put the small stuff in the cart',
        body: 'Pantry staples show up as a “Don’t forget” row in the cart and at checkout, right next to the meat. They are fixed-price, count-based items, so they are never weighed and never change the final charge. A customer ordering ribeyes sees lemons and peanut butter before paying and adds them in one tap.',
    },
    {
        title: 'Track it, then print it',
        body: 'Every small item is tracked as stock, so one that is sold out disappears from the site instead of disappointing someone at the door. The pickup ticket that prints at the counter lists the staples with their shelf spot, so whoever packs the order grabs the jar and the lemons with the meat. Nothing is rung up twice and nothing gets forgotten.',
    },
    {
        title: 'Make the quick trip quick',
        body: 'Orders that are only small items (no weighing) get their own fast pickup lane and a short pickup window, with a card on file and no deposit, because they are under $50. The customer walks in, gives a name or phone number, and walks out in under a minute instead of waiting behind a custom-cut order.',
    },
    {
        title: 'More ways to build on it',
        body: 'A “Quick Grab” shelf by the door with the top ten staples. Pairings that suggest a lemon with fish or chicken and a rub with steak. A short text when the order is bagged and ready. A weekly list of what sold out so reordering follows what people actually ask for. Each is optional and can be added one at a time.',
    },
    {
        title: 'Tax stays correct',
        body: 'Each pantry item carries its own tax category, so the receipt applies the right rate to groceries and prepared items without anyone choosing at the counter. The tax mapping already used for the close-out report covers these items too.',
    },
];

const WALK_IN_STEPS: Point[] = [
    {
        title: 'What it is',
        body: 'A New Walk-In Sale screen on the admin Walk-In tab. Staff pick a cut, scan its scale label, add fixed-price items, and take cash or a card on a reader. The same tax rules as online are applied, stock is updated, and the sale shows in the close-out report. Built and type-checked, but not yet tested on a real card reader. Stripe is in test mode.',
    },
    {
        title: 'How a sale goes at the counter',
        body: 'Staff pick the store, then weigh the cut on the label scale, which prints a sticker with the price in its barcode. They scan the sticker and the line, weight and tax appear at once. They can type a phone number (and name), which is optional; if the number has been seen before, the screen shows the last visit. They add any fixed-price items, then choose cash (the app shows the change due) or card (press Charge on reader and the customer taps). The receipt prints and the sale lands in the close-out report. The old register stays as the fallback. Each store shows its own items, its own tax rates and its own card reader.',
    },
    {
        title: 'Weights come from the label, never from typing',
        body: 'Weighed cuts are priced only from the price-embedded barcode printed by a legal-for-trade label scale. A typed weight, or a weight from a USB scale, is rejected at the counter. This follows the Illinois and NIST rule that the weight on the receipt must come from the approved scale, and it also stops a mistyped weight from becoming a wrong charge.',
    },
    {
        title: 'Card payments',
        body: 'Stripe Terminal in server-driven mode: the site sends the saved total to a WisePOS E or Stripe S700 reader and the customer taps, inserts or swipes. The amount is always read from the saved order on the server, never from the browser. Card details never touch the site, which keeps the shop in the simplest PCI category. Stripe offline mode is not available in this setup, so if the internet is down the old register is the fallback.',
    },
    {
        title: 'Receipt',
        body: 'The printed receipt lists each product, net weight, price per pound, the line total, the tax by category, the total and how it was paid. Illinois requires net weight, unit price and total price on the receipt for weighed items. A line printer is optional; the browser prints to any printer today.',
    },
    {
        title: 'Until a scale is in place',
        body: 'Weighed cuts can still be rung on the old register, and Walk-In can be used for fixed-price items like sandwiches, pastries and coffee. If a shop already has a scale, check first whether it can print price barcodes, because it may only need a setting turned on or a label roll. A used or refurbished label scale is often well under the new price.',
    },
    {
        title: 'What has and has not been tested',
        body: 'Everything has been tested in Stripe test mode with a simulated reader: cash, card, cancel, label scans, customer lookup by phone, the receipt and the close-out report. Also tested on the local copy: paper-ticket entry, the wrong-PIN lockout, ignoring a repeated Stripe notice, the gift-card guess limit and the daily report. Not yet tested: the texted code that links old counter orders to an account (it needs the text-message keys), anything on the live site, and a real card reader. That is on the launch checklist, along with the written question to Illinois Weights & Measures, the card-handling category and the tax-line check with the accountant.',
    },
    {
        title: 'Close-out and tax',
        body: 'Walk-in sales use the tax saved on each sale, split into the local 1% grocery, the 1.50% NITA grocery and the general rate. They appear in the card and cash totals. An accountant should confirm how these map to the ST-1 / ST-2 lines after the August 1, 2026 grocery tax change.',
    },
];

/** Looks for public/hardware/<slug>.(jpg|jpeg|png|webp); returns its web path, or null if no photo was added yet. */
function hardwarePhoto(slug: string): string | null {
    for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
        if (existsSync(join(process.cwd(), 'public', 'hardware', `${slug}.${ext}`))) return `/hardware/${slug}.${ext}`;
    }
    return null;
}

const WALK_IN_HARDWARE: { slug: string; item: string; cost: string; note: string; links: { label: string; href: string }[] }[] = [
    { slug: 'reader', item: 'Stripe card reader (WisePOS E or S700)', cost: '$249 to $299 each', note: 'Takes the card payment. The app talks to it over Wi-Fi or Ethernet. One per store, registered to that store in the admin screen.', links: [{ label: 'Order in the Stripe Dashboard', href: 'https://dashboard.stripe.com/terminal/shop' }, { label: 'Reader details', href: 'https://docs.stripe.com/terminal/readers/bbpos-wisepos-e' }] },
    { slug: 'scanner', item: 'USB barcode scanner (for example Zebra DS2208)', cost: 'About $30 to $80 for a generic scanner; about $190 to $215 for the Zebra DS2208 kit', note: 'Reads the scale sticker. It acts like a keyboard and sends Enter after each scan, so no driver is needed.', links: [{ label: 'Zebra DS2208 USB kit at CDW', href: 'https://www.cdw.com/product/zebra-ds2208-usb-kit-barcode-scanner/4459797' }] },
    { slug: 'scale', item: 'Price-computing label scale, NTEP approved (AvaTek PCSP30 at the low end, Hobart HT series at the high end)', cost: 'About $600 to a few thousand dollars', note: 'Weighs the cut and prints the sticker with the price built into the barcode. Basic legal-for-trade Wi-Fi label scales (for example the AvaTek PCSP30) are listed around $600; Hobart-class scales cost several times that. If a current scale already prints one, a new scale may not be needed.', links: [{ label: 'AvaTek PCSP30 at WebstaurantStore', href: 'https://www.webstaurantstore.com/avaweigh-pcsp30-30-lb-digital-wifi-price-computing-scale-with-thermal-label-printer-legal-for-trade/334PCSP30.html' }] },
    { slug: 'printer', item: 'Receipt printer and cash drawer (optional)', cost: '$150 to $350', note: 'Prints receipts and holds cash. The app can also print from the browser, so this can come later.', links: [{ label: 'Printer + cash drawer bundle at Newegg', href: 'https://www.newegg.com/p/2D5-00RP-00004' }] },
];

const WALK_IN_NO_LABEL_SCALE: Point[] = [
    {
        title: 'Use an NTEP scale that sends its weight to the computer',
        body: 'These are plain approved counter scales with a USB or serial output, roughly a few hundred dollars. The app would read the weight straight from the scale, so nobody types it, and the customer still sees it on the scale’s own display. This still has to be built. It is not known how Illinois treats it, so it needs the same written question to Weights & Measures.',
    },
    {
        title: 'Let staff type the weight',
        body: 'This is the cheapest and most common in practice, but the app blocks it on purpose, because the weight on the receipt has to be accurate and traceable. It could be added as an owner-only setting that is off by default, with the weight shown on the receipt. It would only be turned on after the state says it is acceptable.',
    },
];


const RECOVERY_TOP: Point[] = [
    {
        "title": "Run your own backups",
        "body": "Nothing in this setup backs up the shop's data automatically. Sanity keeps no restorable copy on its Free or Growth plans, and a deleted dataset is gone for good. The plan: export everything to off-site storage that can't be changed or deleted (Backblaze B2 with Object Lock), every 4 hours and again nightly, and test a restore every quarter. The scheduled job is written and in the repo; it needs its storage bucket and keys added by hand."
    },
    {
        "title": "Keep a fallback at the counter",
        "body": "The card reader can't take payments offline in the way this system uses it, so the counter must never depend on the website. Keep numbered paper tickets, a cellular hotspot and the old register ready at both stores, and practice it. Paper sales are entered into the system afterward."
    },
    {
        "title": "Lock everything down before real payments",
        "body": "Replace any key that was ever pasted into a chat or a file, make sure the Sanity dataset is private, turn on two-step login on every account, and make Sean a second owner on every service so nothing depends on one person."
    }
];

const RECOVERY_RISKS: [string, string, string, string][] = [
    [
        "1",
        "Sanity data lost (bulk delete, bad script, deleted dataset)",
        "Critical",
        "No automatic backups below Enterprise; a deleted dataset can't be restored."
    ],
    [
        "2",
        "A write key leaks (Sanity token, Stripe secret key)",
        "Critical",
        "A write token can delete everything; a Stripe key can issue refunds."
    ],
    [
        "3",
        "Developer unavailable",
        "Critical over time",
        "Nobody else can rotate keys, roll back, restore or renew."
    ],
    [
        "4",
        "Internet out at one store",
        "High for hours",
        "The card reader and register screen both need internet."
    ],
    [
        "5",
        "A bug corrupts orders, stock or tax",
        "High",
        "Silent errors pile up daily and can mean wrong tax collected."
    ],
    [
        "6",
        "Bad deploy breaks checkout or the counter",
        "Medium",
        "Fast to fix with a Netlify rollback if someone notices."
    ],
    [
        "7",
        "Admin account hacked or a staff PIN guessed",
        "High",
        "Allows refunds, gift-card fraud, data export or deletion."
    ],
    [
        "8",
        "Domain expires or DNS is hijacked",
        "High",
        "Takes down the site and can take email with it."
    ],
    [
        "9",
        "Stripe outage or reader failure",
        "Medium",
        "Card sales stop; cash and paper continue."
    ],
    [
        "10",
        "Netlify outage",
        "Medium",
        "Online ordering stops until it returns."
    ],
    [
        "11",
        "Sanity outage",
        "Medium to high",
        "Reads can come from cache for a while; new orders and sales can't be saved."
    ],
    [
        "12",
        "Someone deletes data on purpose",
        "High",
        "Audit logs in the same dataset can also be erased, so keep an outside copy."
    ],
    [
        "13",
        "Ransomware on the counter computer",
        "Medium",
        "Data lives in the cloud, so the main loss is the device."
    ],
    [
        "14",
        "Laptop dies holding the only copy of the code",
        "Medium",
        "Fixed by pushing everything to GitHub."
    ]
];

const RISK_SOLUTIONS: Record<string, [string, string]> = {
    '1': ['Every 4 hours the whole dataset is copied to a GitHub file (kept 90 days) and to a locked Backblaze bucket nobody can erase for 30 days. A sudden drop in document count raises an alert, and the owner can download everything.', 'Built; run it once and test a restore'],
    '2': ['The backup uses a read-only token, checkout and PIN attempts are rate limited, and PINs are stored hashed. Keys that were pasted in chat get replaced, and the app gets its own write token.', 'Built; rotate the old keys by hand'],
    '3': ['Architecture, runbook and vendor documents are written. Sean becomes second owner on every account, with a shared password vault and a sealed recovery envelope in the safe.', 'Documents built; Sean’s access and the vendor list left'],
    '4': ['A red banner tells staff to switch to Paper Mode. A printed sheet and numbered ticket pads cover the outage, and the paper tickets are entered afterward at their original time without charging a card.', 'Built; print the sheet and buy the pads'],
    '5': ['Every push runs the type check and the tax, deposit and walk-in tests. The nightly report flags any card payment with no matching order, and an audit log records changes.', 'Built; the nightly report needs its secrets'],
    '6': ['The same tests block a bad push, and Netlify can roll back to the last good deploy in a minute.', 'Built'],
    '7': ['Each person has their own username and PIN, PINs are stored hashed, the built-in master PIN is off, and every lookup is logged. Two-step login goes on every account.', 'Built; two-step login by hand'],
    '8': ['The Safety panel watches the domain’s expiry date. Auto-renew and two-step login are turned on at the registrar, with Sean as owner.', 'Panel built; registrar steps by hand'],
    '9': ['The counter shows the Paper Mode banner, takes cash, and online ordering offers pay at pickup. Repeated Stripe notices are ignored so no sale is counted twice.', 'Built'],
    '10': ['A free uptime monitor sends phone alerts to Mikey and Sean, and its status page is hosted somewhere other than Netlify. Meanwhile the counter keeps working in Paper Mode.', 'Left: set up the monitor'],
    '11': ['The health check turns the banner red, the catalog is served from cache, and counter sales go on paper and are entered later.', 'Built'],
    '12': ['A copy of the audit log goes to the locked backup bucket, so it can’t be erased. Full exports are owner-only and every download is logged.', 'Built; the bucket needs its first run'],
    '13': ['Orders and data live in the cloud, not on the counter computer, so a locked machine means replacing the device and signing back in. Two-step login protects the accounts.', 'Built by design'],
    '14': ['All code is on GitHub, and every push is checked automatically, so a new laptop only needs a download.', 'Built'],
};

const RECOVERY_WHATIF: [string, string, string, string, string, string, string][] = [
    [
        "Site is down",
        "Uptime alert; staff notice",
        "Status page with the shop phone numbers; counter switches to Paper Mode",
        "Check Netlify status; roll back if it was our change",
        "Mikey",
        "Counter 0 min; online about 1 hr",
        "0"
    ],
    [
        "Sanity is down",
        "Health check; red banner at the counter",
        "Catalog from cache; online orders paused; cash on paper",
        "Watch Sanity status; enter paper sales after",
        "Mikey",
        "Counter 0; online when Sanity returns",
        "0 (paper)"
    ],
    [
        "Sanity data deleted or corrupted",
        "Backup job count-drop alert; staff notice",
        "Paper Mode if the counter is affected",
        "Revoke the culprit key; restore from backup; fill the gap from Stripe and tickets",
        "Mikey",
        "4 hrs",
        "Up to 4 hrs (0 for card sales)"
    ],
    [
        "Stripe is down",
        "Stripe status page; failed payments",
        "Cash; \"pay at pickup\" online",
        "Wait, then check pending payments",
        "Manager / Mikey",
        "Counter 0 (cash)",
        "0"
    ],
    [
        "Card reader offline",
        "Banner; reader error",
        "Restart reader, spare reader, or cash",
        "Check power and network; re-register the reader",
        "Manager",
        "15 min",
        "0"
    ],
    [
        "Wi-Fi out at one store",
        "Reader offline and banner",
        "Switch the modem to the labelled hotspot, else Paper Mode cash",
        "Call the internet provider; enter tickets later",
        "Manager",
        "10 min to hotspot",
        "0 (paper)"
    ],
    [
        "Power outage",
        "Obvious",
        "Cash on paper; a battery backup keeps the modem and reader up for a while",
        "Restore power; check devices; enter tickets",
        "Manager",
        "Per utility",
        "0 (paper)"
    ],
    [
        "Bad deploy",
        "Failed-deploy alert; staff",
        "Roll back in Netlify",
        "Publish the last good deploy and lock it; fix in a preview",
        "Mikey (Sean can click rollback)",
        "10 min",
        "0"
    ],
    [
        "Wrong tax rate shipped",
        "Daily close-out check",
        "Keep selling; roll back if grossly wrong",
        "Fix config; recompute affected sales; accountant decides on amended returns",
        "Mikey + accountant",
        "1 day",
        "0 (can be recomputed)"
    ],
    [
        "Duplicate order or charge",
        "Nightly Stripe vs order check; customer call",
        "Apologize and refund the duplicate",
        "Refund in Stripe; void the duplicate order",
        "Manager / Sean",
        "Same day",
        "0"
    ],
    [
        "Scale label barcode wrong or damaged",
        "Scan fails or price mismatch",
        "Reweigh and reprint the label; or manager-approved manual entry with a reason",
        "Check the scale setup",
        "Staff / manager",
        "1 min",
        "0"
    ],
    [
        "Staff forgets PIN",
        "Login fails",
        "Another employee rings the sale",
        "Manager or owner resets the PIN",
        "Manager",
        "5 min",
        "0"
    ],
    [
        "Owner locked out",
        "Can't sign in",
        "None needed",
        "Use break-glass recovery codes; second admin restores access",
        "Sean + Mikey",
        "1 day",
        "0"
    ],
    [
        "Developer disappears",
        "No answer for 48 hrs",
        "System keeps running",
        "Sean opens the shared vault; a contractor takes over using the README and runbook",
        "Sean",
        "1 to 2 weeks for changes",
        "0"
    ],
    [
        "Domain expires",
        "Registrar emails; site and email fail",
        "Status page elsewhere; phone",
        "Renew immediately; turn on auto-renew",
        "Sean",
        "1 hr",
        "0"
    ],
    [
        "A key or token leaks",
        "Secret-scanning alert; odd activity",
        "Usually none",
        "Make a new key, update Netlify, redeploy, delete the old key, review activity",
        "Mikey",
        "1 hr",
        "0"
    ],
    [
        "One record deleted by mistake",
        "Staff notice",
        "None",
        "Pull that record from the last backup",
        "Mikey",
        "1 hr",
        "Up to 4 hrs"
    ],
    [
        "Ransomware on the counter PC",
        "Ransom note; files encrypted",
        "Spare tablet or Paper Mode",
        "Unplug; reimage; sign in fresh; change saved passwords",
        "Mikey / IT",
        "2 hrs with a spare",
        "0"
    ],
    [
        "Someone deletes data on purpose",
        "Count-drop alert; audit log copy",
        "None",
        "Remove their access; restore; keep evidence; talk to an attorney",
        "Sean + Mikey",
        "4 hrs",
        "Up to 4 hrs"
    ]
];

const RECOVERY_PAPER: Point[] = [
    {
        "title": "Decide in two minutes",
        "body": "If a sale fails twice, or the red banner shows on the Walk-In screen, switch to Paper Mode. Don't keep retrying the card."
    },
    {
        "title": "Cash",
        "body": "Write the ticket (items, weights, price per pound, total, tax kind, cash) on a pre-numbered duplicate pad and give the customer the top copy."
    },
    {
        "title": "Card, internet up but our site down",
        "body": "On a Stripe S700 or S710 reader, use standalone mode: key in the total and write the last 4 digits and time on the ticket. The WisePOS E doesn't offer this."
    },
    {
        "title": "Card, internet down",
        "body": "Switch the modem to the labelled cellular hotspot. If that fails, use the old register's card terminal, or post a cash-only sign. Never write down a card number."
    },
    {
        "title": "Weighed items",
        "body": "If the scanner or system is down, copy the price and weight printed on the scale label onto the ticket."
    },
    {
        "title": "When systems return",
        "body": "A manager enters each ticket into the system with its ticket number and original time, links card sales taken in standalone mode to their existing Stripe payment (no second charge), and keeps the tickets stapled to that day's close-out for at least 3.5 years."
    }
];

const RECOVERY_DONE: [string, string][] = [
    [
        "Health check & UptimeRobot monitor",
        "Done Dec 8: /api/health reports whether Sanity and Stripe are answering, and UptimeRobot is now live monitoring /api/health with alerts and an external status page hosted away from Netlify."
    ],
    [
        "Downtime banner",
        "The Walk-In screen checks the health address every minute and shows a red Paper Mode banner when something is down."
    ],
    [
        "Paper ticket entry",
        "At the bottom of the Walk-In screen, staff can enter a numbered paper ticket after an outage. It is saved at the ticket's original time, marked as a paper ticket, never charges a card, and refuses a ticket number or Stripe payment already entered."
    ],
    [
        "Daily report email",
        "Every night the owner gets an email with counter card and cash totals, tax, and online orders, and any card payment Stripe took that has no matching order. It needs SITE_URL and CRON_SECRET added as GitHub secrets, and CRON_SECRET set in Netlify."
    ],
    [
        "Repeat Stripe notices ignored",
        "Each Stripe event is recorded once it is handled, so a repeat of the same event does nothing."
    ],
    [
        "Gift card guess limit",
        "A gift card lookup is limited to 20 tries per 10 minutes from one address."
    ],
    [
        "Weekly dependency alerts",
        "GitHub opens a pull request each week for out-of-date packages."
    ],
    [
        "Master PIN default removed",
        "A built-in default master PIN used to exist in the code. It is now off unless a private setting is added in Netlify."
    ],
    [
        "Owner-only full export",
        "Staff & Audit now has a Download All Data button for the owner. The file adds staff (without PINs), stock history and the audit log, and each download is logged."
    ],
    [
        "Scheduled off-site backup",
        "A GitHub job exports the whole dataset every 4 hours, keeps a nightly copy, writes a manifest of document counts, and fails loudly if the count suddenly drops. It needs its bucket and keys added by hand before it can run."
    ],
    [
        "Handover documents",
        "docs/ARCHITECTURE.md, docs/RUNBOOK.md and docs/VENDORS.md are written. VENDORS.md still has to be filled in."
    ],
    [
        "Counter customer history",
        "Name and phone on a counter sale are optional. Staff see \"seen before\" with the last order when the number is typed, and every lookup is written to the audit log. A short spoken notice sits under the phone box."
    ],
    [
        "Old counter orders join a new account safely",
        "Sign-up no longer attaches old orders on a phone match alone. The customer gets a 6-digit text code (10 minutes, 5 tries), sees only a count, and confirms before orders from the last 24 months are linked. The link is logged."
    ],
    [
        "24-month clean-up of counter names and phones",
        "A nightly job removes the name and phone from counter orders with no account after 24 months. The sale itself (items, weights, tax, how paid) stays for tax records."
    ],
    [
        "Keyed HMAC-SHA256 PIN storage",
        "Staff PINs are hashed with keyed HMAC-SHA256 using the private STAFF_PIN_PEPPER / STAFF_PIN_SALT secret, with automatic silent upgrade of legacy hashes on next login."
    ],
    [
        "Rate limits on checkout",
        "/api/checkout limits each IP to 20 attempts per 10 minutes via the Sanity-backed rate limiter, blocking card-testing bots."
    ],
    [
        "Stripe-safe Content-Security-Policy (CSP)",
        "next.config.ts serves a full CSP header allowing Stripe Elements, Apple/Google Pay, Sanity CDN, and fonts while blocking injected scripts and clickjacking."
    ],
    [
        "Immutable off-site audit log backup",
        "The scheduled backup workflow extracts adminAuditLog into its own audit-log-TIMESTAMP.ndjson file and uploads it to the Object-Locked B2 bucket alongside the full export."
    ],
    [
        "Automated CI typecheck & unit test gate",
        ".github/workflows/ci.yml runs tsc --noEmit and all Vitest tests (Illinois tax math, deposits, walk-in pricing) on every push to catch regressions before deploys."
    ],
    [
        "Live System Health indicator in Admin Console",
        "Every Admin Console tab now shows a live Sanity & Stripe status pill polling /api/health every 60s and flashing a Paper Mode alert if anything drops."
    ],
    [
        "Marketing text and email opt-in",
        "Separate, unchecked opt-in checkboxes are built into all newsletter forms, online checkout, and the Walk-In counter POS. Every opt-in logs exact wording, timestamp, source, and IP/staff in Sanity; counter phone numbers stay strictly order-only unless explicitly checked."
    ],
    [
        "Customer data export and delete portal",
        "Self-service /privacy/data-request portal (linked from Privacy Policy and Admin Safety) verifies ownership with a 6-digit texted code (10 min, 5 tries), lets customers download their JSON data, or scrubs name, phone, email, and marketing opt-ins while keeping anonymous tax records."
    ],
    [
        "Staff-only lookup & Manager+ export rules",
        "Individual staff @username + personal PIN logins (/admin/signup & /admin/login), privacy-minimized counter lookup (emails hidden from cashiers/butchers and every lookup logged), owner-only full backup, and Manager/Owner-only Customer CSV export (/api/admin/customers?format=csv)."
    ],
    [
        "1-click nightly clean-up dry-run & Safety Alerts panel",
        "Admin Tools → 🛡️ Safety & Alerts (/admin?tab=safety) adds a 1-click Test Clean-Up (?dryRun=1) button to preview the 24-month guest clean-up count safely, live Sanity/Stripe checks, test owner alert emails, and 1-click response buttons for all 14 risk scenarios."
    ],
    [
        "Already in place",
        "Security headers including HSTS; open card payments are reused so one sale can't be charged twice; an audit log; a counter outage procedure (docs/COUNTER-OFFLINE-SOP.md); Netlify secret scanning."
    ]
];

const RECOVERY_TODO: [string, string][] = [];

interface RecoveryActionLink {
    label: string;
    href: string;
    external?: boolean;
}

interface RecoveryHandTask {
    task: string;
    owner: 'Mikey' | 'Sean' | 'Mikey and Sean';
    effort: string;
    when: string;
    actions: RecoveryActionLink[];
}

const RECOVERY_HAND: RecoveryHandTask[] = [
    {
        task: 'Replace the last keys that were ever pasted anywhere: Resend and Bird (Stripe, Sanity and the NextAuth secret are done locally); mark each as secret in Netlify and copy the new Stripe key and NextAuth secret from .env.local into Netlify',
        owner: 'Mikey',
        effort: '1 to 2 hrs',
        when: 'This week',
        actions: [
            { label: 'Netlify Env ↗', href: 'https://app.netlify.com/', external: true },
            { label: 'Resend Keys ↗', href: 'https://resend.com/api-keys', external: true },
        ],
    },
    {
        task: 'Confirm the Sanity dataset is private; if on the Free plan, move to Growth (~$30/mo)',
        owner: 'Mikey and Sean',
        effort: '30 min',
        when: 'This week',
        actions: [
            { label: 'Sanity Datasets ↗', href: 'https://www.sanity.io/manage/personal/project/a2p2fvte/datasets', external: true },
        ],
    },
    {
        task: 'Finish the Sanity token swap: place a test order, then delete the old Hhofherr token once its “Last used” stops moving; set live keys to Production only in Netlify',
        owner: 'Mikey',
        effort: '30 min',
        when: 'This week',
        actions: [
            { label: 'Sanity Tokens ↗', href: 'https://www.sanity.io/manage/personal/project/a2p2fvte/api', external: true },
            { label: 'Netlify Env ↗', href: 'https://app.netlify.com/', external: true },
        ],
    },
    {
        task: 'New master counter PIN and CRON_SECRET are generated in .env.local (done). Still to do: copy MASTER_STAFF_PIN & CRON_SECRET into Netlify, and add SITE_URL & CRON_SECRET as GitHub secrets so the nightly report email runs',
        owner: 'Mikey',
        effort: '20 min',
        when: 'This week',
        actions: [
            { label: 'Netlify Env ↗', href: 'https://app.netlify.com/', external: true },
            { label: 'GitHub Secrets ↗', href: 'https://github.com/settings/security', external: true },
            { label: 'Staff & PINs →', href: '/admin?tab=staff' },
        ],
    },
    {
        task: 'Backup is restored and checked, and the Backblaze copy is confirmed (3 files, 21.2 MB, private, 30-day lock). Still to do: delete the old github-backup key in Backblaze',
        owner: 'Mikey',
        effort: '30 min',
        when: 'This week',
        actions: [
            { label: 'Backblaze B2 ↗', href: 'https://secure.backblaze.com/b2_buckets.htm', external: true },
            { label: '🛡️ Safety Panel →', href: '/admin?tab=safety' },
        ],
    },
    {
        task: 'Go-Live #1 · Pick the web address (hofherrmeatco.com or another) and confirm who holds the domain registrar login — order emails, checkout, sign-in and every link depend on it',
        owner: 'Sean',
        effort: 'Same day',
        when: 'Start first',
        actions: [
            { label: 'Sean’s Form →', href: '#sean-form' },
            { label: '🛡️ Domain Check →', href: '/admin?tab=safety' },
        ],
    },
    {
        task: 'Go-Live #2 · Open the Stripe business account in Hofherr Meat Co.’s name (legal name, EIN, bank account), with Sean as owner and Mikey as second admin',
        owner: 'Sean',
        effort: 'A few days to approve',
        when: 'Start first',
        actions: [
            { label: 'Stripe Setup ↗', href: 'https://dashboard.stripe.com/', external: true },
            { label: 'Sean’s Form →', href: '#sean-form' },
        ],
    },
    {
        task: 'Go-Live #3 · Get the accountant’s answers (share contact info): store tax rates, which Depot items count as prepared food (seating), how deposits & no-show fees are reported, and Illinois record-keeping location',
        owner: 'Sean',
        effort: 'About a week',
        when: 'Start first',
        actions: [
            { label: 'Tax Table ↑', href: '#tax' },
            { label: 'Sean’s Form →', href: '#sean-form' },
        ],
    },
    {
        task: 'Go-Live #4 · Sign off policy wording (cancellations, no-show deposit, weighed price changes, refunds, card-on-file notice, breach duties) and have an Illinois attorney approve it + the printed counter register notice',
        owner: 'Sean',
        effort: '1 to 2 weeks',
        when: 'Start first',
        actions: [
            { label: 'Disclosures ↓', href: '#legal' },
            { label: 'Terms →', href: '/terms' },
            { label: 'Privacy →', href: '/privacy' },
        ],
    },
    {
        task: 'Go-Live #5 · Start text-number registration & SMS billing (Bird or Twilio) under Hofherr Meat Co. with EIN so order-ready texts aren’t blocked by carriers',
        owner: 'Sean',
        effort: '1–3 days toll-free · 1–2 wks local',
        when: 'Start first',
        actions: [
            { label: 'Sean’s Form →', href: '#sean-form' },
            { label: '🛡️ Safety Panel →', href: '/admin?tab=safety' },
        ],
    },
    {
        task: 'Go-Live #6 · Add mail.hofherrmeatco.com in Resend (send Sean DNS records), set up Google Workspace shop emails (orders@, store & staff inboxes) & Google Cloud Maps billing, and publish SPF/DKIM/DMARC records',
        owner: 'Mikey and Sean',
        effort: '1 day + DNS spread',
        when: 'Before launch',
        actions: [
            { label: 'Email Plan ↓', href: '#email' },
            { label: 'Resend Domains ↗', href: 'https://resend.com/domains', external: true },
        ],
    },
    {
        task: 'Go-Live #7 · Finalize prices, in-stock status, house-made allergens, and Sales Tax Category for hot/cold items at both stores, plus this week’s Monday special (name & price)',
        owner: 'Sean',
        effort: 'A few hours',
        when: 'Before launch',
        actions: [
            { label: 'Sanity Studio →', href: '/studio' },
            { label: 'Sean’s Form →', href: '#sean-form' },
        ],
    },
    {
        task: 'Go-Live #8 · Decide who runs it day to day: confirm pickup hours & same-day cutoffs (Depot Mon–Fri 10:30 AM–6:00 PM, 1:30 PM cutoff), staff list for counter PINs/mailboxes (first name, store, role), and cell numbers for staff alerts',
        owner: 'Sean',
        effort: 'One conversation',
        when: 'Before launch',
        actions: [
            { label: 'Staff & PINs →', href: '/admin?tab=staff' },
            { label: 'Sean’s Form →', href: '#sean-form' },
        ],
    },
    {
        task: 'Go-Live #9 · Invite Sean as owner on Netlify, Sanity, GitHub, domain registrar, Stripe, Google, Resend & Bird (confirm he can sign in); turn on two-step login or passkeys everywhere and save recovery codes in the shop safe',
        owner: 'Mikey and Sean',
        effort: '2 to 3 hrs',
        when: 'This week',
        actions: [
            { label: '🛡️ Track in Admin Safety →', href: '/admin?tab=safety' },
            { label: 'GitHub 2FA ↗', href: 'https://github.com/settings/security', external: true },
            { label: 'Netlify 2FA ↗', href: 'https://app.netlify.com/user/settings', external: true },
            { label: 'Sanity Team ↗', href: 'https://www.sanity.io/manage/personal/project/a2p2fvte/members', external: true },
            { label: 'Stripe Team ↗', href: 'https://dashboard.stripe.com/settings/team', external: true },
            { label: 'Resend Team ↗', href: 'https://resend.com/settings/team', external: true },
        ],
    },
    {
        task: 'Set up a shared password manager with emergency access, fill in docs/VENDORS.md, and set ALLOW_STAGING_GOD_MODE=false in Netlify before sharing the staging URL outside the shop',
        owner: 'Mikey',
        effort: '1 hr',
        when: 'This month',
        actions: [
            { label: 'Netlify Env ↗', href: 'https://app.netlify.com/', external: true },
        ],
    },
    {
        task: 'Sort out Test Log loose ends: SMS texts not sending, counter items from the Dec 7 runs, and Netlify re-test of an unrecorded card charge',
        owner: 'Mikey',
        effort: '1 to 2 hrs',
        when: 'This month',
        actions: [
            { label: 'Launch Checklist →', href: '/launch-checklist' },
        ],
    },
    {
        task: 'Confirm counter scale auto-tare (paper, trays, tubs) & whether a USB/serial scale connects, whether to keep or drop subscription-box ideas, and what to do with the gift-card code box (Square, Sanity, or hide)',
        owner: 'Sean',
        effort: '15 min',
        when: 'Before launch',
        actions: [
            { label: 'Sean’s Form →', href: '#sean-form' },
        ],
    },
    {
        task: 'Gather paperwork & assets: supplier farm/grade invoices on file for quality claims, proof that shop scale certification is current, and real team photos for the site',
        owner: 'Sean',
        effort: '30 min',
        when: 'Before launch',
        actions: [
            { label: 'Sean’s Form →', href: '#sean-form' },
        ],
    },
    {
        task: 'Switch Stripe to restricted live keys, add the live webhook signing secret, register live readers per store, and point AUTH_URL, NEXTAUTH_URL & site URLs to the live domain once picked',
        owner: 'Mikey and Sean',
        effort: '2 hrs',
        when: 'Before real payments',
        actions: [
            { label: 'Stripe API Keys ↗', href: 'https://dashboard.stripe.com/apikeys', external: true },
            { label: 'Stripe Webhooks ↗', href: 'https://dashboard.stripe.com/webhooks', external: true },
            { label: 'Netlify Env ↗', href: 'https://app.netlify.com/', external: true },
        ],
    },
    {
        task: 'Buy & set up counter hardware: card reader per store (WisePOS E or S700/S710 for standalone mode, ~$249–$299 each, or cellular hotspot), battery backup, barcode scanner & label printer (test a real scale barcode)',
        owner: 'Sean',
        effort: 'Purchase',
        when: 'Before real payments',
        actions: [
            { label: 'Terminal Readers ↗', href: 'https://dashboard.stripe.com/terminal/shop', external: true },
        ],
    },
    {
        task: 'Set the card statement name in Stripe and complete the card-security forms (SAQ C for the readers, SAQ A online)',
        owner: 'Mikey and Sean',
        effort: '1 hr',
        when: 'Before real payments',
        actions: [
            { label: 'Stripe PCI Forms ↗', href: 'https://dashboard.stripe.com/settings/compliance', external: true },
        ],
    },
    {
        task: 'Shop time (~1 hr per store): run a real $1 card sale and refund on the reader, one online order and refund (check close-out & tax by hand), run a Paper Mode ticket drill with staff, and walk through the Admin screens',
        owner: 'Mikey and Sean',
        effort: '2 hrs',
        when: 'Before real payments',
        actions: [
            { label: 'Open Admin POS →', href: '/admin' },
            { label: '🖨️ Paper Mode Sheet →', href: '/admin/paper-mode' },
        ],
    },
    {
        task: 'Can wait until after launch: walk-in card readers & counter POS (online ordering can open first), subscription boxes, gift-card codes, phone-number sign-in, and private Sanity Growth plan + extra security hardening soon after launch',
        owner: 'Mikey and Sean',
        effort: 'Phase 2',
        when: 'After launch',
        actions: [
            { label: 'Walk-In POS ↑', href: '#walk-in' },
        ],
    },
];

const RECOVERY_COST: { item: string; why: string; low: number; high: number }[] = [
    { item: 'Sanity Growth', why: '2 seats; needed to make the data private', low: 30, high: 30 },
    { item: 'Netlify Pro', why: 'Hosts the website and online ordering', low: 20, high: 20 },
    { item: 'GitHub', why: 'Free private code storage and the backup job', low: 0, high: 0 },
    { item: 'Backblaze B2 with Object Lock', why: 'Locked off-site backups; first 10 GB free', low: 0, high: 1 },
    { item: 'Uptime monitoring', why: 'UptimeRobot free plan with phone-app alerts and a status page', low: 0, high: 0 },
    { item: 'Password manager', why: '3 people (Bitwarden Teams or 1Password Business)', low: 12, high: 27 },
];

const costRange = (low: number, high: number) => (low === high ? `$${low}` : `$${low} to $${high}`);

const RECOVERY_DRILL: string[] = [
    "Restore the latest backup into a scratch dataset, compare counts and one day's close-out, and time it.",
    "Roll the live site back one deploy and forward again, timed.",
    "Run a 10-minute Paper Mode drill at each store, then enter two test tickets in test mode.",
    "Pause the health address and confirm the alert reaches Sean's and Mikey's phones.",
    "Replace one key end to end (for example the backup token).",
    "Check the domain's auto-renew and expiry, and that the backup bucket still locks files.",
    "Confirm the second admin can sign in to every service; re-date the break-glass envelope.",
    "Review the audit log and staff list; remove leavers and reset their PINs."
];

const EMAIL_ADDRESSES: { address: string; purpose: string; where: string }[] = [
    { address: 'orders@', purpose: 'Main shared inbox. Customer replies to order emails land here.', where: 'Reply-To on every order email' },
    { address: 'northfield@', purpose: 'Orders and questions for The Butcher Shop', where: 'Northfield order emails, Visit Us page' },
    { address: 'winnetka@', purpose: 'Orders and questions for The Depot', where: 'Depot order emails, Visit Us page' },
    { address: 'info@', purpose: 'General questions and the contact form', where: 'Contact page, footer' },
    { address: 'press@', purpose: 'Interviews, photos and a look behind the counter', where: '“Writing about us?” Email Us button' },
    { address: 'catering@', purpose: 'Catering and BBQ requests', where: 'Catering pages and forms' },
    { address: 'sean@', purpose: 'The owner’s own inbox. Owner alerts and backup account owner.', where: 'Never shown to customers' },
    { address: 'noreply@', purpose: 'Automated messages nobody should answer', where: 'Not used for order emails, so replies reach orders@' },
];

const EMAIL_STEPS: Point[] = [
    {
        title: 'One shared inbox, many addresses',
        body: 'Every customer-facing address is an alias of one orders@ mailbox, so nothing is missed and replies go out from the same address. Staff open it from the account switcher in Gmail, on the web or on a phone. Gmail labels sort mail by store and by catering. A catch-all sends mistyped addresses to a separate label that is checked weekly, because it also collects spam.',
    },
    {
        title: 'Staff mailboxes only for people who email',
        body: 'The plan is Google Workspace Business Starter, about $7 per person per month on the annual plan. Only the owner, managers, counter leads and the shared orders@ mailbox need a license, which comes to about $42 a month. Butchers and counter staff who never answer email only need their counter PIN.',
    },
    {
        title: 'Website emails stay separate from staff mail',
        body: 'Order emails are sent through Resend from a sending subdomain, mail.hofherrmeatco.com, so they never interfere with staff email on the main domain. Every one carries a Reply-To of orders@ (or the store address), with the pickup store in the subject. Marketing email, if it is ever sent, goes from its own subdomain with a working unsubscribe.',
    },
    {
        title: 'Protecting the domain from spoofing',
        body: 'The main domain keeps a single SPF record, Google signs its mail with DKIM, and DMARC starts in monitor-only mode. After about three weeks of clean reports it moves to quarantine, then to reject by about week ten, once nothing else is found sending as the domain.',
    },
    {
        title: 'Onboarding and offboarding employees',
        body: 'Each new employee gets a first-name address, 2-step verification, a password-manager account, the right store group and, if they answer customers, access to orders@. When someone leaves, the counter PIN and back-office access are turned off first, then their mailbox access, shared passwords are changed, and their mail is moved to a manager before the account is deleted.',
    },
    {
        title: 'The rules that apply',
        body: 'Order confirmations, ready notices and receipts are transactional. Anything promotional needs an honest sender, a postal address and an unsubscribe that is honored within 10 business days. Illinois law also requires reasonable security for customer data, so staff use 2-step verification, access is limited by role, and customer email is never forwarded to personal accounts.',
    },
];

interface Principle {
    principle: string;
    built: string;
    why: string;
}

const PRINCIPLES: Principle[] = [
    {
        principle: 'Commitment',
        built: 'A flat Order Deposit ($20 / $40 / $75 / $100) on all $50+ online card orders, and $0 upfront on orders under $50.',
        why: 'People follow through on things they have already committed toward. A hold or small upfront deposit cuts no-shows, which matters when meat is cut to order and cannot go back in the case. Flat dollar tiers are easier to understand at a glance than a percentage.',
    },
    {
        principle: 'Clear Order Deposit (Illinois-compliant)',
        built: 'Labelled "Order Deposit (applied to your order)" on every $50+ online card order.',
        why: 'Explicitly framing the prepayment as an Order Deposit applied to the ticket keeps counter math clean ($20/$40/$75/$100) while ensuring a forfeited no-show deposit is never misclassified as store credit or a gift certificate under Illinois law.',
    },
    {
        principle: 'Certainty',
        built: 'The "Most you could pay" line and the $15 cap.',
        why: 'The biggest worry with by-the-pound ordering is not knowing the final bill. A hard ceiling removes that worry, so the customer can say yes without doing math.',
    },
    {
        principle: 'Habit and least effort',
        built: 'Buy Again is the first row on the page.',
        why: 'Most butcher shop customers buy the same few things. One-click reorder with saved thickness and notes makes the repeat order the easiest thing on the page.',
    },
    {
        principle: 'Anchoring',
        built: 'Lines like "~$17/serving vs. $68 steakhouse".',
        why: 'A price is judged against whatever it is compared with. Next to a steakhouse bill, prime beef by the pound reads as the smart buy.',
    },
    {
        principle: 'Scarcity and timing',
        built: '"Almost Gone" tags, the holiday pre-order row and the cutoff countdown.',
        why: 'Limited stock and a deadline get people to decide now. These only work, and are only fair, when they reflect real stock and real cutoffs.',
    },
    {
        principle: 'A person, not a website',
        built: 'Sean’s photo and "Sean Hofherr & his butchers cut this fresh" at checkout.',
        why: 'People feel more obligation to a person than to a company. Putting Sean at the moment of commitment makes the order feel like a promise to someone, which helps pickup rates and loyalty.',
    },
    {
        principle: 'Endowed progress',
        built: 'The tracker opens with step one already complete.',
        why: 'A journey that starts partly done feels closer to finished (Nunes & Drèze, 2006). The customer leaves feeling the order is moving, not waiting.',
    },
    {
        principle: 'End on a high',
        built: 'The "Order Received" page with the kraft-wrapped parcel and scale ticket.',
        why: 'People remember how an experience ended. The last screen looks like the product they will carry out of the shop, not like a receipt.',
    },
    {
        principle: 'Two mindsets, two storefronts',
        built: 'Red Butcher Shop and blue Depot, switched by one toggle.',
        why: 'Someone planning Saturday dinner and someone getting off the train want different things. The color and menu change tells them straight away they are in the right place.',
    },
    {
        principle: 'Keep small orders easy',
        built: 'No deposit on orders under $50 ($0 charged today — temporary hold ≤ 4 days or card saved 5+ days out).',
        why: 'A deposit on a pound of bratwurst would cost more goodwill than it protects. Small orders stay quick, and the shop’s risk on them is low.',
    },
];

export default async function CheckoutDetailsPage() {
    const depotItalianBeefPath = '/online-orders?store=depot&add=Italian%20Beef%20Sandwich&price=%2414.99';
    const depotItalianBeefPublicUrl = `https://meat-hofherr.netlify.app${depotItalianBeefPath}`;
    const depotChickenPath = '/online-orders?store=depot&add=Rotisserie%20Chicken&price=%2422.99';
    const depotChickenPublicUrl = `https://meat-hofherr.netlify.app${depotChickenPath}`;
    const [depotQrDataUrl, depotChickenQrDataUrl] = await Promise.all([
        QRCode.toDataURL(depotItalianBeefPublicUrl, {
            width: 320,
            margin: 1,
            color: { dark: '#0b0b0b', light: '#ffffff' },
        }),
        QRCode.toDataURL(depotChickenPublicUrl, {
            width: 320,
            margin: 1,
            color: { dark: '#0b0b0b', light: '#ffffff' },
        }),
    ]);
    // Live figures from the same code the checkout uses, so this page can never drift from it.
    const TAX_ROWS = [
        { store: 'Butcher Shop · 300 Happ Rd, Northfield', id: 'butcher' },
        { store: 'The Depot · 754 Elm St, Winnetka', id: 'depot' },
    ].map(row => ({
        ...row,
        grocery: formatTaxRate(getTaxRate(row.id, 'grocery')),
        general: formatTaxRate(getTaxRate(row.id, 'general')),
    }));
    const taxExample = computeOrderTax(
        [
            { name: 'New York Strip', amount: 85.98 },
            { name: 'House Bratwurst', amount: 17.98 },
            { name: 'Italian Beef Sandwich', amount: 12 },
            { name: 'Hofherr Meat Co. Hat', amount: 30 },
        ],
        'butcher'
    );
    const taxExampleSubtotal = 85.98 + 17.98 + 12 + 30;
    const consentExample = buildCardConsentText(40, '$130.16');
    const consentExampleNoDeposit = buildCardConsentText(0, '$46.20');
    const money = (n: number) => `$${n.toFixed(2)}`;
    return (
        <main className={styles.page}>
            <header className={styles.hero}>
                <div className="container">
                    <h1 className={styles.headline}>
                        Online Ordering <span className={styles.accent}>&amp; Checkout Details</span>
                    </h1>
                    <p className={styles.lead}>
                        A complete guide to Hofherr Meat Co.&apos;s online ordering flow: the walkthrough video, flat
                        Order Deposits and card holds, Illinois grocery vs. prepared-food tax, server-side price
                        protections, customer MIT consent disclosures, design rationale, promo videos with live QR
                        ordering, and the shop email setup plan.
                    </p>
                </div>
            </header>

            <CheckoutDetailsNav />

            <section id="sean-form" aria-labelledby="sean-form-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.callout}>
                        <h2 id="sean-form-heading" className={styles.cardTitle}>
                            Form for Sean to fill out
                        </h2>
                        <p className={styles.body}>
                            Short answers are fine. Skip anything he is unsure of and write the question in the last box.
                        </p>
                        <SeanFormModal />
                    </div>
                </div>
            </section>

            <section id="walkthrough" aria-labelledby="walkthrough-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="walkthrough-heading" className={styles.sectionTitle}>
                            Watch the ordering flow
                        </h2>
                        <p className={styles.sectionSub}>
                            A 1-minute feature tour of the whole Pickup &amp; Pay online ordering and counter system.
                        </p>
                    </div>
                    <div className={styles.videoFrame}>
                        <video
                            className={styles.video}
                            controls
                            playsInline
                            preload="metadata"
                            poster="/images/checkout-details/ordering-flow-poster.jpg?v=3"
                            aria-label="Feature tour video of the Hofherr Pickup & Pay online ordering and counter system"
                        >
                            <source src="/videos/ordering-flow.mp4?v=3" type="video/mp4" />
                            <track kind="captions" srcLang="en" label="English captions" />
                        </video>
                    </div>
                </div>
            </section>

            <section id="deposit" aria-labelledby="deposit-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="deposit-heading" className={styles.sectionTitle}>
                            How payment works
                        </h2>
                        <p className={styles.sectionSub}>
                            Meat sold by the pound cannot be priced exactly until it is cut. Every online card order of
                            $50 or more collects a flat Order Deposit ($20 / $40 / $75 / $100) applied 100% to the pickup
                            ticket, saves the card with Stripe, and settles the exact remaining weighed balance at pickup.
                            Orders under $50 charge $0 upfront (temporary hold ≤ 4 days, or card saved 5+ days out).
                        </p>
                    </div>
                    <div className={styles.depositGrid}>
                        <div className={styles.tableWrap}>
                            <table className={styles.table}>
                                <thead>
                                    <tr>
                                        <th scope="col">Estimated order</th>
                                        <th scope="col">Deposit today</th>
                                        <th scope="col">What happens</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {DEPOSIT_ROWS.map(row => (
                                        <tr key={row.range}>
                                            <th scope="row">{row.range}</th>
                                            <td className={styles.amount}>{row.deposit}</td>
                                            <td>{row.note}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <aside className={styles.card} aria-labelledby="deposit-example-heading">
                            <h3 id="deposit-example-heading" className={styles.cardTitle}>
                                Example from the video
                            </h3>
                            <dl className={styles.example}>
                                <div>
                                    <dt>Estimated total</dt>
                                    <dd>$123.96</dd>
                                </div>
                                <div>
                                    <dt>Deposit due today</dt>
                                    <dd className={styles.amount}>$40.00</dd>
                                </div>
                                <div>
                                    <dt>Estimated balance at pickup</dt>
                                    <dd>$83.96</dd>
                                </div>
                                <div>
                                    <dt>Most the customer could pay</dt>
                                    <dd>$130.16</dd>
                                </div>
                            </dl>
                            <p className={styles.note}>
                                The maximum is the estimate plus a 5% weight allowance on cut-to-order items, and never
                                more than $15 over the estimate for the whole order.
                            </p>
                        </aside>
                    </div>

                    <div className={styles.compareGrid}>
                        <article className={`${styles.card} ${styles.compareCardActive}`}>
                            <div className={styles.compareHeader}>
                                <h3 className={styles.cardTitle}>Option 1: Flat Order Deposit (All $50+ Orders)</h3>
                                <span className={styles.compareTagActive}>Active Setup · Recommended</span>
                            </div>
                            <p className={styles.body}>
                                Clean round tiers ($0 / $20 / $40 / $75 / $100) labelled{' '}
                                <strong>Order Deposit (applied to your order)</strong> on every online card order of
                                $50 or more — easy for customers to understand and compliant with Illinois
                                gift-certificate rules.
                            </p>
                            <p className={styles.compareMath}>
                                <strong>Counter math:</strong> Scale reads <strong>$126.40</strong> −{' '}
                                <strong>$40.00</strong> credit = <strong>$86.40</strong> balance. Zero mental math,
                                zero odd cents at the register during a Saturday rush.
                            </p>
                            <ul className={styles.list}>
                                <li>Fastest for staff at pickup — clean whole-dollar credit on every scale ticket.</li>
                                <li>
                                    Drives larger baskets: customers inside a tier see &ldquo;add up to $X more with $0
                                    extra due today.&rdquo;
                                </li>
                                <li>Feels like loaded store credit rather than a fee.</li>
                            </ul>
                        </article>

                        <article className={styles.card}>
                            <div className={styles.compareHeader}>
                                <h3 className={styles.cardTitle}>Option 2: Percentage Deposit (e.g., 25%)</h3>
                                <span className={styles.compareTagAlt}>Alternative · Catering Over $1,500 Only</span>
                            </div>
                            <p className={styles.body}>
                                Takes a flat percentage (such as 25%) of the estimated total at checkout. Useful for
                                large invoiced Catering events over $1,500, but slower for everyday butcher counter
                                pickups.
                            </p>
                            <p className={styles.compareMath}>
                                <strong>The counter math problem:</strong> 25% of a $123.96 estimate is{' '}
                                <strong>$30.99</strong>. When the weighed total is <strong>$126.40</strong>, someone at
                                the counter has to subtract <strong>$30.99</strong> (<strong>$95.41</strong>) and key
                                odd cents into the POS.
                            </p>
                            <div className={styles.compareTableWrap}>
                                <table className={styles.compareTable}>
                                    <thead>
                                        <tr>
                                            <th scope="col">Est. order</th>
                                            <th scope="col">25% deposit</th>
                                            <th scope="col">Flat credit (Opt. 1)</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {PERCENT_SCALE_ROWS.map(row => (
                                            <tr key={row.order}>
                                                <th scope="row">{row.order}</th>
                                                <td className={styles.comparePctVal}>{row.pct25}</td>
                                                <td className={styles.compareFlatVal}>{row.flat}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            <ul className={styles.list}>
                                <li>Creates uneven dollar-and-cent credits ($18.47, $30.99, $54.12) on every ticket.</li>
                                <li>
                                    Someone at the counter has to do math or explain fractional credit balances to
                                    customers waiting in line.
                                </li>
                                <li>
                                    Changes every time a customer adds a $6 rub or sausage pack, adding checkout
                                    friction.
                                </li>
                            </ul>
                        </article>
                    </div>

                    <DepositCompareSimulator />
                </div>
            </section>

            <section id="tax" aria-labelledby="tax-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="tax-heading" className={styles.sectionTitle}>
                            How sales tax is added
                        </h2>
                        <p className={styles.sectionSub}>
                            Illinois taxes groceries and prepared food at very different rates, so the checkout
                            taxes each item by what it is and which store it is picked up from. The rates below are
                            read live from the checkout’s own tax table.
                        </p>
                    </div>
                    <div className={styles.depositGrid}>
                        <div className={styles.tableWrap}>
                            <table className={styles.table}>
                                <thead>
                                    <tr>
                                        <th scope="col">Pickup store</th>
                                        <th scope="col">Groceries</th>
                                        <th scope="col">Hot / prepared food &amp; other items</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {TAX_ROWS.map(row => (
                                        <tr key={row.id}>
                                            <th scope="row">{row.store}</th>
                                            <td className={styles.amount}>{row.grocery}</td>
                                            <td className={styles.amount}>{row.general}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <aside className={styles.card} aria-labelledby="tax-example-heading">
                            <h3 id="tax-example-heading" className={styles.cardTitle}>
                                Example: a mixed order in Northfield
                            </h3>
                            <dl className={styles.example}>
                                <div>
                                    <dt>Steaks and bratwurst (groceries)</dt>
                                    <dd>{money(taxExample.groceryBase)}</dd>
                                </div>
                                <div>
                                    <dt>Italian beef sandwich and a hat</dt>
                                    <dd>{money(taxExample.generalBase)}</dd>
                                </div>
                                <div>
                                    <dt>Tax on groceries ({formatTaxRate(taxExample.groceryRate)})</dt>
                                    <dd>{money(taxExample.groceryTax)}</dd>
                                </div>
                                <div>
                                    <dt>Tax on prepared food &amp; other ({formatTaxRate(taxExample.generalRate)})</dt>
                                    <dd>{money(taxExample.generalTax)}</dd>
                                </div>
                                <div>
                                    <dt>Estimated total</dt>
                                    <dd className={styles.amount}>{money(taxExampleSubtotal + taxExample.tax)}</dd>
                                </div>
                            </dl>
                        </aside>
                    </div>
                    <ul className={styles.list}>
                        <li>
                            <strong>Groceries:</strong> raw meat, poultry, seafood and sausages, deli items by the
                            pound, cold or frozen prepared foods, take-home bakery, produce, dairy and pantry items.
                        </li>
                        <li>
                            <strong>Hot / prepared food &amp; other items:</strong> anything sold hot, made-to-order
                            sandwiches, coffee and other prepared drinks, soft drinks, candy, catering, and merchandise
                            such as hats and charcoal.
                        </li>
                        <li>
                            The site decides from the product name unless the product’s <strong>Sales Tax Category</strong>{' '}
                            is set in Sanity. Set it on anything sold both hot and cold.
                        </li>
                        <li>
                            Tax at checkout is an estimate. The tax the customer pays is worked out on the final
                            weighed total at pickup, at the rates in effect that day.
                        </li>
                        <li>
                            The Order Deposit is a prepayment applied to your order and is not taxed on its own. Buying
                            a gift card is not taxed; a gift card is applied after tax, like any other payment.
                        </li>
                    </ul>
                </div>
            </section>

            <section id="prices" aria-labelledby="prices-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <details className={styles.sectionDetails}>
                        <summary className={styles.sectionSummary}>
                            <div className={styles.sectionSummaryHead}>
                                <h2 id="prices-heading" className={styles.sectionTitle}>
                                    How prices are protected
                                </h2>
                                <p className={styles.sectionSub}>
                                    A shopping cart lives in the customer’s browser, where it can be out of date or
                                    altered. The checkout never relies on it for money.
                                </p>
                            </div>
                            <span className={styles.sectionSummaryPill} aria-hidden="true">
                                {PRICE_PROTECTIONS.length} safeguards ▾
                            </span>
                        </summary>
                        <div className={styles.sectionDetailsBody}>
                            <div className={styles.ledgerList}>
                                {PRICE_PROTECTIONS.map((point, idx) => (
                                    <article key={point.title} className={styles.ledgerRow}>
                                        <span className={styles.ledgerNum}>{String(idx + 1).padStart(2, '0')}</span>
                                        <h3 className={styles.ledgerTitle}>{point.title}</h3>
                                        <p className={styles.body}>{point.body}</p>
                                    </article>
                                ))}
                            </div>
                            <p className={styles.note}>
                                The weight allowance is {Math.round(WEIGHT_TOLERANCE * 100)}% per cut-to-order item,
                                and the whole order can never be more than ${MAX_OVERAGE_CAP} over the estimated
                                subtotal, plus tax.
                            </p>
                        </div>
                    </details>
                </div>
            </section>

            <section id="psychology" aria-labelledby="psychology-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <details className={styles.sectionDetails}>
                        <summary className={styles.sectionSummary}>
                            <div className={styles.sectionSummaryHead}>
                                <h2 id="psychology-heading" className={styles.sectionTitle}>
                                    Why it was built this way
                                </h2>
                                <p className={styles.sectionSub}>
                                    Each choice on the order page has a reason behind it — click to expand all{' '}
                                    {PRINCIPLES.length} design principles.
                                </p>
                            </div>
                            <span className={styles.sectionSummaryPill} aria-hidden="true">
                                {PRINCIPLES.length} principles ▾
                            </span>
                        </summary>
                        <div className={styles.sectionDetailsBody}>
                            <p className={styles.sectionSub}>
                                These are design reasons drawn from consumer research, not measured results from this
                                site yet. The wider research is on the{' '}
                                <Link href="/sales-psychology">sales psychology page</Link>.
                            </p>
                            <div className={styles.ledgerList}>
                                {PRINCIPLES.map((item, idx) => (
                                    <article key={item.principle} className={styles.ledgerRow}>
                                        <span className={styles.ledgerNum}>{String(idx + 1).padStart(2, '0')}</span>
                                        <h3 className={styles.ledgerTitle}>{item.principle}</h3>
                                        <div className={styles.ledgerBodyStack}>
                                            <p className={styles.built}>{item.built}</p>
                                            <p className={styles.body}>{item.why}</p>
                                        </div>
                                    </article>
                                ))}
                            </div>
                            <div className={styles.actions}>
                                <Link href="/online-orders" className="btn btn-primary">
                                    Open the order page
                                </Link>
                            </div>
                        </div>
                    </details>
                </div>
            </section>

            <section id="walk-in" aria-labelledby="walk-in-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <details className={styles.sectionDetails}>
                        <summary className={styles.sectionSummary}>
                            <div className={styles.sectionSummaryHead}>
                                <h2 id="walk-in-heading" className={styles.sectionTitle}>
                                    Walk-in sales at the counter
                                </h2>
                                <p className={styles.sectionSub}>
                                    The same site can ring up a customer standing at the counter, so every sale lands in
                                    one place. The old register stays as the backup.
                                </p>
                            </div>
                            <span className={styles.sectionSummaryPill} aria-hidden="true">
                                {WALK_IN_STEPS.length} steps &amp; hardware ▾
                            </span>
                        </summary>
                        <div className={styles.sectionDetailsBody}>
                    <div className={styles.ledgerList}>
                        {WALK_IN_STEPS.map((point, idx) => (
                            <article key={point.title} className={styles.ledgerRow}>
                                <span className={styles.ledgerNum}>{String(idx + 1).padStart(2, '0')}</span>
                                <h3 className={styles.ledgerTitle}>{point.title}</h3>
                                <p className={styles.body}>{point.body}</p>
                            </article>
                        ))}
                    </div>
                    <div className={styles.tableWrap}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    {WALK_IN_HARDWARE.some(r => hardwarePhoto(r.slug)) && <th scope="col">Photo</th>}
                                    <th scope="col">Hardware</th>
                                    <th scope="col">Approx. cost</th>
                                    <th scope="col">Note</th>
                                </tr>
                            </thead>
                            <tbody>
                                {WALK_IN_HARDWARE.map(row => (
                                    <tr key={row.item}>
                                        {WALK_IN_HARDWARE.some(r => hardwarePhoto(r.slug)) && (
                                        <td className={styles.hardwarePhotoCell}>
                                            {hardwarePhoto(row.slug) && (
                                                // eslint-disable-next-line @next/next/no-img-element
                                                <img
                                                    src={hardwarePhoto(row.slug) ?? ''}
                                                    alt={row.item}
                                                    className={styles.hardwarePhoto}
                                                    loading="lazy"
                                                />
                                            )}
                                        </td>
                                        )}
                                        <th scope="row">
                                            {row.item}
                                            <div>
                                                {row.links.map(l => (
                                                    <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" style={{ display: 'block', marginTop: 6, fontSize: '0.85em', fontWeight: 600, color: 'var(--gold)' }}>
                                                        {l.label} ↗
                                                    </a>
                                                ))}
                                            </div>
                                        </th>
                                        <td>{row.cost}</td>
                                        <td>{row.note}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <h3 className={styles.ledgerTitle}>If the shops don&apos;t have a label-printing scale</h3>
                    <p className={styles.body}>
                        There are two other ways to handle weighed items, listed from least to most change to the app.
                    </p>
                    <div className={styles.ledgerList}>
                        {WALK_IN_NO_LABEL_SCALE.map((point, idx) => (
                            <article key={point.title} className={styles.ledgerRow}>
                                <span className={styles.ledgerNum}>{String(idx + 1).padStart(2, '0')}</span>
                                <h3 className={styles.ledgerTitle}>{point.title}</h3>
                                <p className={styles.body}>{point.body}</p>
                            </article>
                        ))}
                    </div>
                    <p className={styles.note}>
                        To confirm before going live: ask the Illinois Department of Agriculture Weights &amp; Measures
                        program in writing that label-scale barcodes are acceptable at a point of sale; confirm the
                        card-handling category (SAQ C or P2PE) with Stripe; have the accountant check the ST-1 / ST-2
                        mapping; and ask Sean which stores want a reader first. Prices are approximate and should be
                        checked with the vendors.
                    </p>
                        </div>
                    </details>
                </div>
            </section>

            <section id="recovery" aria-labelledby="recovery-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <details className={styles.sectionDetails}>
                        <summary className={styles.sectionSummary}>
                            <div className={styles.sectionSummaryHead}>
                                <h2 id="recovery-heading" className={styles.sectionTitle}>
                                    Backups, security and what happens when something breaks
                                </h2>
                                <p className={styles.sectionSub}>
                                    Nothing in this setup backs up the shop&apos;s data on its own, and the card readers
                                    can&apos;t take payments offline. Click to expand what is built, what to do by hand,
                                    Paper Mode, and restore steps.
                                </p>
                            </div>
                            <span className={styles.sectionSummaryPill} aria-hidden="true">
                                {RECOVERY_DONE.length} built · {RECOVERY_HAND.length} by hand ▾
                            </span>
                        </summary>
                        <div className={styles.sectionDetailsBody}>

                    <div className={styles.ledgerList}>
                        {RECOVERY_TOP.map((point, idx) => (
                            <article key={point.title} className={styles.ledgerRow}>
                                <span className={styles.ledgerNum}>{String(idx + 1).padStart(2, '0')}</span>
                                <h3 className={styles.ledgerTitle}>{point.title}</h3>
                                <p className={styles.body}>{point.body}</p>
                            </article>
                        ))}
                    </div>

                    <h3 className={styles.ledgerTitle}>Built into the system so far</h3>
                    <p className={styles.body}>
                        These were built and pass the type check. They have not yet been run against the live site, and the
                        scheduled backup can&apos;t run until its storage bucket and keys are added.
                    </p>
                    <div className={styles.tableWrap}>
                        <table className={styles.table}>
                            <thead>
                                <tr><th scope="col">Done</th><th scope="col">What it does</th></tr>
                            </thead>
                            <tbody>
                                {RECOVERY_DONE.map(([a, b]) => (
                                    <tr key={a}><th scope="row">{a}</th><td>{b}</td></tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {RECOVERY_TODO.length > 0 && (
                        <>
                            <h3 className={styles.ledgerTitle}>Still to build</h3>
                            <div className={styles.tableWrap}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr><th scope="col">Next</th><th scope="col">Why</th></tr>
                                    </thead>
                                    <tbody>
                                        {RECOVERY_TODO.map(([a, b]) => (
                                            <tr key={a}><th scope="row">{a}</th><td>{b}</td></tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </>
                    )}

                    <h3 className={styles.ledgerTitle}>To do by hand in each service&apos;s dashboard</h3>
                    <div className={styles.tableWrap}>
                        <table className={`${styles.table} ${styles.handTable}`}>
                            <thead>
                                <tr>
                                    <th scope="col">Task</th>
                                    <th scope="col">Who</th>
                                    <th scope="col">Effort</th>
                                    <th scope="col">When</th>
                                    <th scope="col">Quick Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {RECOVERY_HAND.map(item => (
                                    <tr key={item.task}>
                                        <th scope="row">{item.task}</th>
                                        <td className={styles.ownerCell}>{item.owner}</td>
                                        <td>{item.effort}</td>
                                        <td>{item.when}</td>
                                        <td>
                                            <div className={styles.taskActionGroup}>
                                                {item.actions.map(act =>
                                                    act.external ? (
                                                        <a
                                                            key={act.label}
                                                            href={act.href}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className={styles.taskActionBtn}
                                                        >
                                                            {act.label}
                                                        </a>
                                                    ) : act.href.startsWith('/api/') || act.href.startsWith('#') ? (
                                                        <a key={act.label} href={act.href} className={styles.taskActionBtn}>
                                                            {act.label}
                                                        </a>
                                                    ) : (
                                                        <Link key={act.label} href={act.href} className={styles.taskActionBtn}>
                                                            {act.label}
                                                        </Link>
                                                    )
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    <p className={styles.note}>
                        Rolling back a bad deploy in Netlify (Deploys, pick the last good one, Publish deploy) restores the
                        code in seconds, but it does not undo data already saved in Sanity. Stripe also keeps its own record
                        of every card payment, so paid orders can be rebuilt from it. Cash sales exist only in Sanity and on
                        paper, which is why the daily close-out copy and paper tickets matter.
                    </p>

                    <h3 className={styles.ledgerTitle}>Paper Mode at the counter</h3>
                    <p className={styles.body}>Print this and keep it at both registers with numbered duplicate ticket pads (for example NF-0001 and WK-0001).</p>
                    <div className={styles.ledgerList}>
                        {RECOVERY_PAPER.map((point, idx) => (
                            <article key={point.title} className={styles.ledgerRow}>
                                <span className={styles.ledgerNum}>{String(idx + 1).padStart(2, '0')}</span>
                                <h3 className={styles.ledgerTitle}>{point.title}</h3>
                                <p className={styles.body}>{point.body}</p>
                            </article>
                        ))}
                    </div>

                    <h3 className={styles.ledgerTitle}>Never charging twice</h3>
                    <p className={styles.body}>
                        Every walk-in card charge reuses the same open payment for that sale, so a retry can&apos;t create a
                        second one. Before re-sending to a reader, the system checks the existing payment&apos;s status. Stripe
                        retries failed notifications for up to three days, so each Stripe event ID is now recorded and a
                        repeat is ignored. A nightly check emails the shop any Stripe payment that has no matching order.
                    </p>

                    <h3 className={styles.ledgerTitle}>Rules that apply (confirm with the accountant and an attorney)</h3>
                    <div className={styles.ledgerList}>
                        <article className={styles.ledgerRow}>
                            <span className={styles.ledgerNum}>01</span>
                            <h3 className={styles.ledgerTitle}>Card security (PCI)</h3>
                            <p className={styles.body}>For card readers Stripe asks for the SAQ C form, and online checkout through Stripe is normally SAQ A; Stripe&apos;s Dashboard assigns the exact one. Never store card numbers, security codes or magnetic-stripe data anywhere, including on paper tickets during an outage. Storing the Stripe payment ID, card brand and last 4 digits is fine. The form is completed each year in the Stripe Dashboard.</p>
                        </article>
                        <article className={styles.ledgerRow}>
                            <span className={styles.ledgerNum}>02</span>
                            <h3 className={styles.ledgerTitle}>Tax records</h3>
                            <p className={styles.body}>The Illinois Department of Revenue says to keep sales records for three and a half years after the last return filed, including daily records of gross sales, with taxable and non-taxable sales distinguished. It also says records must be kept in Illinois unless it gives written permission otherwise, so ask the accountant whether cloud storage counts. Keeping seven years covers every case.</p>
                        </article>
                        <article className={styles.ledgerRow}>
                            <span className={styles.ledgerNum}>03</span>
                            <h3 className={styles.ledgerTitle}>Data breach notice</h3>
                            <p className={styles.body}>Illinois&apos; Personal Information Protection Act requires reasonable security and notice to affected Illinois residents without unreasonable delay. If more than 500 residents are affected, the Attorney General must be told no later than the residents. Contain it first (revoke keys, sign everyone out, roll back), keep the logs, call the insurer&apos;s breach line if there is one, then an attorney.</p>
                        </article>
                        <article className={styles.ledgerRow}>
                            <span className={styles.ledgerNum}>04</span>
                            <h3 className={styles.ledgerTitle}>Customer names, phones and texts</h3>
                            <p className={styles.body}>Illinois has no general privacy law yet (a 2026 bill passed the Senate and stalled), and a name with a phone number is not &quot;personal information&quot; under the breach law, so keeping them for order history is allowed. The real risks are texting for marketing without separate written consent, and showing someone&apos;s order history to a stranger who types in their number. That is why old counter orders are linked only after a texted code, and why marketing needs its own opt-in. Names and phones are removed from counter orders after 24 months. Have an Illinois attorney confirm.</p>
                        </article>
                    </div>

                    <h3 className={styles.ledgerTitle}>People and process</h3>
                    <div className={styles.ledgerList}>
                        <article className={styles.ledgerRow}>
                            <span className={styles.ledgerNum}>01</span>
                            <h3 className={styles.ledgerTitle}>Two owners on everything</h3>
                            <p className={styles.body}>Sean holds the owner role on the domain registrar, Google Workspace, Stripe, Netlify, Sanity, GitHub, Resend, Bird and the password manager. Mikey is a second admin on all of them. A sealed envelope in the shop safe (and a copy at Sean&apos;s home) holds the recovery codes and the password-manager emergency kit.</p>
                        </article>
                        <article className={styles.ledgerRow}>
                            <span className={styles.ledgerNum}>02</span>
                            <h3 className={styles.ledgerTitle}>Handover documents</h3>
                            <p className={styles.body}>The repo now has docs/ARCHITECTURE.md, docs/RUNBOOK.md and docs/VENDORS.md next to the existing counter outage procedure, so a competent contractor can take over in about a day.</p>
                        </article>
                        <article className={styles.ledgerRow}>
                            <span className={styles.ledgerNum}>03</span>
                            <h3 className={styles.ledgerTitle}>Changing the system safely</h3>
                            <p className={styles.body}>Use preview deploys for every change, with live keys scoped to Production only. Deploy after close or before open, never before a holiday rush. Keep a maintenance switch that pauses online ordering. Before real payments go live, run a real $1 sale and refund at each store, check close-out and tax against a hand calculation, complete the card-security forms, confirm backups are running and a restore has been tested, and replace all earlier test keys.</p>
                        </article>
                    </div>

                    <h3 className={styles.ledgerTitle}>Quarterly recovery practice (about 2 hours, after close)</h3>
                    <ul className={styles.body}>
                        {RECOVERY_DRILL.map(item => (
                            <li key={item}>{item}</li>
                        ))}
                    </ul>

                    <h3 className={styles.ledgerTitle}>Cost</h3>
                    <div className={styles.tableWrap}>
                        <table className={`${styles.table} ${styles.costTable}`}>
                            <thead>
                                <tr>
                                    <th scope="col">Service</th>
                                    <th scope="col">What it is for</th>
                                    <th scope="col">Per month</th>
                                </tr>
                            </thead>
                            <tbody>
                                {RECOVERY_COST.map(row => (
                                    <tr key={row.item}>
                                        <th scope="row">{row.item}</th>
                                        <td>{row.why}</td>
                                        <td className={styles.costAmount}>{costRange(row.low, row.high)}</td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <th scope="row" colSpan={2}>Total</th>
                                    <td className={styles.costAmount}>
                                        {costRange(
                                            RECOVERY_COST.reduce((n, r) => n + r.low, 0),
                                            RECOVERY_COST.reduce((n, r) => n + r.high, 0)
                                        )}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                    <p className={styles.note}>
                        Prices come from vendor pages and change; recheck at purchase. Sanity&apos;s free plan
                        only offers public datasets, so a private dataset means the paid plan.
                    </p>
                        </div>
                    </details>
                </div>
            </section>

            <section id="small-stuff" aria-labelledby="small-stuff-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <details className={styles.sectionDetails}>
                        <summary className={styles.sectionSummary}>
                            <div className={styles.sectionSummaryHead}>
                                <h2 id="small-stuff-heading" className={styles.sectionTitle}>
                                    Peanut butter, lemons and the small-stuff trip
                                </h2>
                                <p className={styles.sectionSub}>
                                    Pickup &amp; Pay can fix a problem the shop already has: people stop in for one
                                    small item because nothing else is nearby. Click to expand the proposal.
                                </p>
                            </div>
                            <span className={styles.sectionSummaryPill} aria-hidden="true">
                                {SMALL_STUFF_STEPS.length} ideas ▾
                            </span>
                        </summary>
                        <div className={styles.sectionDetailsBody}>
                            <div className={styles.ledgerList}>
                                {SMALL_STUFF_STEPS.map((point, idx) => (
                                    <article key={point.title} className={styles.ledgerRow}>
                                        <span className={styles.ledgerNum}>{String(idx + 1).padStart(2, '0')}</span>
                                        <h3 className={styles.ledgerTitle}>{point.title}</h3>
                                        <p className={styles.body}>{point.body}</p>
                                    </article>
                                ))}
                            </div>
                        </div>
                    </details>
                </div>
            </section>

            <section id="email" aria-labelledby="email-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="email-heading" className={styles.sectionTitle}>
                            How email will be set up
                        </h2>
                        <p className={styles.sectionSub}>
                            This is the plan for the shop’s email, from the website’s order emails to every employee’s
                            inbox. It describes what will be set up. None of it is live yet.
                        </p>
                    </div>
                    <div className={styles.tableWrap}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th scope="col">Address</th>
                                    <th scope="col">Purpose</th>
                                    <th scope="col">Where it is used on the site</th>
                                </tr>
                            </thead>
                            <tbody>
                                {EMAIL_ADDRESSES.map(row => (
                                    <tr key={row.address}>
                                        <th scope="row">{row.address}</th>
                                        <td>{row.purpose}</td>
                                        <td>{row.where}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className={styles.ledgerList}>
                        {EMAIL_STEPS.map((point, idx) => (
                            <article key={point.title} className={styles.ledgerRow}>
                                <span className={styles.ledgerNum}>{String(idx + 1).padStart(2, '0')}</span>
                                <h3 className={styles.ledgerTitle}>{point.title}</h3>
                                <p className={styles.body}>{point.body}</p>
                            </article>
                        ))}
                    </div>
                    <p className={styles.note}>
                        Also planned: giftcards@, jobs@, wholesale@ and billing@ as the need comes up, and an internal
                        address for the security reports. Every address ends in @hofherrmeatco.com.
                    </p>
                </div>
            </section>

            <section id="depot-social-video" aria-labelledby="depot-social-video-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="depot-social-video-heading" className={styles.sectionTitle}>
                            Social Media &amp; Promo Videos (With Sound)
                        </h2>
                        <p className={styles.sectionSub}>
                            Shown here in widescreen 16×9 with full audio — every spot can be built out and delivered for
                            every media platform size: vertical 9×16 (Instagram Reels, TikTok, Stories &amp; YouTube Shorts),
                            portrait 4×5 and square 1×1 (Instagram &amp; Facebook feeds), and widescreen 16×9 (YouTube,
                            website, and in-store TV screens).
                        </p>
                    </div>
                    <div className={styles.videoGridTwo}>
                        <div className={styles.videoCol}>
                            <h3 className={styles.cardTitle}>The Depot — Italian Beef (17s)</h3>
                            <p className={styles.body}>
                                Widescreen social spot for Hofherr Meat Co. at The Depot featuring Italian Beef.
                            </p>
                            <div className={styles.videoFrame}>
                                <video
                                    className={styles.video}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    poster="/images/checkout-details/italian-beef-depot-poster.jpg"
                                    aria-label="Hofherr Italian Beef Depot widescreen social media video with sound"
                                >
                                    <source src="/videos/italian-beef-depot-social.mp4" type="video/mp4" />
                                    <track kind="captions" srcLang="en" label="English captions" />
                                </video>
                            </div>
                        </div>

                        <div className={styles.videoCol}>
                            <h3 className={styles.cardTitle}>Hofherr Specials — Weekly Promo (18s)</h3>
                            <p className={styles.body}>
                                Widescreen promotional ad highlighting Hofherr Meat Co.&apos;s weekly specials &amp; rotisserie dinners.
                            </p>
                            <div className={styles.videoFrame}>
                                <video
                                    className={styles.video}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    poster="/images/checkout-details/hofherr-specials-ad-poster.jpg"
                                    aria-label="Hofherr Meat Co. Weekly Specials 16x9 widescreen video ad with sound"
                                >
                                    <source src="/videos/hofherr-specials-ad-16x9.mp4" type="video/mp4" />
                                    <track kind="captions" srcLang="en" label="English captions" />
                                </video>
                            </div>
                        </div>
                    </div>
                    <div className={styles.qrGridTwo}>
                        <div className={styles.qrDemoCard}>
                            <div className={styles.qrImageWrap}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={depotQrDataUrl}
                                    alt="Scan QR code to open The Depot menu and add Italian Beef Sandwich directly to your cart"
                                    className={styles.qrImage}
                                />
                                <span className={styles.qrImageCaption}>Scan → Order Beef</span>
                            </div>
                            <div className={styles.qrBody}>
                                <h3 className={styles.qrTitle}>
                                    📱 Live QR: The Depot — Italian Beef
                                </h3>
                                <p className={styles.qrDesc}>
                                    Point your phone camera at this QR code (or click test below) to jump straight to The Depot and add an Italian Beef Sandwich:
                                </p>
                                <code className={styles.qrUrlChip}>{depotItalianBeefPath}</code>
                                <ol className={styles.qrSteps}>
                                    <li>
                                        <strong>Switches store automatically</strong> to <strong>The Depot (Winnetka)</strong> via <code>store=depot</code>.
                                    </li>
                                    <li>
                                        <strong>Auto-adds Italian Beef Sandwich ($14.99)</strong> straight into the cart via <code>add=Italian Beef Sandwich</code>.
                                    </li>
                                    <li>
                                        <strong>Opens the cart drawer ready for pickup</strong> — works on videos, posters, table tents, or flyers.
                                    </li>
                                </ol>
                                <div className={styles.qrActions}>
                                    <Link href={depotItalianBeefPath} className={styles.qrCta}>
                                        🥖 Test QR Link → Add Italian Beef
                                    </Link>
                                </div>
                            </div>
                        </div>

                        <div className={styles.qrDemoCard}>
                            <div className={styles.qrImageWrap}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    src={depotChickenQrDataUrl}
                                    alt="Scan QR code to open The Depot menu and add Rotisserie Chicken directly to your cart"
                                    className={styles.qrImage}
                                />
                                <span className={styles.qrImageCaption}>Scan → Order Chicken</span>
                            </div>
                            <div className={styles.qrBody}>
                                <h3 className={styles.qrTitle}>
                                    📱 Live QR: The Depot — Rotisserie Chicken
                                </h3>
                                <p className={styles.qrDesc}>
                                    Point your phone camera at this QR code (or click test below) to jump straight to The Depot and add a whole Rotisserie Chicken:
                                </p>
                                <code className={styles.qrUrlChip}>{depotChickenPath}</code>
                                <ol className={styles.qrSteps}>
                                    <li>
                                        <strong>Switches store automatically</strong> to <strong>The Depot (Winnetka)</strong> via <code>store=depot</code>.
                                    </li>
                                    <li>
                                        <strong>Auto-adds Rotisserie Chicken ($22.99)</strong> straight into the cart via <code>add=Rotisserie Chicken</code>.
                                    </li>
                                    <li>
                                        <strong>Opens the cart drawer ready for pickup</strong> — works for any cut, sandwich, rotisserie dinner, or holiday roast.
                                    </li>
                                </ol>
                                <div className={styles.qrActions}>
                                    <Link href={depotChickenPath} className={styles.qrCta}>
                                        🍗 Test QR Link → Add Rotisserie Chicken
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section id="what-if" aria-labelledby="what-if-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <details className={styles.sectionDetails}>
                        <summary className={styles.sectionSummary}>
                            <div className={styles.sectionSummaryHead}>
                                <h2 id="what-if-heading" className={styles.sectionTitle}>
                                    &quot;What if&quot; table
                                </h2>
                                <p className={styles.sectionSub}>
                                    Recovery time is how fast it should be working again. Data loss is how much we can
                                    afford to lose. Click to expand all {RECOVERY_WHATIF.length} scenarios.
                                </p>
                            </div>
                            <span className={styles.sectionSummaryPill} aria-hidden="true">
                                {RECOVERY_WHATIF.length} scenarios ▾
                            </span>
                        </summary>
                        <div className={styles.sectionDetailsBody}>
                            <div className={styles.tableWrap}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr>
                                            <th scope="col">What if</th>
                                            <th scope="col">How we notice</th>
                                            <th scope="col">Customer-facing fallback</th>
                                            <th scope="col">Recovery steps</th>
                                            <th scope="col">Who</th>
                                            <th scope="col">Back in</th>
                                            <th scope="col">Data lost</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {RECOVERY_WHATIF.map(row => (
                                            <tr key={row[0]}>
                                                <th scope="row">{row[0]}</th>
                                                <td>{row[1]}</td>
                                                <td>{row[2]}</td>
                                                <td>{row[3]}</td>
                                                <td>{row[4]}</td>
                                                <td>{row[5]}</td>
                                                <td>{row[6]}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </details>
                </div>
            </section>

            <section id="risks-ranked" aria-labelledby="risks-ranked-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <details className={styles.sectionDetails}>
                        <summary className={styles.sectionSummary}>
                            <div className={styles.sectionSummaryHead}>
                                <h2 id="risks-ranked-heading" className={styles.sectionTitle}>
                                    What could go wrong, ranked
                                </h2>
                                <p className={styles.sectionSub}>
                                    Live monitoring, prevention toggles, and 1-click response buttons for all{' '}
                                    {RECOVERY_RISKS.length} scenarios are built into Admin Tools → Safety &amp; Alerts.
                                </p>
                            </div>
                            <span className={styles.sectionSummaryPill} aria-hidden="true">
                                {RECOVERY_RISKS.length} scenarios ▾
                            </span>
                        </summary>
                        <div className={styles.sectionDetailsBody}>
                            <p className={styles.sectionSub}>
                                Open{' '}
                                <Link href="/admin?tab=safety">Admin Tools → Safety &amp; Alerts</Link> for live
                                status checks, prevention toggles, and 1-click response actions.
                            </p>
                            <div className={styles.tableWrap}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr>
                                            <th scope="col">#</th>
                                            <th scope="col">Scenario</th>
                                            <th scope="col">Impact</th>
                                            <th scope="col">Why</th>
                                            <th scope="col">How it is solved</th>
                                            <th scope="col">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {RECOVERY_RISKS.map(([n, a, b, c]) => (
                                            <tr key={n}>
                                                <td>{n}</td>
                                                <th scope="row">{a}</th>
                                                <td>{b}</td>
                                                <td>{c}</td>
                                                <td>{RISK_SOLUTIONS[n]?.[0]}</td>
                                                <td>{RISK_SOLUTIONS[n]?.[1]}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </details>
                </div>
            </section>

            <section id="legal" aria-labelledby="legal-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <details className={styles.sectionDetails}>
                        <summary className={styles.sectionSummary}>
                            <div className={styles.sectionSummaryHead}>
                                <h2 id="legal-heading" className={styles.sectionTitle}>
                                    What the customer is told and agrees to
                                </h2>
                                <p className={styles.sectionSub}>
                                    Charging a saved card later for an amount that is not fixed at checkout only works
                                    when the customer knows the terms first. Click to expand all {DISCLOSURES.length}{' '}
                                    disclosures &amp; exact checkbox wording.
                                </p>
                            </div>
                            <span className={styles.sectionSummaryPill} aria-hidden="true">
                                {DISCLOSURES.length} disclosures ▾
                            </span>
                        </summary>
                        <div className={styles.sectionDetailsBody}>
                            <div className={styles.ledgerList}>
                                {DISCLOSURES.map((point, idx) => (
                                    <article key={point.title} className={styles.ledgerRow}>
                                        <span className={styles.ledgerNum}>{String(idx + 1).padStart(2, '0')}</span>
                                        <h3 className={styles.ledgerTitle}>{point.title}</h3>
                                        <p className={styles.body}>{point.body}</p>
                                    </article>
                                ))}
                            </div>
                            <div className={styles.card}>
                                <h3 className={styles.cardTitle}>The exact words next to the checkbox</h3>
                                <p className={styles.body}>
                                    <strong>Orders $50 or more (example: $40 deposit, $130.16 maximum):</strong> &ldquo;
                                    {consentExample}&rdquo;
                                </p>
                                <p className={styles.body}>
                                    <strong>Card saved only, nothing charged (example: $46.20 maximum):</strong> &ldquo;
                                    {consentExampleNoDeposit}&rdquo;
                                </p>
                                <p className={styles.note}>
                                    The same wording is saved with the order, along with the time it was agreed to, the
                                    credit amount and the maximum total.
                                </p>
                            </div>
                        </div>
                    </details>
                </div>
            </section>
        </main>
    );
}
