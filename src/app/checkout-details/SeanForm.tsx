'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import styles from './SeanForm.module.css';

type Field =
    | { id: string; label: string; kind: 'text' | 'long'; hint?: string; placeholder?: string }
    | { id: string; label: string; kind: 'choice'; options: string[]; hint?: string };

interface SectionDef {
    id: string;
    short: string;
    icon: string;
    title: string;
    note?: string;
    fields: Field[];
}

const SECTIONS: SectionDef[] = [
    {
        id: 'basics',
        short: 'Basics',
        icon: '🏢',
        title: '1. Business basics',
        note: 'Employees will sign up directly on the site (/admin/signup) with their own @username and 4-digit counter PIN — only owner/account notices need an email here.',
        fields: [
            { id: 'legalName', label: 'Legal business name (as on the tax paperwork)', kind: 'text', placeholder: 'e.g. Hofherr Meat Co., LLC' },
            { id: 'webAddress', label: 'Web address the shops will use', kind: 'text', hint: 'For example hofherrmeatco.com', placeholder: 'hofherrmeatco.com' },
            { id: 'registrar', label: 'Where the domain is registered, and whose account it is under', kind: 'text', placeholder: 'e.g. GoDaddy — Sean’s account' },
            { id: 'ownerEmail', label: 'Best email for account owner notices', kind: 'text', placeholder: 'sean@hofherrmeatco.com' },
            { id: 'ownerPhone', label: 'Best cell number for alerts', kind: 'text', placeholder: '(847) 555-0199' },
            { id: 'googleWorkspace', label: 'Do you already have Google Workspace for @hofherrmeatco.com email?', kind: 'choice', options: ['Yes, already set up', 'No, need to set up', 'Not sure'] },
        ],
    },
    {
        id: 'legal',
        short: 'Legal',
        icon: '📜',
        title: '2. Legal and accounts',
        note: 'Quick yes/no answers are fine. These are the licenses and accounts that have to be in order before real orders and cards go live.',
        fields: [
            { id: 'entityType', label: 'What type of business is it?', kind: 'choice', options: ['LLC', 'Corporation', 'Sole proprietor', 'Not sure'] },
            { id: 'ilRetailer', label: 'Is each store registered with the Illinois Department of Revenue to collect sales tax?', kind: 'choice', options: ['Yes, both stores', 'Only one', 'Not sure'] },
            { id: 'meatLicense', label: 'Meat licensing / inspection status for each shop (state or federal), and where the certificates are kept', kind: 'long', placeholder: 'Northfield: … / Depot: …' },
            { id: 'insurance', label: 'Business insurance carrier, and does it cover online sales and pickup?', kind: 'text', placeholder: 'Carrier name, or “ask the agent”' },
            { id: 'backupOwner', label: 'Besides Mikey, who can sign in as owner if he is unavailable?', kind: 'text', placeholder: 'Name' },
        ],
    },
    {
        id: 'hours',
        short: 'Hours',
        icon: '🕒',
        title: '3. Hours and pickup',
        fields: [
            { id: 'butcherHours', label: 'Butcher Shop (Northfield) pickup hours', kind: 'text', placeholder: 'e.g. Tue–Sat 10:00 AM–6:00 PM' },
            { id: 'depotHours', label: 'The Depot (Winnetka) pickup hours', kind: 'text', hint: 'Now shown as Mon–Fri 10:30 AM–6:00 PM', placeholder: 'Mon–Fri 10:30 AM–6:00 PM' },
            { id: 'cutoff', label: 'Same-day order cutoff time at each store', kind: 'text', hint: 'Now 1:30 PM at the Depot', placeholder: 'e.g. 1:30 PM Depot / 2:00 PM Butcher' },
            { id: 'monday', label: 'This week’s Monday special: name and price', kind: 'text', placeholder: 'e.g. Italian Beef Kit — $28' },
        ],
    },
    {
        id: 'policies',
        short: 'Policies',
        icon: '⚖️',
        title: '4. Policies',
        fields: [
            { id: 'cancelPolicy', label: 'How late can a customer cancel an order?', kind: 'text', placeholder: 'e.g. Up to 2 hours before pickup' },
            { id: 'noShow', label: 'If a customer never picks up, what happens to the card hold or deposit?', kind: 'choice', options: ['Charge the held amount', 'Charge a small fee only', 'Release it, no charge', 'Not sure yet'], hint: 'Online holds last up to 7 days (2 days at a counter reader). Whatever you pick has to be shown plainly at checkout.' },
            { id: 'priceChange', label: 'Is the final price allowed to differ from the estimate after weighing?', kind: 'choice', options: ['Yes, within the stated limit', 'No, charge the estimate', 'Not sure yet'] },
            { id: 'priceBuffer', label: 'How much extra do you want held above the estimate to cover weight differences?', kind: 'text', hint: 'The customer is only ever charged the real weighed price, never more than what was held.', placeholder: 'e.g. 10%' },
            { id: 'policyOk', label: 'Have you read and approved the Terms and Privacy wording? (an Illinois attorney should also review it)', kind: 'choice', options: ['Yes', 'Changes needed', 'Not read yet'] },
            { id: 'policyChanges', label: 'Changes you want to the wording', kind: 'long', placeholder: 'Leave blank if the current wording looks good…' },
        ],
    },
    {
        id: 'orders',
        short: 'Orders',
        icon: '📦',
        title: '5. Orders and texts',
        fields: [
            { id: 'slotLimit', label: 'Most orders each store can fill in an hour', kind: 'text', placeholder: 'e.g. 10 per hour' },
            { id: 'outOfStock', label: 'If an item turns out to be out of stock, what should happen?', kind: 'choice', options: ['Text the customer first', 'Swap in a similar item', 'Remove it and refund'] },
            { id: 'weightRange', label: 'How far off the estimated weight is OK before you call the customer?', kind: 'text', placeholder: 'e.g. more than 15%' },
            { id: 'refunds', label: 'What do you do when a customer says an item was wrong or bad?', kind: 'long', placeholder: 'Replace, refund, store credit, photo needed…' },
            { id: 'pickupId', label: 'Who is allowed to pick up an order, and do you check ID?', kind: 'text', placeholder: 'e.g. name on the order, ID for big orders' },
            { id: 'smsOk', label: 'OK to text customers order updates? (Customers opt in at checkout and can reply STOP.)', kind: 'choice', options: ['Yes', 'Email only', 'Not sure'] },
            { id: 'smsSender', label: 'Which number should the texts come from?', kind: 'choice', options: ['New text-only number', 'Existing store line', 'Not sure'], hint: 'Texting from a business number needs a registration that can take a couple of weeks.' },
            { id: 'emailFrom', label: 'Which email address should order emails come from?', kind: 'text', placeholder: 'orders@hofherrmeatco.com' },
        ],
    },
    {
        id: 'tax',
        short: 'Tax & Money',
        icon: '💳',
        title: '6. Tax and money',
        note: 'Store tax rates, deposit/no-show reporting, and policy/card-on-file wording will need to be reviewed by your accountant and an Illinois attorney before real cards go live (no need to share their contact info here).',
        fields: [
            { id: 'cardStatementName', label: 'Name that should show on customers’ credit card statements', kind: 'text', hint: '5 to 22 characters. Customers who don’t recognize it call their bank, so keep it close to the store name. One name per store is optional.', placeholder: 'HOFHERR MEAT CO' },
            { id: 'depotPrepared', label: 'Illinois changed its food tax rules in 2026. Does the Depot offer seating (tables, stools, benches), and has your accountant said which items are taxed as prepared food?', kind: 'choice', options: ['Seating, accountant confirmed', 'Seating, not confirmed yet', 'No seating', 'Ask the accountant'], hint: 'Seating can make everything sold there taxed as prepared food, so this needs an accountant answer before launch.' },
            { id: 'butcherTax', label: 'Which Butcher Shop items are taxed and which are not (raw meat vs. cooked, hot or prepared items)?', kind: 'long', placeholder: 'Or “accountant will send the list”…' },
            { id: 'stripeStatus', label: 'Does the business already have a Stripe account, and is it in the business’s legal name (not a personal one)?', kind: 'choice', options: ['Yes, in the business name', 'Yes, but personal', 'No, will open one', 'Not sure'] },
            { id: 'bankAccount', label: 'Is there a business bank account ready for Stripe payouts?', kind: 'choice', options: ['Yes', 'Need to open one', 'Not sure'], hint: 'Don’t write account numbers here.' },
            { id: 'shopBillingReady', label: 'Ready to put shop services (SMS texts, Sanity Growth ~$30/mo, Google) on a Hofherr card?', kind: 'choice', options: ['Yes, ready', 'After reviewing costs', 'Not sure yet'] },
        ],
    },
    {
        id: 'products',
        short: 'Products',
        icon: '🥩',
        title: '7. Products',
        fields: [
            { id: 'pricesDone', label: 'Are the prices and in-stock status in the system final?', kind: 'choice', options: ['Yes', 'Some need changes', 'Not checked yet'] },
            { id: 'subscriptionBoxes', label: 'Keep or drop the subscription-box ideas on the site?', kind: 'choice', options: ['Keep for launch', 'Save for Phase 2', 'Drop completely'] },
            { id: 'giftCardBox', label: 'What should we do with the gift-card code box at checkout?', kind: 'choice', options: ['Connect Square', 'Run in Sanity', 'Hide for launch'], hint: 'Illinois gift cards generally can’t expire or lose value to fees, so “hide for launch” is the simplest.' },
            { id: 'suppliers', label: 'Where the supplier paperwork (farm and grade invoices) is kept', kind: 'text', placeholder: 'e.g. Northfield office binder' },
            { id: 'allergens', label: 'Allergens for house-made products (or where to find the list)', kind: 'long', hint: 'Think of the major nine: milk, egg, fish, shellfish, tree nuts, peanuts, wheat, soy, sesame. Also mention if raw and ready-to-eat items share equipment.', placeholder: 'Where the allergen list lives or notes for Mikey…' },
        ],
    },
    {
        id: 'people',
        short: 'People',
        icon: '👥',
        title: '8. People',
        fields: [
            { id: 'who', label: 'Who weighs and charges orders at each store', kind: 'long', placeholder: 'Northfield: … / Depot: …' },
            { id: 'alerts', label: 'Who should get staff alerts (names and cell numbers)', kind: 'long', hint: 'Each person needs to agree to receive the texts.', placeholder: 'Names and cell numbers…' },
            {
                id: 'staff',
                label: 'Staff who need a counter PIN (first name, store, role)',
                kind: 'long',
                hint: 'Employees will sign up directly on the site (/admin/signup) with their own @username and 4-digit counter PIN.',
                placeholder: 'First name · store · Butcher / Cashier / Manager',
            },
            { id: 'teamPhotos', label: 'Real team photos for the site — how should we get them?', kind: 'choice', options: ['I’ll send photos', 'Quick shoot at the shops', 'Keep current for now'] },
        ],
    },
    {
        id: 'equipment',
        short: 'Equipment',
        icon: '⚖️',
        title: '9. Equipment',
        fields: [
            { id: 'scaleTare', label: 'Does the counter scale already subtract paper, trays and tubs?', kind: 'choice', options: ['Yes', 'No', 'Not sure'] },
            { id: 'scaleModel', label: 'Scale make and model, and a USB or serial port if it has one', kind: 'text', placeholder: 'e.g. Hobart / CAS model' },
            { id: 'scaleCert', label: 'Scale certification: NTEP certificate number (on the scale’s sticker), the service company, and the date of the last seal or inspection', kind: 'text', hint: 'Customers are charged by weight, so the scale must be a legal-for-trade one.', placeholder: 'e.g. CC 12-034 · ABC Scale Co · sealed Oct 2026' },
            { id: 'reader', label: 'Do you want card readers at the counters at launch?', kind: 'choice', options: ['Yes, both stores', 'Online ordering first', 'Not sure'] },
            { id: 'readerFallback', label: 'If using counter readers, which internet/outage backup do you prefer?', kind: 'choice', options: ['S700 standalone mode', 'Cellular hotspot + battery', 'Old register / Paper Mode', 'Online ordering first'] },
            { id: 'scannerPrinter', label: 'Do you already have a counter barcode scanner and label printer?', kind: 'choice', options: ['Yes, both', 'Only one of them', 'Need to buy both', 'Not sure'] },
        ],
    },
    {
        id: 'launch',
        short: 'Launch',
        icon: '🚀',
        title: '10. Launch and content',
        fields: [
            { id: 'delivery', label: 'Pickup only, or also delivery / shipping?', kind: 'choice', options: ['Pickup only', 'Add delivery later', 'Want delivery at launch'] },
            { id: 'subsTerms', label: 'If subscription boxes stay: how often they run and how customers skip or cancel', kind: 'long', placeholder: 'Or “not for launch”…' },
            { id: 'googleBusiness', label: 'Are both stores claimed on Google Business Profile (hours, photos, order link)?', kind: 'choice', options: ['Yes, both', 'Only one', 'No', 'Not sure'] },
            { id: 'holidays', label: 'Holiday hours and days closed this season', kind: 'long', placeholder: 'e.g. closed Thanksgiving, Christmas Eve until 2 PM…' },
            { id: 'records', label: 'Where do weigh tickets and order records get kept for inspectors, and for how long?', kind: 'text', placeholder: 'Mikey can export them from the back office' },
            { id: 'launchDate', label: 'Target launch date, and who should try it first (a soft launch)?', kind: 'text', placeholder: 'e.g. regular customers the first week' },
        ],
    },
    {
        id: 'else',
        short: 'Notes',
        icon: '💬',
        title: '11. Anything else',
        fields: [
            { id: 'questions', label: 'Questions for Mikey', kind: 'long', placeholder: 'Anything you want clarified or walked through…' },
            { id: 'concerns', label: 'Anything that worries you about opening online ordering', kind: 'long', placeholder: 'Rush hour flow, cutoffs, pricing, etc…' },
        ],
    },
];

