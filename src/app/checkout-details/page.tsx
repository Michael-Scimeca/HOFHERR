import type { Metadata } from 'next';
import Link from 'next/link';
import QRCode from 'qrcode';
import DepositCompareSimulator from './DepositCompareSimulator';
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
        title: 'Hold today (≤ 4 days), Order Deposit only for far-out orders (5+ days)',
        body: 'Pickups within 4 days place a temporary Stripe manual-capture authorization hold up to the capped maximum (reduces available credit until released; 24h+ safety margin before Visa’s ~5-day MIT hold expiry). Pickups 5+ days out use the flat Order Deposit tiers ($50+) or SetupIntent ($0 reserved, under $50).',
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
        body: 'Until 10DLC carrier approval is complete, SMS marketing opt-ins and "we’ll text you" copy are gated off (order confirmations and ready alerts go by email; phone is used only if a butcher needs to call about substitutions). Once 10DLC is approved and enabled, TCPA quiet hours (8am–9pm Central) and STOP/HELP handling are enforced automatically.',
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

const TO_CONFIRM: string[] = [
    '[Before Live Cards] Ask Stripe to confirm the saved-card wording meets its rules, and the card networks’ rules, for charging a stored card later for an amount that is not fixed at checkout.',
    '[Before Live Cards] Sales tax is charged per item and per store (groceries vs hot/prepared food, drinks, catering and merchandise) on the final weighed total. Have an accountant confirm the rates for both addresses in MyTax Illinois and which period Order Deposits are reported in.',
    '[Ask Owner / Scale Setup] Packaging Tare Weights: Does your physical counter scale already tare out butcher paper, foam trays, and deli tubs automatically (keep default 0.00 lb Scale Tared), or should we adjust the built-in presets to match the exact weights of Hofherr’s paper (0.04 lb), foam trays (0.06 lb), and deli tubs (0.08 lb)?',
    '[Ask Owner / Hardware Scale] Live USB / Serial Scale Connector: Do you already have a USB/Serial legal-for-trade digital scale (like a Brecknell 6710U or CAS SW-RS), and do you want to use live 1-click weight streaming on the counter screen? Software support is already built in ($0/mo); or keep scanning printed Hobart/CAS stickers / typing weights.',
];


interface Principle {
    principle: string;
    built: string;
    why: string;
}

