'use client';

import Image from 'next/image';
import { useEffect, useMemo, useRef, useState } from 'react';
import styles from './page.module.css';
/* Real storefront styles, so the sidebar and category header match /online-orders exactly. */
import shop from '../online-orders/page.module.css';

/* ─────────────────────────────────────────────────────────────────────────
   Deposit checkout prototype (demo only — nothing is charged or saved).

   Flow: customer pays a deposit on the ESTIMATED price → butcher enters the
   actual weight after cutting → balance (true price − deposit) is charged
   to the saved card → customer gets a text with the final numbers.
   ───────────────────────────────────────────────────────────────────────── */

type StoreId = 'butcher' | 'depot';
/** shop → paid (being cut) → ready (waiting for pickup, nothing entered yet) → done (weighed and charged at the counter). */
type Stage = 'shop' | 'paid' | 'ready' | 'done';

interface Product {
    id: string;
    name: string;
    desc: string;
    anchor?: string;
    image: string;
    pricePerLb: number;
    /** Standard weight of one piece, in pounds. */
    stdLb: number;
    /** Quantity added on the first Add to Cart click. */
    defaultQty: number;
    /** What one piece is called, for the weight disclosure. */
    piece: string;
}

const PRODUCTS: Product[] = [
    {
        id: 'filet',
        name: 'Filet Mignon',
        desc: 'Standard Prime Filet is 8oz.',
        anchor: '~$25 per 8oz filet vs. $64 steakhouse',
        image: 'https://cdn.sanity.io/images/a2p2fvte/production/7bbaa1b6a2cfbd340ef6d10d1f55b3d71435e958-360x270.jpg',
        pricePerLb: 46.99,
        stdLb: 0.5,
        defaultQty: 2,
        piece: 'filet',
    },
    {
        id: 'ribeye',
        name: 'Boneless Ribeye',
        desc: 'Standard 1.25" cut, approx. 1 lb.',
        anchor: '~$16/serving vs. $68 steakhouse',
        image: 'https://cdn.sanity.io/images/a2p2fvte/production/0a0491ea712d1d956807254022af2dcba3d8f81b-270x360.jpg',
        pricePerLb: 40.99,
        stdLb: 1,
        defaultQty: 1,
        piece: 'steak',
    },
    {
        id: 'porterhouse',
        name: 'Porterhouse',
        desc: 'Standard 1.25" cut, approx. 2 lbs.',
        image: 'https://cdn.sanity.io/images/a2p2fvte/production/2dd4a85ec81dc869f450c331bbb5cffd6fc77bd3-319x360.jpg',
        pricePerLb: 40.99,
        stdLb: 2,
        defaultQty: 1,
        piece: 'steak',
    },
    {
        id: 'flat-iron',
        name: 'Flat Iron Steak',
        desc: 'Second most tender cut, approx. 1 lb.',
        image: 'https://cdn.sanity.io/images/a2p2fvte/production/f2278856b6ea7d1fec320ec6cffd2558a2f9b6d8-270x360.jpg',
        pricePerLb: 20.99,
        stdLb: 1,
        defaultQty: 1,
        piece: 'steak',
    },
];

const STORES: Record<StoreId, string> = {
    butcher: 'The Butcher Shop, Northfield',
    depot: 'The Depot, Winnetka',
};

/** Same categories and icons as the live /online-orders sidebar (only Beef has demo items). */
const SHOP_CATEGORIES = [
    { id: 'beef', label: 'Beef', icon: '/icons/cow.png' },
    { id: 'pork', label: 'Pork', icon: '/icons/pig.png' },
    { id: 'chicken', label: 'Chicken', icon: '/icons/chicken.png' },
    { id: 'sausage', label: 'Sausage', icon: '/icons/suage.png' },
    { id: 'deli', label: 'Deli Meat & Cheese', icon: '/icons/hamcheese.png' },
    { id: 'prepared', label: 'Prepared Foods', icon: '/icons/prepared.png' },
    { id: 'lamb', label: 'Lamb', icon: '/icons/lamb.png' },
    { id: 'seafood', label: 'Seafood', icon: '/icons/fish.png' },
    { id: 'veal', label: 'Veal', icon: '/icons/veal.png' },
    { id: 'turkey', label: 'Turkey', icon: '/icons/turkey.png' },
    { id: 'duck', label: 'Duck', icon: '/icons/duck.png' },
    { id: 'game', label: 'Game', icon: '/icons/game.png' },
    { id: 'soups', label: 'Soups & Stocks', icon: '/icons/stocksoup.png' },
    { id: 'catering', label: 'Catering', icon: '/icons/catering.png' },
];

/**
 * Fixed-price add-ons that go with a steak order (real items and prices from the order page).
 * `pairs` lists the cuts each one goes with; 'any' means every cut.
 */
const ADDONS: { id: string; name: string; price: number; tag: string; pairs: string[] | 'any' }[] = [
    { id: 'compound-butter', name: 'House Compound Butter', price: 6.99, tag: 'Steak finish', pairs: 'any' },
    { id: 'dougies-rub', name: 'Uncle Dougie’s Rub', price: 8.99, tag: 'Pitmaster rub', pairs: ['ribeye', 'porterhouse', 'flat-iron'] },
    { id: 'twice-baked', name: 'Twice Baked Potatoes', price: 4.99, tag: 'Steakhouse side', pairs: 'any' },
    { id: 'mac-small', name: 'Small Pimento Mac n Cheese', price: 8.99, tag: 'Side', pairs: 'any' },
    { id: 'mac-large', name: 'Large Pimento Mac n Cheese', price: 14.99, tag: 'Side for the table', pairs: 'any' },
    { id: 'dijonnaise', name: 'Bacon Fat Dijonnaise', price: 10.99, tag: 'Steak sauce', pairs: ['filet', 'flat-iron'] },
];
/** How many "goes with your order" suggestions to show at once. */
const MAX_SUGGESTIONS = 3;

const DEPOSIT_OPTIONS = [0.25, 0.5, 0.75];
type DepositMode = 'tiers' | 'percent';
/** Fixed deposit by order size. `under` is the top of each band; the last band has no top. */
const DEPOSIT_TIERS = [
    { under: 50, deposit: 0, label: 'Under $50' },
    { under: 100, deposit: 20, label: '$50 to $100' },
    { under: 200, deposit: 40, label: '$100 to $200' },
    { under: 400, deposit: 75, label: '$200 to $400' },
    { under: Infinity, deposit: 100, label: 'Over $400' },
];
/** A cut may run this far over the ordered weight before it is trimmed / capped. */
const WEIGHT_TOLERANCE = 0.1;
const INITIAL_CART: Record<string, number> = { filet: 2 };

const STORE_ADDRESS: Record<StoreId, string> = {
    butcher: '300 Happ Rd, Northfield, IL 60093',
    depot: '754 Elm St, Winnetka, IL 60093',
};
const STORE_SHORT: Record<StoreId, string> = { butcher: 'Northfield', depot: 'the Depot' };
/** Sample pickup window for the demo — the real page would use the scheduled slot. */
const PICKUP_WINDOW = 'Friday after 2pm';
/** Free add-on once the estimate reaches this amount. */
const FREE_ADD = { threshold: 100, name: 'beef tallow' };
const EXAMPLE_WEIGHTS = [
    { label: 'Runs heavy', factor: 1.06 },
    { label: 'Runs light', factor: 0.96 },
    { label: 'Over the max', factor: 1.13 },
];
/** How long Sean's bubble stays up before moving to the next step. */
const CHEER_MS = 1800;
const TRACKER_STEPS = ['Order placed', 'On the block', 'Ready for pickup'];