const ALL_FIELDS = SECTIONS.flatMap(s => s.fields);
const STORAGE_KEY = 'hofherr-sean-form-v1';

export default function SeanForm() {
    const [values, setValues] = useState<Record<string, string>>({});
    const [activeIdx, setActiveIdx] = useState(0);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const saved = JSON.parse(raw) as Record<string, string>;
                queueMicrotask(() => setValues(saved));
            }
        } catch {
            // ignore storage errors
        }
    }, []);

    const setValue = (id: string, v: string) => {
        const next = { ...values, [id]: v };
        setValues(next);
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
            // ignore storage errors
        }
    };

    const toggleChoice = (id: string, option: string) => {
        setValue(id, values[id] === option ? '' : option);
    };

    const buildAnswersText = () =>
        SECTIONS.map(
            section =>
                `${section.title}\n` +
                section.fields.map(f => `${f.label}\n  ${values[f.id]?.trim() || '(blank)'}`).join('\n')
        ).join('\n\n');

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(buildAnswersText());
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            // clipboard unavailable
        }
    };

    const countSection = (fields: Field[]) => fields.filter(f => Boolean(values[f.id]?.trim())).length;
    const filled = countSection(ALL_FIELDS);
    const total = ALL_FIELDS.length;
    const pct = Math.round((filled / total) * 100);
    const progressStyle = { '--progress': `${pct}%` } as CSSProperties;

    const activeSection = SECTIONS[activeIdx];
    const activeFilled = countSection(activeSection.fields);

    return (
        <>
            <div className={styles.shell}>
                <aside className={styles.sidebar} aria-label="Form sections">
                    <div className={styles.sidebarTop}>
                        <div className={styles.progressBox}>
                            <div className={styles.progressHeader}>
                                <h3 className={styles.sidebarHeading}>Sean&apos;s Checklist</h3>
                                <p className={styles.count}>
                                    {filled} / {total}
                                </p>
                            </div>
                            <div className={styles.progressTrack} aria-hidden="true">
                                <div className={styles.progressFill} style={progressStyle} />
                            </div>
                        </div>

                        <nav className={styles.navList} aria-label="Jump to section">
                            {SECTIONS.map((sec, idx) => {
                                const secFilled = countSection(sec.fields);
                                const isComplete = secFilled === sec.fields.length;
                                const isActive = idx === activeIdx;
                                return (
                                    <button
                                        key={sec.id}
                                        type="button"
                                        aria-current={isActive ? 'step' : undefined}
                                        className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
                                        onClick={() => setActiveIdx(idx)}
                                    >
                                        <span className={styles.navLabel}>
                                            <span aria-hidden="true">{sec.icon}</span>
                                            <span>{sec.short}</span>
                                        </span>
                                        <span
                                            className={`${styles.navBadge} ${isComplete ? styles.navBadgeDone : ''}`}
                                        >
                                            {isComplete ? '✓' : `${secFilled}/${sec.fields.length}`}
                                        </span>
                                    </button>
                                );
                            })}
                        </nav>
                    </div>

                    <div className={styles.sidebarActions}>
                        <button type="button" className={styles.btnPrimary} onClick={copy}>
                            {copied ? '✓ Copied for Mikey!' : '📋 Copy All Answers'}
                        </button>
                        <button type="button" className={styles.btnSecondary} onClick={() => window.print()}>
                            🖨️ Print Sheet
                        </button>
                    </div>
                </aside>

                <div className={styles.main}>
                    <div className={styles.mainScroll}>
                        <p className={styles.warn}>
                            <span aria-hidden="true">🔒</span>
                            <span>
                                Do not type passwords, full card or bank numbers, or Social Security numbers here. Say
                                where they are kept instead. Answers save in this browser only — use{' '}
                                <strong>Copy All Answers</strong> or <strong>Print Sheet</strong> to send them to Mikey.
                            </span>
                        </p>

                        <div className={styles.sectionHeader}>
                            <h3 className={styles.sectionTitle}>
                                <span aria-hidden="true">{activeSection.icon} </span>
                                {activeSection.title}
                            </h3>
                            <span className={styles.sectionCount}>
                                {activeFilled} of {activeSection.fields.length} filled
                            </span>
                        </div>

                        {activeSection.note && (
                            <p className={styles.sectionNote}>
                                <span aria-hidden="true">👤</span>
                                <span>{activeSection.note}</span>
                            </p>
                        )}

                        <div className={styles.grid}>
                            {activeSection.fields.map(f => {
                                const isFull = f.kind === 'long' || f.kind === 'choice';
                                const val = values[f.id] ?? '';
                                return (
                                    <div
                                        key={f.id}
                                        className={`${styles.field} ${isFull ? styles.fieldFull : ''}`}
                                    >
                                        {f.kind === 'choice' ? (
                                            <span id={`sean-${f.id}-label`} className={styles.label}>
                                                {f.label}
                                            </span>
                                        ) : (
                                            <label htmlFor={`sean-${f.id}`} className={styles.label}>
                                                {f.label}
                                            </label>
                                        )}
                                        {f.hint && <span className={styles.hint}>{f.hint}</span>}

                                        {f.kind === 'choice' ? (
                                            <div
                                                className={styles.choiceGroup}
                                                role="group"
                                                aria-labelledby={`sean-${f.id}-label`}
                                            >
                                                {f.options.map(option => {
                                                    const selected = val === option;
                                                    return (
                                                        <button
                                                            key={option}
                                                            type="button"
                                                            aria-pressed={selected}
                                                            className={`${styles.choicePill} ${
                                                                selected ? styles.choicePillActive : ''
                                                            }`}
                                                            onClick={() => toggleChoice(f.id, option)}
                                                        >
                                                            {selected ? `✓ ${option}` : option}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        ) : f.kind === 'long' ? (
                                            <textarea
                                                id={`sean-${f.id}`}
                                                className={styles.input}
                                                rows={3}
                                                placeholder={f.placeholder}
                                                value={val}
                                                onChange={e => setValue(f.id, e.target.value)}
                                            />
                                        ) : (
                                            <input
                                                id={`sean-${f.id}`}
                                                type="text"
                                                className={styles.input}
                                                placeholder={f.placeholder}
                                                value={val}
                                                onChange={e => setValue(f.id, e.target.value)}
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className={styles.footer}>
                        <button
                            type="button"
                            className={styles.navBtn}
                            disabled={activeIdx === 0}
                            onClick={() => setActiveIdx(idx => Math.max(0, idx - 1))}
                        >
                            ← Previous
                        </button>
                        <span className={styles.footerStep}>
                            Section {activeIdx + 1} of {SECTIONS.length}
                        </span>
                        {activeIdx < SECTIONS.length - 1 ? (
                            <button
                                type="button"
                                className={styles.navBtnNext}
                                onClick={() => setActiveIdx(idx => Math.min(SECTIONS.length - 1, idx + 1))}
                            >
                                Next: {SECTIONS[activeIdx + 1].short} →
                            </button>
                        ) : (
                            <button type="button" className={styles.navBtnNext} onClick={copy}>
                                {copied ? '✓ Copied!' : 'Finish & Copy Answers'}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Print-only full sheet so printing includes every section */}
            <div className={styles.printSheet} aria-hidden="true">
                <h2 className={styles.printTitle}>Hofherr Meat Co. — Form for Sean</h2>
                <p className={styles.printNote}>
                    {filled} of {total} answered · Do not write passwords, full card/bank numbers, or SSNs here.
                </p>
                {SECTIONS.map(section => (
                    <div key={section.id} className={styles.printSection}>
                        <h3 className={styles.printSectionTitle}>{section.title}</h3>
                        {section.fields.map(f => (
                            <p key={f.id} className={styles.printRow}>
                                {f.label}:{' '}
                                <span className={styles.printAnswer}>{values[f.id]?.trim() || '_______________'}</span>
                            </p>
                        ))}
                    </div>
                ))}
            </div>
        </>
    );
}