const PRINCIPLES: Principle[] = [
    {
        principle: 'Commitment',
        built: 'A temporary card hold on near-term orders (≤ 4 days), and a flat Order Deposit on pre-orders 5+ days out.',
        why: 'People follow through on things they have already committed toward. A hold or small upfront deposit cuts no-shows, which matters when meat is cut to order and cannot go back in the case. Flat dollar tiers are easier to understand at a glance than a percentage.',
    },
    {
        principle: 'Clear Order Deposit (Illinois-compliant)',
        built: 'Labelled "Order Deposit (applied to your order)" for pre-orders 5+ days out ($50+).',
        why: 'Explicitly framing the prepayment as an Order Deposit applied to the ticket keeps counter math clean ($20/$40/$75/$100) while ensuring a forfeited no-show deposit is never misclassified as store credit or a gift certificate under Illinois law.',
    },
    {
        principle: 'Certainty',
        built: 'The "Most you could pay" line and the $15 cap.',
        why: 'The biggest worry with by-the-pound ordering is not knowing the final bill. A hard ceiling removes that worry, so the customer can say yes without doing math.',
    },
    {
        principle: 'Goal-gradient effect',
        built: 'Prototype only (not in the live cart yet): a progress bar toward a free compound butter.',
        why: 'People push harder the closer they are to a goal (Kivetz, Urminsky & Zheng, 2006). Seeing "$2 more" makes adding one small item feel like finishing something.',
    },
    {
        principle: 'Zero-price effect',
        built: 'Prototype only: the reward is a free item, not a discount.',
        why: 'Free is valued far above its cash price (Shampanier, Mazar & Ariely, 2007). A free $6.99 butter pulls harder than $6.99 off, and it puts a house product in a new kitchen.',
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
        built: 'Sean’s photo and "Sean Hofherr & his butchers cut this fresh" at checkout. The "Ooo yeah!" cheer is prototype only.',
        why: 'People feel more obligation to a person than to a company. Putting Sean at the moment of commitment makes the order feel like a promise to someone, which helps pickup rates and loyalty. The cheer also softens the moment of paying.',
    },
    {
        principle: 'Suggest at the moment of decision',
        built: 'Prototype only (/buy-test): "Goes with your order" one-tap add-ons in the cart.',
        why: 'The best time to offer a rub or tallow is when the steak is already in the cart. One tap, no leaving the drawer.',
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
        built: 'No deposit on small orders, and no charge today on near-term orders.',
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
                    <nav className={styles.heroTabs} aria-label="Page sections">
                        <a href="#walkthrough" className={`${styles.heroTab} ${styles.heroTabPrimary}`}>
                            🧾 Checkout &amp; Ordering
                        </a>
                        <a href="#depot-social-video" className={styles.heroTab}>
                            🎬 Social Media Videos
                        </a>
                        <a href="#email" className={styles.heroTab}>
                            ✉️ Email Setup
                        </a>
                    </nav>
                </div>
            </header>

            <section id="walkthrough" aria-labelledby="walkthrough-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="walkthrough-heading" className={styles.sectionTitle}>
                            Watch the ordering flow
                        </h2>
                        <p className={styles.sectionSub}>
                            A 4-minute walkthrough of the whole flow: choose a shop, reorder, build the cart, place a
                            hold or deposit, and track the order.
                        </p>
                    </div>
                    <div className={styles.videoFrame}>
                        <video
                            className={styles.video}
                            controls
                            playsInline
                            preload="metadata"
                            poster="/images/checkout-details/ordering-flow-poster.jpg?v=2"
                            aria-label="Walkthrough video of the Hofherr online ordering and checkout flow"
                        >
                            <source src="/videos/ordering-flow.mp4?v=2" type="video/mp4" />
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
                                <h3 className={styles.cardTitle}>Option 1: Flat Order Deposit (5+ Days Out)</h3>
                                <span className={styles.compareTagActive}>Active Setup · Recommended</span>
                            </div>
                            <p className={styles.body}>
                                Clean round tiers ($0 / $20 / $40 / $75 / $100) labelled{' '}
                                <strong>Order Deposit (applied to your order)</strong> for advance and holiday
                                pre-orders 5+ days out — easy for customers to understand and compliant with Illinois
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
                    <div className={styles.sectionHead}>
                        <h2 id="prices-heading" className={styles.sectionTitle}>
                            How prices are protected
                        </h2>
                        <p className={styles.sectionSub}>
                            A shopping cart lives in the customer’s browser, where it can be out of date or altered. The
                            checkout never relies on it for money.
                        </p>
                    </div>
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
                        The weight allowance is {Math.round(WEIGHT_TOLERANCE * 100)}% per cut-to-order item, and the
                        whole order can never be more than ${MAX_OVERAGE_CAP} over the estimated subtotal, plus tax.
                    </p>
                </div>
            </section>

            <section id="legal" aria-labelledby="legal-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="legal-heading" className={styles.sectionTitle}>
                            What the customer is told and agrees to
                        </h2>
                        <p className={styles.sectionSub}>
                            Charging a saved card later for an amount that is not fixed at checkout only works when the
                            customer knows the terms first. These disclosures are built into the page.
                        </p>
                    </div>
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
                            <strong>Pre-order 5+ days out, $50 or more (example: $40 deposit, $130.16 maximum):</strong> &ldquo;
                            {consentExample}&rdquo;
                        </p>
                        <p className={styles.body}>
                            <strong>Card saved only, nothing charged (example: $46.20 maximum):</strong> &ldquo;{consentExampleNoDeposit}
                            &rdquo;
                        </p>
                        <p className={styles.note}>
                            The same wording is saved with the order, along with the time it was agreed to, the credit
                            amount and the maximum total.
                        </p>
                    </div>
                    <div className={styles.callout}>
                        <h3 className={styles.cardTitle}>To confirm before launch</h3>
                        <p className={styles.body}>
                            This page describes what the site does. It is not legal advice. These points need sign-off
                            from the payment processor, an attorney or an accountant before real cards are charged.
                        </p>
                        <ul className={styles.list}>
                            {TO_CONFIRM.map(item => (
                                <li key={item}>{item}</li>
                            ))}
                        </ul>
                        <p className={styles.body}>
                            Current policies: <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy</Link>.
                        </p>
                    </div>
                </div>
            </section>

            <section id="psychology" aria-labelledby="psychology-heading" className="section-sm">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="psychology-heading" className={styles.sectionTitle}>
                            Why it was built this way
                        </h2>
                        <p className={styles.sectionSub}>
                            Each choice on the order page has a reason behind it. These are design reasons drawn from
                            consumer research, not measured results from this site yet. The wider research is on the{' '}
                            <Link href="/sales-psychology">sales psychology page</Link>.
                        </p>
                    </div>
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
        </main>
    );
}