/** Plain-English reasoning behind each choice, shown to the client at the bottom. */
const LOGIC_GROUPS = [
    {
        title: 'The weight problem',
        points: [
            {
                lead: 'Charge after weighing.',
                body: 'Hand-cut meat never lands on the exact weight, so checkout shows an estimate and the real charge happens once the order is weighed. Big grocers like Kroger and Safeway handle weighed items the same way.',
            },
            {
                lead: 'Nothing to enter before pickup.',
                body: 'Staff only tap Mark ready. Weighing and charging happen at the counter when the customer arrives, the way the shop already works, so online orders add almost no extra work.',
            },
            {
                lead: 'The cost of doing it this way.',
                body: 'The customer doesn’t know the final price ahead of time, only the estimate and the most it can be. And if staff ring the order up on the shop register instead of this dashboard, someone has to subtract the deposit by hand.',
            },
            {
                lead: 'Price lock.',
                body: 'A cut can run up to 10% over what was ordered. The customer sees the most they could pay before ordering and is never charged more, which removes the fear of a surprise charge.',
            },
            {
                lead: 'Say it on every item.',
                body: 'A small line under each product spells out the weight, the estimate and the maximum, so nobody is surprised later.',
            },
        ],
    },
    {
        title: 'The deposit',
        points: [
            {
                lead: 'Money down before the knife.',
                body: 'The shop has something in hand before cutting, and customers who have paid anything almost always show up.',
            },
            {
                lead: 'Fixed tiers over a percentage.',
                body: '“$20 deposit” is one round number. A percentage gives odd amounts that change with every item added and make people stop to do math.',
            },
            {
                lead: 'No deposit under $50.',
                body: 'Quick weeknight orders stay one click. The card is saved and charged after weighing.',
            },
            {
                lead: 'Capped at $100.',
                body: 'Half of a $600 holiday order up front scares people off. A cap keeps big orders easy to say yes to.',
            },
        ],
    },
    {
        title: 'Before they pay',
        points: [
            {
                lead: 'Default quantity that makes sense.',
                body: 'The filet starts at 2, not 1. Most people keep the default.',
            },
            {
                lead: 'Suggest what goes with it.',
                body: 'Under the free-gift line, the order box offers up to three things that pair with what is in the cart, picked to close the gap, each one tap to add. People add what is put in front of them at the right moment.',
            },
            {
                lead: 'Free-add threshold.',
                body: '“Add $12 more and we’ll include beef tallow.” A small gift moves order size more than a discount does.',
            },
        ],
    },
    {
        title: 'At the button',
        points: [
            {
                lead: 'Name the person.',
                body: '“Sean Hofherr and his butchers cut this fresh for you,” with his photo, sits near the button. A person doing work for you is harder to walk away from than a website.',
            },
            {
                lead: 'Show the pickup time.',
                body: '“Ready Friday after 2pm at Northfield.” A specific time makes it feel booked, like a reservation.',
            },
            {
                lead: 'Fewer choices.',
                body: 'One card on file, one button. Every extra field loses buyers.',
            },
        ],
    },
    {
        title: 'After they pay',
        points: [
            {
                lead: 'A price lock instead of a final price.',
                body: 'Before pickup the customer knows the estimate and the most it can be. The exact total is set at the counter, in front of them, so there is no surprise.',
            },
            {
                lead: 'Progress they can watch.',
                body: 'The order tracker (placed, on the block, ready). Watching it move builds anticipation and cuts “is it ready” calls.',
            },
            {
                lead: 'Good news framing on the final price.',
                body: 'When the cut comes in light, lead with it: “Came in under estimate, you saved $4.20.”',
            },
            {
                lead: 'Round down in their favor.',
                body: 'If a cut is a hair over the max, bill the max and say “the extra’s on us.” It costs cents and gets talked about.',
            },
            {
                lead: 'Tie it to the profile.',
                body: '“Filet unlocked on your butcher chart” at pickup gives them a reason to order a different cut next time.',
            },
        ],
    },
    {
        title: 'What gets sent out',
        points: [
            {
                lead: 'Texts say what just happened.',
                body: 'Deposit paid, order ready, the receipt at pickup, and the butcher chart after. Short, and only when something changes.',
            },
            {
                lead: 'Emails are the paper trail.',
                body: 'One confirmation when they order and one final receipt after pickup showing the actual weight, so the customer can always check what they paid for.',
            },
            {
                lead: 'Extra messages only when needed.',
                body: 'A declined card or a cancelled order gets its own plain message, with no blame and a clear next step.',
            },
        ],
    },
];

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) => `$${n.toFixed(2)}`;
const pounds = (n: number) => `${round2(n)} lb`;

interface EmailPreviewProps {
    label: string;
    sent: boolean;
    subject: string;
    eyebrow: string;
    headlineWhite: string;
    headlineRed: string;
    lead: string;
    pickup: string;
    rows: { id: string; title: string; note: string; amount: string }[];
    totals: { label: string; value: string; strong?: boolean; muted?: boolean }[];
    steps?: { title: string; desc: string }[];
    perk?: string;
    cta: string;
    ctaHref: string;
    /** Index of the tracker step the order is on when this email goes out. */
    progress: number;
    note: string;
}

/** Full email as the customer sees it, laid out like the site's real order emails. */
function EmailPreview(props: EmailPreviewProps) {
    return (
        <article className={styles.email} aria-label={props.label}>
            <div className={styles.msgLabel}>
                <span className={styles.kicker}>{props.label}</span>
                <span className={`${styles.chip} ${props.sent ? styles.chipSent : ''}`}>{props.sent ? 'Sent' : 'Not yet'}</span>
            </div>
            <div className={styles.emailHead}>
                <span>From: Hofherr Meat Co.</span>
                <span>To: the customer’s email</span>
                <strong>{props.subject}</strong>
            </div>
            <div className={styles.mailCanvas}>
                <div className={styles.mailCard}>
                    <div className={styles.mailMast}>
                        <div className={styles.mailEyebrow}>{props.eyebrow}</div>
                        <p className={styles.mailHeadline}>
                            {props.headlineWhite}
                            <span>{props.headlineRed}</span>
                        </p>
                        <p className={styles.mailLead}>{props.lead}</p>
                    </div>
                    <div className={styles.mailSection}>
                        <ol className={styles.mailTracker} aria-label="Order progress">
                            {TRACKER_STEPS.map((step, i) => (
                                <li
                                    key={step}
                                    className={`${i < props.progress ? styles.mailTrackerDone : ''} ${i === props.progress ? styles.mailTrackerActive : ''}`}
                                    aria-current={i === props.progress ? 'step' : undefined}
                                >
                                    {step}
                                </li>
                            ))}
                        </ol>
                        <div className={styles.mailPickup}>
                            <span className={styles.mailPickupLabel}>Pickup</span>
                            {props.pickup}
                        </div>
                        <div className={styles.mailBox}>
                            {props.rows.map((row) => (
                                <div key={row.id} className={styles.mailRow}>
                                    <span>
                                        <strong>{row.title}</strong>
                                        <span className={styles.mailRowNote}>{row.note}</span>
                                    </span>
                                    <span>{row.amount}</span>
                                </div>
                            ))}
                        </div>
                        <div className={styles.mailTotals}>
                            {props.totals.map((t) => (
                                <div
                                    key={t.label}
                                    className={`${styles.mailRow} ${t.strong ? styles.mailRowStrong : ''} ${t.muted ? styles.mailRowMuted : ''}`}
                                >
                                    <span>{t.label}</span>
                                    <span>{t.value}</span>
                                </div>
                            ))}
                        </div>
                        {props.perk && <div className={styles.mailPerk}>{props.perk}</div>}
                        {props.steps && (
                            <ol className={styles.mailSteps}>
                                {props.steps.map((step, i) => (
                                    <li key={step.title}>
                                        <span className={styles.mailStepNum}>{String(i + 1).padStart(2, '0')}</span>
                                        <span>
                                            <strong>{step.title}</strong>
                                            <span className={styles.mailRowNote}>{step.desc}</span>
                                        </span>
                                    </li>
                                ))}
                            </ol>
                        )}
                        <a className={styles.mailCta} href={props.ctaHref} target="_blank" rel="noopener noreferrer">
                            {props.cta}
                        </a>
                        <p className={styles.mailNote}>{props.note}</p>
                    </div>
                    <div className={styles.mailFooter}>
                        <strong>Hofherr Meat Co. · 300 Happ Rd, Northfield · 754 Elm St, Winnetka</strong>
                        <span>
                            (847) 441-MEAT · <span className={styles.mailLink}>hofherrmeatco.com</span>
                        </span>
                    </div>
                </div>
            </div>
        </article>
    );
}

export default function BuyTestClient() {
    const [cart, setCart] = useState<Record<string, number>>(INITIAL_CART);
    const [depositPct, setDepositPct] = useState(0.5);
    const [logicOpen, setLogicOpen] = useState(false);
    /** After the order is placed, the staff dashboard takes the place of the product list (no scrolling). */
    const [staffOpen, setStaffOpen] = useState(false);
    const [extras, setExtras] = useState<Record<string, number>>({});
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [openNote, setOpenNote] = useState<string | null>(null);
    const [depositMode, setDepositMode] = useState<DepositMode>('tiers');
    const [store, setStore] = useState<StoreId>('butcher');
    const [stage, setStage] = useState<Stage>('shop');
    const [agreed, setAgreed] = useState(false);
    const [weights, setWeights] = useState<Record<string, string>>({});
    const [query, setQuery] = useState('');
    const [inStockOnly, setInStockOnly] = useState(false);
    const visibleProducts = PRODUCTS.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));

    /* Sean's "Ooo yeah!" bubble pops when the deposit is paid, then the demo moves to step 2. */
    const [cheering, setCheering] = useState(false);
    const cheerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => () => {
        if (cheerTimer.current) clearTimeout(cheerTimer.current);
    }, []);

    const payDeposit = () => {
        setCheering(true);
        cheerTimer.current = setTimeout(() => {
            setCheering(false);
            setStage('paid');
            setStaffOpen(true);
            document.getElementById('order')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, CHEER_MS);
    };

    const shopping = stage === 'shop';
    const ready = stage === 'ready';
    /** Weighed at the counter, balance charged, customer has the order. */
    const charged = stage === 'done';

    const order = useMemo(() => {
        const lines = PRODUCTS.filter((p) => (cart[p.id] ?? 0) > 0).map((product) => {
            const qty = cart[product.id];
            const orderedLb = qty * product.stdLb;
            const maxLb = round2(orderedLb * (1 + WEIGHT_TOLERANCE));
            return {
                product,
                qty,
                orderedLb,
                maxLb,
                estimate: round2(orderedLb * product.pricePerLb),
                maxPrice: round2(maxLb * product.pricePerLb),
            };
        });
        // Fixed-price add-ons: no weighing, so the estimate and the max are the same.
        const fixedLines = ADDONS.filter((a) => (extras[a.id] ?? 0) > 0).map((addon) => ({
            addon,
            qty: extras[addon.id],
            price: round2(addon.price * extras[addon.id]),
        }));
        const fixedTotal = round2(fixedLines.reduce((sum, f) => sum + f.price, 0));
        const estimate = round2(lines.reduce((sum, l) => sum + l.estimate, 0) + fixedTotal);
        const maxTotal = round2(lines.reduce((sum, l) => sum + l.maxPrice, 0) + fixedTotal);
        // Rounded up to the next dollar, but never more than the estimate itself.
        const tier = DEPOSIT_TIERS.find((t) => estimate < t.under) ?? DEPOSIT_TIERS[DEPOSIT_TIERS.length - 1];
        const percentDeposit = estimate > 0 ? Math.min(Math.ceil(estimate * depositPct), Math.floor(estimate)) : 0;
        const deposit = depositMode === 'tiers' ? (estimate > 0 ? tier.deposit : 0) : percentDeposit;
        return {
            lines,
            fixedLines,
            fixedTotal,
            estimate,
            maxTotal,
            deposit,
            tier,
            freeAddEarned: estimate >= FREE_ADD.threshold,
            freeAddGap: round2(FREE_ADD.threshold - estimate),
        };
    }, [cart, extras, depositPct, depositMode]);

    const weighIn = useMemo(() => {
        const rows = order.lines.map((line) => {
            const actual = Number.parseFloat(weights[line.product.id] ?? '');
            if (!(actual > 0)) {
                return { line, actual: null, billedLb: 0, price: 0, over: false };
            }
            const billedLb = Math.min(actual, line.maxLb);
            return {
                line,
                actual,
                billedLb,
                price: round2(billedLb * line.product.pricePerLb),
                over: actual > line.maxLb,
            };
        });
        const total = round2(rows.reduce((sum, r) => sum + r.price, 0) + order.fixedTotal);
        return {
            rows,
            total,
            complete: rows.length + order.fixedLines.length > 0 && rows.every((r) => r.actual !== null),
            anyOver: rows.some((r) => r.over),
            balance: round2(total - order.deposit),
        };
    }, [order, weights]);

    const changeQty = (id: string, delta: number) => {
        setCart((prev) => ({ ...prev, [id]: Math.max(0, (prev[id] ?? 0) + delta) }));
    };

    const fillExampleWeights = (factor: number) => {
        const next: Record<string, string> = {};
        order.lines.forEach((line) => {
            next[line.product.id] = (line.orderedLb * factor).toFixed(2);
        });
        setWeights(next);
    };

    const resetDemo = () => {
        setCart(INITIAL_CART);
        setStage('shop');
        setStaffOpen(false);
        setAgreed(false);
        setWeights({});
        setNotes({});
        setOpenNote(null);
        setExtras({});
    };

    const refundDue = weighIn.complete && weighIn.balance < 0;
    const balanceLabel = money(Math.abs(weighIn.balance));
    const savedVsEstimate = weighIn.complete ? round2(order.estimate - weighIn.total) : 0;
    /* ── "Goes with your order": things that pair with the cart and close the gap to the free add-on ── */
    const suggestions = (() => {
        if (order.lines.length === 0 || order.freeAddEarned) return [];
        const inCart = new Set(order.lines.map((l) => l.product.id));
        const gap = order.freeAddGap;
        const addonPicks = ADDONS.filter(
            (a) => !(extras[a.id] > 0) && (a.pairs === 'any' || a.pairs.some((id) => inCart.has(id)))
        ).map((a) => ({ id: a.id, kind: 'addon' as const, name: a.name, detail: a.tag, price: a.price }));
        const cutPicks = PRODUCTS.filter((p) => !inCart.has(p.id)).map((p) => ({
            id: p.id,
            kind: 'cut' as const,
            name: p.name,
            detail: `1 ${p.piece}, about ${pounds(p.stdLb)}`,
            price: round2(p.stdLb * p.pricePerLb),
        }));
        const all = [...addonPicks, ...cutPicks];
        // Cheapest things that reach the gift first, then whatever gets closest to it.
        const ranked = [
            ...all.filter((c) => c.price >= gap).sort((a, b) => a.price - b.price),
            ...all.filter((c) => c.price < gap).sort((a, b) => b.price - a.price),
        ];
        const picks = ranked.slice(0, MAX_SUGGESTIONS - 1);
        // Always keep one small add-on in the mix so there is an easy yes.
        const easy = addonPicks.sort((a, b) => a.price - b.price).find((a) => !picks.includes(a));
        const rest = ranked.filter((c) => !picks.includes(c) && c !== easy);
        return [...picks, ...(easy ? [easy] : rest.slice(0, 1))].slice(0, MAX_SUGGESTIONS).map((c) => ({
            ...c,
            unlocks: c.price >= gap,
            toGo: round2(gap - c.price),
        }));
    })();
    const addSuggestion = (id: string, kind: 'addon' | 'cut') => {
        if (kind === 'cut') changeQty(id, 1);
        else setExtras((prev) => ({ ...prev, [id]: 1 }));
    };
    const hasItems = order.lines.length + order.fixedLines.length > 0;
    const fixedMsgRows = order.fixedLines.map((f) => ({
        id: f.addon.id,
        title: `${f.qty} × ${f.addon.name}`,
        note: 'fixed price',
        amount: money(f.price),
    }));
    const hasDeposit = order.deposit > 0;
    const depositRule =
        depositMode === 'tiers'
            ? hasDeposit
                ? `Flat deposit for orders ${order.tier.label.toLowerCase()}`
                : 'No deposit under $50. Card saved only.'
            : `${depositPct * 100}% of the estimate, rounded up`;
    const trackerStep = charged ? 3 : ready ? 2 : 1;

    /* ── Message previews: real numbers once weighed, the estimate until then ── */
    const weighed = weighIn.complete;
    const msgRows = weighed
        ? weighIn.rows.map((r) => ({ line: r.line, lb: r.billedLb, price: r.price }))
        : order.lines.map((line) => ({ line, lb: line.orderedLb, price: line.estimate }));
    const msgTotal = weighed ? weighIn.total : order.estimate;
    const msgBalance = round2(msgTotal - order.deposit);
    const msgRefund = msgBalance < 0;
    const msgBalanceLabel = money(Math.abs(msgBalance));
    const msgLead = weighIn.anyOver
        ? 'Your cut ran a little over the max, so the extra’s on us.'
        : savedVsEstimate > 0
          ? `Good news: it came in under the estimate, you saved ${money(savedVsEstimate)}.`
          : '';
    const cutNames = order.lines.map((l) => l.product.name).join(', ');
    const texts = [
        {
            when: 'When the deposit is paid',
            sent: !shopping,
            body: `Thanks for your order! ${hasDeposit ? `Your ${money(order.deposit)} deposit is paid.` : 'Your card is saved and nothing is charged yet.'} We’ll text you when it’s ready, then weigh it at the counter when you arrive. Pickup ${PICKUP_WINDOW} at ${STORES[store]}.`,
        },
        {
            when: 'When staff mark it ready',
            sent: ready || charged,
            body: [
                `Your order is ready at ${STORES[store]}.`,
                `We’ll weigh it at the counter when you arrive and charge the balance then: about ${money(round2(order.estimate - order.deposit))}, never more than ${money(round2(order.maxTotal - order.deposit))}.`,
                order.freeAddEarned ? `Your free ${FREE_ADD.name} is in the bag.` : '',
            ]
                .filter(Boolean)
                .join('\n\n'),
        },
        {
            when: 'At pickup, when the balance is charged',
            sent: charged,
            body: [
                msgLead,
                'Thanks for stopping in. Here’s your receipt.',
                [
                    ...msgRows.map((r) => `${r.line.qty} × ${r.line.product.name}: ${pounds(r.lb)} at ${money(r.line.product.pricePerLb)}/lb = ${money(r.price)}`),
                    ...fixedMsgRows.map((f) => `${f.title}: ${f.amount}`),
                ].join('\n'),
                `Total ${money(msgTotal)}\nDeposit paid ${money(order.deposit)}\n${msgRefund ? 'Refunded' : 'Charged today'} ${msgBalanceLabel}`,
            ]
                .filter(Boolean)
                .join('\n\n'),
        },
        {
            when: 'After pickup',
            sent: charged,
            body: `${cutNames} unlocked on your butcher chart. Try a new cut next time to fill it in.`,
        },
    ];
    const exceptionTexts = [
        {
            when: 'If the saved card declines at the counter',
            body: `We couldn’t charge your saved card for the ${msgBalanceLabel} balance. No problem, any card or cash works at the register.`,
        },
        {
            when: 'If the order is cancelled before cutting',
            body: hasDeposit
                ? `Your order is cancelled and your ${money(order.deposit)} deposit is refunded.`
                : 'Your order is cancelled. Nothing was charged to your card.',
        },
    ];

    /* ── Staff view pieces shared by the three layouts ── */
    const weighedCount = weighIn.rows.filter((r) => r.actual !== null).length;
    const toWeigh = weighIn.rows.length;
    const estBalance = round2(order.estimate - order.deposit);
    const balanceTitle = weighed ? (refundDue ? 'Refund due' : 'Balance to charge') : 'Estimated balance';
    const statusTone = charged ? styles.toneDone : weighed || ready ? styles.toneReady : styles.tonePending;
    const bannerTitle = charged
        ? 'Final. Weighed, paid and picked up.'
        : ready
          ? weighed
              ? 'All items weighed. Prices are final.'
              : `Ready for pickup. Weigh at the counter: ${weighedCount} of ${toWeigh} weighed`
          : 'In process: being cut. Nothing to enter yet.';
    const bannerBody = charged
        ? 'The customer has the receipt by text and email.'
        : ready
          ? weighed
              ? 'Check the numbers, then charge the balance.'
              : 'The customer has been told it is ready. Weigh each item when they arrive. Prices are estimates until then.'
          : 'Every price here is an estimate. When the order is wrapped, tap Mark ready. Weighing happens at pickup.';
    const orderHeader = (
        <div className={`${styles.row} ${styles.rowCenter}`}>
            <span>
                <strong>Order #1042</strong> · {STORES[store]}
            </span>
            <span className={`${styles.tag} ${charged || ready ? styles.tagReady : styles.tagProgress}`}>
                {charged ? 'Picked up · paid' : ready ? (weighed ? 'Weighed · ready to charge' : 'Ready · weigh at pickup') : 'In process · not final'}
            </span>
        </div>
    );
    const itemCell = (line: (typeof order.lines)[number]) => (
        <>
            {line.qty} × {line.product.name}
            <span className={styles.rowNote}>{money(line.product.pricePerLb)}/lb</span>
            {notes[line.product.id] && <span className={styles.staffNote}>Note: {notes[line.product.id]}</span>}
        </>
    );
    const weightField = (row: (typeof weighIn.rows)[number]) =>
        !ready && !charged ? (
            <span className={styles.pendingCell}>weighed at pickup</span>
        ) : (
        <>
            <input
                className={styles.weightInput}
                inputMode="decimal"
                aria-label={`Actual weight for ${row.line.product.name}`}
                placeholder={row.line.orderedLb.toFixed(2)}
                value={weights[row.line.product.id] ?? ''}
                disabled={charged}
                onChange={(e) => setWeights((prev) => ({ ...prev, [row.line.product.id]: e.target.value }))}
            />
            {row.over && (
                <span className={styles.warn}>Over the max. Bills at {pounds(row.line.maxLb)}, the extra is on us.</span>
            )}
        </>
        );
    const freeAddReminder = order.freeAddEarned && (
        <p className={styles.note}>Include with this order: free {FREE_ADD.name}.</p>
    );
    const exampleButtons = ready && (
        <div className={styles.examples}>
            <span className={styles.kicker}>Try an example</span>
            {EXAMPLE_WEIGHTS.map((ex) => (
                <button key={ex.label} type="button" className={styles.ghostBtn} onClick={() => fillExampleWeights(ex.factor)}>
                    {ex.label}
                </button>
            ))}
        </div>
    );
    const chargeAction = charged ? (
        <p className={`${styles.note} ${styles.noteOk}`}>
            ✓ {refundDue ? 'Refunded' : 'Charged'} {balanceLabel}. Receipt sent by text and email.
        </p>
    ) : ready ? (
        <>
            <button type="button" className={styles.primaryBtn} disabled={!weighIn.complete} onClick={() => setStage('done')}>
                {weighIn.complete ? `${refundDue ? 'Refund' : 'Charge'} ${balanceLabel}` : 'Weigh the items to charge'}
            </button>
            <p className={styles.note}>
                {weighIn.anyOver && 'One item is over its max weight, so it is billed at the max and the extra is on us.'}
                {!weighIn.anyOver && savedVsEstimate > 0 && `Came in ${money(savedVsEstimate)} under the estimate.`}
                {!weighIn.anyOver && savedVsEstimate <= 0 && 'If the saved card declines, any card or cash works at the register.'}
            </p>
        </>
    ) : (
        <>
            <button type="button" className={styles.primaryBtn} onClick={() => setStage('ready')}>
                Mark ready for pickup
            </button>
            <p className={styles.note}>No weights needed now. The customer gets a text that it’s ready.</p>
        </>
    );

    return (
        <main className={styles.page}>
            <div className={`container ${styles.inner}`}>
                <p className={styles.banner}>
                    Test page · Demo only. No card is charged and no order is placed. Card shown is a sample.
                </p>

                <header className={styles.header}>
                    <h1 className={styles.title}>
                        Pay a deposit now. <em>Pay the scale later.</em>
                    </h1>
                    <p className={styles.sub}>
                        Cut-to-order meat never lands on the exact weight. The customer pays a deposit when they
                        order, the butcher weighs the finished cut, and the balance is charged for the true weight.
                    </p>
                </header>

                {/* ── Reasoning for the client (kept at the top) ── */}
                <section id="logic" aria-labelledby="logic-heading" className="section">
                    <div className={styles.sectionHead}>
                        <h2 id="logic-heading">Why It&rsquo;s Built This Way</h2>
                        <p className={styles.sub}>
                            Each piece of this checkout is there to make ordering feel easy and safe, and to bring
                            customers back.
                        </p>
                        <button
                            type="button"
                            className={styles.ghostBtn}
                            aria-expanded={logicOpen}
                            aria-controls="logic-body"
                            onClick={() => setLogicOpen((open) => !open)}
                        >
                            {logicOpen ? 'Hide the reasoning ▲' : 'Show the reasoning ▼'}
                        </button>
                    </div>
                    {logicOpen && (
                    <div id="logic-body" className={styles.stack}>
                    <div className={styles.logicList}>
                        {LOGIC_GROUPS.map((group, i) => (
                            <div key={group.title} className={styles.logicGroup}>
                                <div className={styles.logicHead}>
                                    <span className={styles.logicNum} aria-hidden="true">
                                        {String(i + 1).padStart(2, '0')}
                                    </span>
                                    <h3 className={styles.logicTitle}>{group.title}</h3>
                                </div>
                                <div className={styles.logicPoints}>
                                    {group.points.map((point) => (
                                        <div key={point.lead} className={styles.logicPoint}>
                                            <strong>{point.lead}</strong>
                                            <p>{point.body}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                        <div className={styles.logicGroup}>
                            <div className={styles.logicHead}>
                                <span className={styles.logicNum} aria-hidden="true">
                                    {String(LOGIC_GROUPS.length + 1).padStart(2, '0')}
                                </span>
                                <h3 className={styles.logicTitle}>The math</h3>
                            </div>
                            <ul className={styles.logicMath}>
                            <li>
                                {depositMode === 'tiers'
                                    ? 'Deposit is a flat amount set by order size: none under $50, then $20, $40, $75 and $100.'
                                    : `Deposit is ${depositPct * 100}% of the estimated price, rounded up to the next dollar.`}
                            </li>
                            <li>Estimate = quantity × standard weight × price per pound.</li>
                            <li>
                                A cut can run up to {WEIGHT_TOLERANCE * 100}% over the ordered weight. Past that the
                                butcher trims it or the shop bills at the max.
                            </li>
                            <li>
                                Balance = true weight × price per pound − deposit, charged to the saved card when staff
                                click Charge.
                            </li>
                            <li>If the order comes in under the deposit, the difference is refunded.</li>
                            <li>
                                Orders estimated at {money(FREE_ADD.threshold)} or more get free {FREE_ADD.name}.
                            </li>
                        </ul>
                        </div>
                    </div>
                    </div>
                    )}
                </section>

                {/* ── 1. Customer orders ── */}
                <section id="order" aria-labelledby="order-heading" className="section">
                    <div className={styles.sectionHead}>
                        <h2 id="order-heading">{shopping ? '1. Customer Orders Online' : '1 and 2. The Order, Then the Staff View'}</h2>
                        <p className={styles.sub}>
                            Pick a quantity. Prices are by the pound, so the total is an estimate until we cut and weigh it.
                        </p>
                    </div>
                    <div className={`${shop.hoursNotice} ${styles.hoursWrap}`}>
                        <div className={shop.hoursNoticeInner}>
                            <div className={shop.hoursNoticeLeft}>
                                <span className={shop.hoursNoticeIcon}>🕙</span>
                                <div>
                                    <div className={shop.hoursNoticeTitle}>
                                        {store === 'butcher' ? 'Today’s Online Ordering Hours' : 'Depot Pickup Hours'}
                                    </div>
                                    <div className={shop.hoursNoticeTime}>
                                        {store === 'butcher' ? '10:00am – 6:00pm' : 'Pickup: 3:30pm – 6:30pm'}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className={styles.shopLayout}>
                        {staffOpen && !shopping ? (
                        <div className={styles.staffPanel}>
                            <div className={`${styles.row} ${styles.rowCenter}`}>
                                <div className={styles.sectionHeadTight}>
                                    <h3 className={styles.staffTitle}>2. Staff: Mark It Ready, Weigh at Pickup</h3>
                                    <p className={styles.sub}>
                                        Staff dashboard. Nothing is entered before the customer arrives: staff tap Mark
                                        ready, then weigh and charge at the counter.
                                    </p>
                                </div>
                                <button type="button" className={styles.ghostBtn} onClick={() => setStaffOpen(false)}>
                                    ← Back to the shop page
                                </button>
                            </div>
                                <div className={`${styles.statusBanner} ${statusTone}`} role="status">
                                    <strong>{bannerTitle}</strong>
                                    <span>{bannerBody}</span>
                                </div>
                                <div className={styles.grid}>
                                    <div className={styles.card}>
                                        {orderHeader}
                                        <div className={styles.tableWrap}>
                                            <table className={styles.table}>
                                                <thead>
                                                    <tr>
                                                        <th scope="col">Item</th>
                                                        <th scope="col">Ordered</th>
                                                        <th scope="col">Actual weight (lb)</th>
                                                        <th scope="col">Price</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {weighIn.rows.map((row) => (
                                                        <tr key={row.line.product.id}>
                                                            <td>{itemCell(row.line)}</td>
                                                            <td>
                                                                {pounds(row.line.orderedLb)}
                                                                <span className={styles.rowNote}>max {pounds(row.line.maxLb)}</span>
                                                            </td>
                                                            <td>{weightField(row)}</td>
                                                            <td>
                                                                {row.actual ? (
                                                                    <>
                                                                        <strong>{money(row.price)}</strong>
                                                                        <span className={styles.finalTag}>Final</span>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <span className={styles.estPrice}>≈ {money(row.line.estimate)}</span>
                                                                        <span className={styles.estTag}>Estimate</span>
                                                                    </>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                    {order.fixedLines.map((f) => (
                                                        <tr key={f.addon.id}>
                                                            <td>
                                                                {f.qty} × {f.addon.name}
                                                            </td>
                                                            <td>{f.qty}</td>
                                                            <td>
                                                                <span className={styles.rowMuted}>no weighing</span>
                                                            </td>
                                                            <td>
                                                                <strong>{money(f.price)}</strong>
                                                                <span className={styles.finalTag}>Fixed</span>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                        {freeAddReminder}
                                        {exampleButtons}
                                    </div>
                                    <aside className={styles.card} aria-label="Payment">
                                        <div className={styles.kicker}>{weighed ? 'Payment · final' : 'Payment · not final yet'}</div>
                                        <div className={styles.row}>
                                            <span>{weighed ? 'Final total' : 'Estimated total'}</span>
                                            <span>{weighed ? money(weighIn.total) : `≈ ${money(order.estimate)}`}</span>
                                        </div>
                                        <div className={styles.row}>
                                            <span>Deposit paid</span>
                                            <span>− {money(order.deposit)}</span>
                                        </div>
                                        <hr className={styles.rule} />
                                        <div className={styles.row}>
                                            <strong>{balanceTitle}</strong>
                                            {weighed ? (
                                                <span className={styles.big}>{balanceLabel}</span>
                                            ) : (
                                                <span className={styles.bigEst}>≈ {money(estBalance)}</span>
                                            )}
                                        </div>
                                        <div className={styles.payCard}>
                                            <span>Saved card · Visa ending 4242</span>
                                        </div>
                                        {chargeAction}
                                    </aside>
                                </div>
                        </div>
                        ) : (
                        <>
                        <aside className={styles.shopSidebar} aria-label="Browse the shop">
                            <div className={shop.storeSwitch}>
                                <span className={`${shop.storeSwitchLabel} ${store === 'butcher' ? shop.storeSwitchLabelActive : ''}`}>
                                    🥩 Butcher
                                </span>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={store === 'depot'}
                                    className={`${shop.storeSwitchTrack} ${store === 'depot' ? shop.storeSwitchTrackOn : ''}`}
                                    disabled={!shopping}
                                    onClick={() => setStore(store === 'butcher' ? 'depot' : 'butcher')}
                                    aria-label={store === 'depot' ? 'Switch to The Butcher Shop' : 'Switch to The Depot'}
                                >
                                    <span className={shop.storeSwitchKnob} aria-hidden="true">
                                        {store === 'depot' ? (
                                            <svg className={shop.storeSwitchIcon} viewBox="0 0 24 24" fill="none">
                                                <path d="M3 10.5L12 4l9 6.5" stroke="#0c2340" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                                                <path d="M5.5 10.5V19h13v-8.5" fill="#0c2340" />
                                                <path d="M10 19v-4.5a2 2 0 0 1 4 0V19" fill="#e0f2fe" />
                                                <circle cx="12" cy="8.5" r="1.2" fill="#e0f2fe" />
                                            </svg>
                                        ) : (
                                            <svg className={shop.storeSwitchIcon} viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M4 5h12v10H8l-4-4V5z" fill="#ffffff" fillOpacity="0.92" />
                                                <circle cx="7.5" cy="8.5" r="1" fill="#7f1d1d" stroke="none" />
                                                <path d="M16 12l4.5 4.5a1.5 1.5 0 0 1-2.1 2.1L14 14.2" />
                                            </svg>
                                        )}
                                    </span>
                                </button>
                                <span className={`${shop.storeSwitchLabel} ${store === 'depot' ? shop.storeSwitchLabelActive : ''}`}>
                                    Depot
                                </span>
                            </div>
                            <div className={shop.searchRow}>
                                <div className={shop.searchWrap}>
                                    <svg className={shop.searchIcon} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                        <circle cx="11" cy="11" r="8" />
                                        <path d="m21 21-4.3-4.3" />
                                    </svg>
                                    <input
                                        type="text"
                                        aria-label="Search the shop"
                                        placeholder="Search steaks…"
                                        value={query}
                                        onChange={(e) => setQuery(e.target.value)}
                                        className={shop.searchInput}
                                    />
                                </div>
                                <div className={shop.filterPillsRow}>
                                    <button type="button" className={shop.favFilterBtn} aria-label="Filter favorites (0)">
                                        <span className={shop.favDesktopText}>🔥 FAVORITES (0)</span>
                                        <span className={shop.favMobileText}>🔥 0</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={`${shop.hideOosBtn} ${inStockOnly ? shop.hideOosBtnActive : ''}`}
                                        aria-pressed={inStockOnly}
                                        onClick={() => setInStockOnly((v) => !v)}
                                    >
                                        <span className={shop.favDesktopText}>
                                            {inStockOnly ? '✓ IN STOCK ONLY · SHOW ALL (0)' : 'ONLY SHOW IN STOCK'}
                                        </span>
                                        <span className={shop.favMobileText}>{inStockOnly ? '✓ SHOW ALL (0)' : 'ONLY IN STOCK'}</span>
                                    </button>
                                </div>
                            </div>
                            <div className={styles.shopCats}>
                                <div className={shop.sidebarInner}>
                                    {SHOP_CATEGORIES.map((cat) => (
                                        <button
                                            key={cat.id}
                                            type="button"
                                            className={`${shop.sideLink} ${cat.id === 'beef' ? shop.sideLinkActive : ''}`}
                                            aria-current={cat.id === 'beef' ? 'true' : undefined}
                                        >
                                            <img src={cat.icon} alt="" className={shop.sideIcon} /> {cat.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </aside>

                        <div className={shop.catSection}>
                            <div className={shop.catHeader}>
                                <img src="/icons/cow.png" alt="" className={shop.catIcon} />
                                <div>
                                    <h3 className={shop.catTitle}>Beef</h3>
                                    <p className={shop.catSub}>Carefully Sourced from Midwest Farms</p>
                                </div>
                            </div>
                            <div className={shop.beefValueBanner}>
                                <strong>Why Craft Butcher Beef ≠ Supermarket Beef:</strong> 100% USDA Prime &amp; named
                                Midwest family farms, dry-aged &amp; hand-trimmed to order — zero water-weight shrinkage,
                                at a fraction of North Shore steakhouse prices.
                            </div>
                        <div className={styles.itemList}>
                            {visibleProducts.length === 0 && (
                                <p className={styles.sub}>No cuts match “{query}” in this demo.</p>
                            )}
                            {visibleProducts.map((product) => {
                                const qty = cart[product.id] ?? 0;
                                const line = order.lines.find((l) => l.product.id === product.id);
                                return (
                                    <div key={product.id} className={styles.item}>
                                        <div className={styles.itemMain}>
                                            <img
                                                src={product.image}
                                                alt={`${product.name} — ${product.desc} at Hofherr Meat Co.`}
                                                className={styles.itemThumb}
                                            />
                                            <div className={styles.itemInfo}>
                                                <div className={styles.itemName}>{product.name}</div>
                                                <div className={styles.itemDesc}>{product.desc}</div>
                                                {product.anchor && <div className={styles.itemAnchor}>{product.anchor}</div>}
                                            </div>
                                        </div>
                                        <div className={styles.itemRight}>
                                            {qty > 0 && (
                                                    <button
                                                        type="button"
                                                        className={`${shop.inlineNoteBtn} ${notes[product.id] ? shop.inlineNoteBtnSaved : ''}`}
                                                        aria-expanded={openNote === product.id}
                                                        disabled={!shopping}
                                                        onClick={() => setOpenNote(openNote === product.id ? null : product.id)}
                                                    >
                                                        {notes[product.id] ? '✓ Note' : '+ Note'}
                                                    </button>
                                            )}
                                            <span className={styles.itemPrice}>{money(product.pricePerLb)}/lb</span>
                                            <div className={styles.ctrlSlot}>
                                            {qty > 0 ? (
                                                    <div className={shop.inlineStepper}>
                                                        <button
                                                            type="button"
                                                            className={shop.inlineStepBtn}
                                                            aria-label={`Decrease ${product.name} quantity`}
                                                            disabled={!shopping}
                                                            onClick={() => changeQty(product.id, -1)}
                                                        >
                                                            −
                                                        </button>
                                                        <span className={shop.inlineStepVal}>{qty}</span>
                                                        <button
                                                            type="button"
                                                            className={shop.inlineStepBtn}
                                                            aria-label={`Increase ${product.name} quantity`}
                                                            disabled={!shopping}
                                                            onClick={() => changeQty(product.id, 1)}
                                                        >
                                                            +
                                                        </button>
                                                    </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    className={styles.addBtn}
                                                    disabled={!shopping}
                                                    onClick={() => changeQty(product.id, product.defaultQty)}
                                                >
                                                    Add to Cart
                                                </button>
                                            )}
                                            </div>
                                        </div>
                                        {qty > 0 && openNote === product.id && (
                                            <div className={shop.inlineNoteRow}>
                                                <input
                                                    type="text"
                                                    className={shop.inlineNoteInput}
                                                    aria-label={`Special instructions for ${product.name}`}
                                                    placeholder="Special instructions (e.g. 1.5&quot; thick, 2 lbs, trimmed)…"
                                                    value={notes[product.id] ?? ''}
                                                    onChange={(e) => setNotes((prev) => ({ ...prev, [product.id]: e.target.value }))}
                                                    maxLength={250}
                                                />
                                                <button type="button" className={shop.inlineNoteDone} onClick={() => setOpenNote(null)}>
                                                    Done
                                                </button>
                                            </div>
                                        )}
                                        <p className={styles.itemDisclosure}>
                                            {line
                                                ? `${line.qty} ${product.piece}${line.qty === 1 ? '' : 's'} ≈ ${pounds(line.orderedLb)} · estimated ${money(line.estimate)}. You pay for the actual weight after we cut it, up to ${pounds(line.maxLb)} (${money(line.maxPrice)} max).`
                                                : `Each ${product.piece} is about ${pounds(product.stdLb)}, around ${money(round2(product.stdLb * product.pricePerLb))}. Final price is set by the actual weight after we cut it.`}
                                        </p>
                                    </div>
                                );
                            })}
                        </div>
                        </div>

                        </>
                        )}
                        <div className={styles.orderCol}>
                    <div className={styles.settings}>
                        <div className={styles.setting}>
                            <span className={styles.kicker} id="store-setting">Pickup location</span>
                            <div className={styles.seg} role="group" aria-labelledby="store-setting">
                                {(Object.keys(STORES) as StoreId[]).map((id) => (
                                    <button
                                        key={id}
                                        type="button"
                                        className={`${styles.segBtn} ${store === id ? styles.segBtnOn : ''}`}
                                        aria-pressed={store === id}
                                        disabled={!shopping}
                                        onClick={() => setStore(id)}
                                    >
                                        {STORES[id]}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>
                        <aside className={styles.card} aria-label="Your order">
                            <div className={styles.kicker}>Your order</div>
                            {!hasItems ? (
                                <p className={styles.sub}>Add an item to see the deposit.</p>
                            ) : (
                                <>
                                    {order.lines.map((line) => (
                                        <div key={line.product.id} className={styles.row}>
                                            <span>
                                                {line.qty} × {line.product.name}
                                                <span className={styles.rowNote}>
                                                    about {pounds(line.orderedLb)} · up to {pounds(line.maxLb)}
                                                </span>
                                                {notes[line.product.id] && (
                                                    <span className={styles.staffNote}>Note: {notes[line.product.id]}</span>
                                                )}
                                            </span>
                                            <span>{money(line.estimate)}</span>
                                        </div>
                                    ))}
                                    {order.fixedLines.map((f) => (
                                        <div key={f.addon.id} className={styles.row}>
                                            <span>
                                                {f.qty} × {f.addon.name}
                                                <span className={styles.rowNote}>
                                                    fixed price
                                                    {shopping && (
                                                        <>
                                                            {' · '}
                                                            <button
                                                                type="button"
                                                                className={styles.linkBtn}
                                                                onClick={() => setExtras((prev) => ({ ...prev, [f.addon.id]: 0 }))}
                                                            >
                                                                Remove
                                                            </button>
                                                        </>
                                                    )}
                                                </span>
                                            </span>
                                            <span>{money(f.price)}</span>
                                        </div>
                                    ))}
                                    <p className={`${styles.perk} ${order.freeAddEarned ? styles.perkEarned : ''}`}>
                                        {order.freeAddEarned
                                            ? `✓ Free ${FREE_ADD.name} included, on us.`
                                            : `Add ${money(order.freeAddGap)} more and we’ll include ${FREE_ADD.name}.`}
                                    </p>
                                    {shopping && suggestions.length > 0 && (
                                        <div className={styles.suggest}>
                                            <div className={styles.kicker}>Goes with your order</div>
                                            {suggestions.map((sug) => (
                                                <div key={sug.id} className={styles.suggestRow}>
                                                    <span>
                                                        {sug.name}
                                                        <span className={styles.rowNote}>
                                                            {sug.detail} ·{' '}
                                                            {sug.unlocks ? (
                                                                <span className={styles.suggestUnlock}>
                                                                    unlocks free {FREE_ADD.name}
                                                                </span>
                                                            ) : (
                                                                `${money(sug.toGo)} to go after this`
                                                            )}
                                                        </span>
                                                    </span>
                                                    <button
                                                        type="button"
                                                        className={styles.suggestBtn}
                                                        aria-label={`Add ${sug.name}`}
                                                        onClick={() => addSuggestion(sug.id, sug.kind)}
                                                    >
                                                        + {sug.kind === 'cut' ? '≈ ' : ''}
                                                        {money(sug.price)}
                                                    </button>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    <hr className={styles.rule} />
                                    <div className={styles.row}>
                                        <span>Estimated total</span>
                                        <span>{money(order.estimate)}</span>
                                    </div>
                                    <div className={`${styles.row} ${styles.rowMuted}`}>
                                        <span>Most you could pay</span>
                                        <span>{money(order.maxTotal)}</span>
                                    </div>
                        <div className={styles.setting}>
                            <span className={styles.kicker} id="deposit-setting">Deposit (shop setting)</span>
                            <div className={styles.seg} role="group" aria-labelledby="deposit-setting">
                                <button
                                    type="button"
                                    className={`${styles.segBtn} ${depositMode === 'tiers' ? styles.segBtnOn : ''}`}
                                    aria-pressed={depositMode === 'tiers'}
                                    disabled={!shopping}
                                    onClick={() => setDepositMode('tiers')}
                                >
                                    Fixed tiers
                                </button>
                                <button
                                    type="button"
                                    className={`${styles.segBtn} ${depositMode === 'percent' ? styles.segBtnOn : ''}`}
                                    aria-pressed={depositMode === 'percent'}
                                    disabled={!shopping}
                                    onClick={() => setDepositMode('percent')}
                                >
                                    Percentage
                                </button>
                            </div>
                            {depositMode === 'percent' ? (
                                <div className={styles.seg} role="group" aria-label="Deposit percentage">
                                    {DEPOSIT_OPTIONS.map((pct) => (
                                        <button
                                            key={pct}
                                            type="button"
                                            className={`${styles.segBtn} ${depositPct === pct ? styles.segBtnOn : ''}`}
                                            aria-pressed={depositPct === pct}
                                            disabled={!shopping}
                                            onClick={() => setDepositPct(pct)}
                                        >
                                            {pct * 100}%
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <ul className={styles.tierList}>
                                    {DEPOSIT_TIERS.map((t) => (
                                        <li key={t.label} className={t === order.tier ? styles.tierOn : ''}>
                                            <span>{t.label}</span>
                                            <span>{t.deposit > 0 ? `$${t.deposit}` : 'None, card saved'}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {!shopping && (
                                <p className={styles.note}>
                                    Locked once the order is placed.{' '}
                                    <button type="button" className={styles.linkBtn} onClick={resetDemo}>
                                        Start demo over
                                    </button>{' '}
                                    to change it.
                                </p>
                            )}
                        </div>
                                    <div className={styles.due}>
                                        <div className={styles.row}>
                                            <span>
                                                <strong>Deposit due today</strong>
                                                <span className={styles.rowNote}>
                                                    {depositRule}
                                                </span>
                                            </span>
                                            <span className={styles.big}>{money(order.deposit)}</span>
                                        </div>
                                        <div className={`${styles.row} ${styles.rowMuted} ${styles.rowSmall}`}>
                                            <span>Estimated balance after we weigh it</span>
                                            <span>{money(round2(order.estimate - order.deposit))}</span>
                                        </div>
                                    </div>
                                    <div className={styles.payCard}>
                                        <span>Visa ending 4242</span>
                                        <span className={styles.rowMuted}>sample card</span>
                                    </div>
                                    {shopping ? (
                                        <>
                                            <label className={styles.consent}>
                                                <input
                                                    type="checkbox"
                                                    checked={agreed}
                                                    onChange={(e) => setAgreed(e.target.checked)}
                                                />
                                                <span>
                                                    I agree to {hasDeposit ? 'pay the deposit now and to ' : ''}have this card charged the
                                                    balance once my order is weighed, never more than{' '}
                                                    {money(order.maxTotal)} in total.
                                                </span>
                                            </label>
                                            <div className={styles.assure}>
                                                <span className={styles.assureAvatar}>
                                                    <Image
                                                        src="/assets/team/sean-hofherr-safety-seal.webp"
                                                        alt="Sean Hofherr, owner and butcher at Hofherr Meat Co."
                                                        width={360}
                                                        height={480}
                                                    />
                                                </span>
                                                {cheering && (
                                                    <span className={styles.cheer} role="status">
                                                        Ooo yeah!
                                                    </span>
                                                )}
                                                <p className={styles.assureText}>
                                                    <strong>Sean Hofherr and his butchers cut this fresh for you.</strong>
                                                    <span>
                                                        Ready {PICKUP_WINDOW} at {STORE_SHORT[store]}.
                                                    </span>
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                className={styles.primaryBtn}
                                                disabled={!agreed || cheering}
                                                onClick={payDeposit}
                                            >
                                                {hasDeposit ? `Pay ${money(order.deposit)} deposit` : 'Place order, pay after weighing'}
                                            </button>
                                            <p className={styles.note}>
                                                {hasDeposit
                                                    ? 'Deposit is refundable until we start cutting.'
                                                    : 'Nothing is charged until your order is weighed.'}
                                            </p>
                                        </>
                                    ) : (
                                        <>
                                            <p className={`${styles.note} ${styles.noteOk}`}>
                                                ✓ {hasDeposit ? `Deposit of ${money(order.deposit)} paid.` : 'Order placed, card saved.'} Pickup {PICKUP_WINDOW} at{' '}
                                                {STORES[store]}.
                                            </p>
                                            <ol className={styles.tracker} aria-label="Order progress">
                                                {TRACKER_STEPS.map((step, i) => (
                                                    <li
                                                        key={step}
                                                        className={`${styles.trackerStep} ${i < trackerStep ? styles.trackerDone : ''} ${i === trackerStep ? styles.trackerActive : ''}`}
                                                        aria-current={i === trackerStep ? 'step' : undefined}
                                                    >
                                                        {step}
                                                    </li>
                                                ))}
                                            </ol>
                                            {!staffOpen && (
                                                <button type="button" className={styles.ghostBtn} onClick={() => setStaffOpen(true)}>
                                                    Open staff dashboard
                                                </button>
                                            )}
                                        </>
                                    )}
                                </>
                            )}
                        </aside>
                        </div>
                    </div>
                </section>

                {/* ── 3. Messages ── */}
                <section id="messages" aria-labelledby="messages-heading" className="section">
                    <div className={styles.sectionHead}>
                        <h2 id="messages-heading">3. What Gets Sent Out</h2>
                        <p className={styles.sub}>
                            Every text and email the customer receives, in order. Each one is marked sent as you run
                            the demo above.{' '}
                            {weighed ? 'Numbers use the weights entered.' : 'Numbers use the estimate until weights are entered.'}
                        </p>
                    </div>
                    <div className={styles.stack}>
                    <div className={styles.grid}>
                        <div className={styles.emails}>
                            <EmailPreview
                                label="Email 1 · When the deposit is paid"
                                sent={!shopping}
                                subject={hasDeposit ? `Order #1042 confirmed, ${money(order.deposit)} deposit received` : 'Order #1042 confirmed'}
                                eyebrow={hasDeposit ? 'Order #1042 · Deposit received' : 'Order #1042 · Confirmed'}
                                headlineWhite="Your order is in."
                                headlineRed="We’re on it."
                                lead="Thanks for your order. Sean Hofherr and his butchers will cut it fresh for you. Here is what you reserved and what happens next."
                                pickup={`${PICKUP_WINDOW} · ${STORES[store]} · ${STORE_ADDRESS[store]}`}
                                rows={[...order.lines.map((line) => ({
                                    id: line.product.id,
                                    title: `${line.qty} × ${line.product.name}`,
                                    note: `about ${pounds(line.orderedLb)} at ${money(line.product.pricePerLb)}/lb${notes[line.product.id] ? ` · Note: ${notes[line.product.id]}` : ''}`,
                                    amount: `${money(line.estimate)}*`,
                                })), ...fixedMsgRows]}
                                totals={[
                                    { label: 'Estimated total*', value: money(order.estimate) },
                                    {
                                        label: hasDeposit ? 'Deposit paid today' : 'Charged today (no deposit on this order)',
                                        value: money(order.deposit),
                                        strong: true,
                                    },
                                    { label: 'Estimated balance after weighing', value: money(round2(order.estimate - order.deposit)) },
                                    { label: 'Price lock: the most you could pay in total', value: money(order.maxTotal), muted: true },
                                ]}
                                steps={[
                                    { title: 'We cut and wrap your order', desc: `Every cut is done by hand. We text you as soon as it’s ready at ${STORES[store]}.` },
                                    { title: 'We weigh it when you arrive', desc: 'Right at the counter. The weight can land a little over or under what you ordered.' },
                                    { title: 'We charge the balance', desc: `Your Visa ending 4242 is charged for the actual weight, minus your deposit, and never more than ${money(order.maxTotal)} in total. Your receipt comes by text and email.` },
                                ]}
                                perk={order.freeAddEarned ? `Free ${FREE_ADD.name} is included with this order, on us.` : undefined}
                                cta="Track your order"
                                ctaHref="/order-tracker-test"
                                progress={0}
                                note={`*Final total is set by exact scale weight. ${hasDeposit ? 'Your deposit is refundable until we start cutting.' : 'Nothing is charged until your order is weighed.'} Questions? Call (847) 441-MEAT.`}
                            />

                            <EmailPreview
                                label="Email 2 · At pickup, when the balance is charged"
                                sent={charged}
                                subject={`Your receipt, final total ${money(msgTotal)}`}
                                eyebrow="Order #1042 · Picked up"
                                headlineWhite="Thanks for"
                                headlineRed="stopping in."
                                lead={`${msgLead} Here is your final receipt, with the actual weight of every cut.`.trim()}
                                pickup={`${STORES[store]} · ${STORE_ADDRESS[store]}`}
                                rows={[...msgRows.map((r) => ({
                                    id: r.line.product.id,
                                    title: `${r.line.qty} × ${r.line.product.name}`,
                                    note: `${pounds(r.lb)} actual weight at ${money(r.line.product.pricePerLb)}/lb`,
                                    amount: money(r.price),
                                })), ...fixedMsgRows]}
                                totals={[
                                    { label: 'Final total', value: money(msgTotal), strong: true },
                                    { label: 'Deposit already paid', value: `− ${money(order.deposit)}` },
                                    {
                                        label: `${msgRefund ? 'Refunded to' : 'Charged today to'} Visa ending 4242`,
                                        value: msgBalanceLabel,
                                        strong: true,
                                    },
                                ]}
                                perk={order.freeAddEarned ? `Your free ${FREE_ADD.name} is in the bag.` : undefined}
                                cta="Order again"
                                ctaHref="/online-orders"
                                progress={3}
                                note="Something not right with your order? Call (847) 441-MEAT and we’ll fix it."
                            />
                        </div>

                        <aside className={styles.phone} aria-label="Text messages">
                            <div className={styles.kicker}>Text messages · Hofherr Meat Co.</div>
                            {texts.map((t, i) => (
                                <div key={t.when} className={styles.msg}>
                                    <div className={styles.msgLabel}>
                                        <span className={styles.kicker}>
                                            Text {i + 1} · {t.when}
                                        </span>
                                        <span className={`${styles.chip} ${t.sent ? styles.chipSent : ''}`}>
                                            {t.sent ? 'Sent' : 'Not yet'}
                                        </span>
                                    </div>
                                    <p className={`${styles.bubble} ${t.sent ? '' : styles.bubblePending}`}>{t.body}</p>
                                </div>
                            ))}
                            <hr className={styles.rule} />
                            <div className={styles.kicker}>Only if something goes wrong</div>
                            {exceptionTexts.map((t) => (
                                <div key={t.when} className={styles.msg}>
                                    <span className={styles.kicker}>{t.when}</span>
                                    <p className={`${styles.bubble} ${styles.bubblePending}`}>{t.body}</p>
                                </div>
                            ))}
                        </aside>
                    </div>
                    <button type="button" className={styles.ghostBtn} onClick={resetDemo}>
                        Start demo over
                    </button>
                    </div>
                </section>
            </div>
        </main>
    );
}
