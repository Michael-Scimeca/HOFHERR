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
        'Walkthrough video, feature list, deposit rules, customer disclosures and the reasoning behind the Hofherr Meat Co. online order and checkout flow.',
    robots: { index: false, follow: false },
};

interface DepositRow {
    range: string;
    deposit: string;
    note: string;
}

const DEPOSIT_ROWS: DepositRow[] = [
    { range: 'Under $50', deposit: 'None', note: 'Card saved only. Nothing charged until the order is weighed.' },
    { range: '$50 to $100', deposit: '$20', note: 'Flat deposit, charged at checkout.' },
    { range: '$100 to $200', deposit: '$40', note: 'Flat deposit, charged at checkout.' },
    { range: '$200 to $400', deposit: '$75', note: 'Flat deposit, charged at checkout.' },
    { range: 'Over $400', deposit: '$100', note: 'Flat deposit, charged at checkout.' },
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
        body: 'The checkbox starts unticked and spells out everything the card networks ask for: the card is saved with Stripe, the deposit charged today, the balance charged at pickup for the weighed price plus sales tax, the maximum total, the emailed receipt, and where the refund terms are. The order cannot be placed without it, and the exact wording is stored with the order.',
    },
    {
        title: 'The deposit schedule in full',
        body: 'All five tiers are visible in the cart, so the deposit is never a surprise at the last step.',
    },
    {
        title: 'Refund terms at the point of payment',
        body: 'Directly under the checkout button: "Deposit is refundable until we start cutting." Under $50 it reads "Nothing is charged until your order is weighed."',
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
        body: 'Next to the mobile number field: texts are about this order only, message and data rates may apply, reply STOP to opt out. Every order text ends with the STOP line.',
    },
    {
        title: 'A record for the customer',
        body: 'The confirmation page and email give the customer the order, the pickup window and the estimate. Stripe emails a receipt for the deposit and a second one when the balance is charged, and the counter prints a scale receipt at pickup.',
    },
];

const CHECKOUT_STEPS: Point[] = [
    {
        title: 'Cart and store',
        body: 'The customer shops one store at a time (Northfield Butcher Shop or the Winnetka Depot). The cart shows each line’s estimate, the free-butter progress bar, the deposit tier they are in, and the most they could pay.',
    },
    {
        title: 'Sign in or continue as guest',
        body: 'A signed-in customer’s name, email and phone are filled in. A guest enters name and a 10-digit mobile number; email is optional but needed for emailed receipts.',
    },
    {
        title: 'Pick a pickup window',
        body: '15-minute windows on the next available days. Same-day ordering closes two hours before the shop closes (1:30pm at the Depot); after that the first window offered is the next business day.',
    },
    {
        title: 'Choose how to pay',
        body: 'Pay Online (card, Apple Pay or Google Pay) is the default. Pay at Store charges nothing online and the whole weighed total is paid at the counter. A Hofherr gift card code can be applied.',
    },
    {
        title: 'Review the order summary',
        body: 'Subtotal, sales tax by rate, estimated total, "Most you could pay", the five deposit tiers with theirs highlighted, the Butcher Counter Credit due today and the estimated balance at pickup.',
    },
    {
        title: 'Tick the consent box',
        body: 'Pay Online orders cannot be placed until the unticked box is ticked. If any price changed since the item went in the cart, the box is cleared and the customer sees the new total before agreeing again.',
    },
    {
        title: 'Pay the credit or save the card',
        body: 'Orders of $50 or more pay the flat Butcher Counter Credit now and the card is saved for the balance. Orders under $50 only save the card; nothing is charged. Card details are typed into Stripe’s own secure fields.',
    },
    {
        title: 'Order received',
        body: 'The confirmation page shows the order number, pickup window and estimate. A confirmation email and text go out, the order appears on the admin board, and stock is reduced.',
    },
    {
        title: 'Ready, weighed and paid',
        body: 'The customer gets a "weighed and ready" text. At pickup the order is weighed, the credit is subtracted, the balance is charged to the saved card (or paid at the counter), and a scale receipt is printed.',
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

const STAFF_STEPS: Point[] = [
    {
        title: 'Order arrives',
        body: 'It shows on the admin board for its store with the pickup window, items, cut notes and whether a card is on file. Nothing needs to be entered.',
    },
    {
        title: 'Start cutting',
        body: 'Moving the order to "On the Block" is the point the customer’s deposit stops being refundable. Before that, a cancellation refunds the deposit in full.',
    },
    {
        title: 'Mark ready',
        body: 'One tap sends the "weighed and ready" text and email. Weights do not have to be entered ahead of time.',
    },
    {
        title: 'Weigh at pickup',
        body: 'When the customer arrives, staff type the net weight for each by-the-pound item into the Weigh-at-Pickup panel. Anything over the 5% allowance is billed at the allowance, not the scale.',
    },
    {
        title: 'Charge the balance',
        body: 'One button charges the saved card for the weighed total plus tax, minus the credit. If the order weighs in under the credit, the difference is refunded to the card. A balance under $0.50 is collected at the counter or waived.',
    },
    {
        title: 'If the card fails',
        body: 'Staff see a plain reason (declined, not enough funds, expired, or the bank wants the customer to approve it) and can try again or take payment at the counter.',
    },
    {
        title: 'Print the scale receipt',
        body: 'The Counter Scale Receipt lists net weight, price per pound, sales tax by rate, credit applied and the final balance.',
    },
    {
        title: 'No-shows',
        body: 'If an order is not picked up, staff can send a reminder, then record whether the meat was restocked or lost and whether the credit was kept or waived.',
    },
];

const TO_CONFIRM: string[] = [
    '[Before Live Cards] Ask Stripe to confirm the saved-card wording meets its rules, and the card networks’ rules, for charging a stored card later for an amount that is not fixed at checkout.',
    '[Done] Card numbers are held only by Stripe and never stored on the site or in the Sanity order database.',
    '[Done] Proof of consent is stored with every order (agreed timestamp, exact checkbox text shown, Butcher Counter Credit / deposit, and maximum capped total).',
    '[Done] Deposit / Butcher Counter Credit, refund, cancellation, no-show, and catering deposit rules are written into the Terms page.',
    '[Before Live Cards] Sales tax is now charged per item and per store (groceries vs hot/prepared food, drinks, catering and merchandise) on the final weighed total. Have an accountant confirm the rates for both addresses and which period the counter credit deposit is reported in.',
    '[Done] Checkout looks up every price on the server (product database first, then the built-in catalog). A price sent by the browser is never charged; unknown and quote-only items are refused.',
    '[Done] The saved-card consent wording is one shared text used by the checkbox, the stored order record and the server.',
    '[Done] The pickup balance charge emails a Stripe receipt, and every order text ends with "Reply STOP to opt out."',
    '[Done] Privacy page updated to cover Stripe saved payment methods, Resend order emails, and Bird SMS updates.',
    '[Done in Admin · Keep Shop Scale Certified] The Admin Weigh-at-Pickup panel prints a Counter Scale Receipt showing actual weight, price/lb, Butcher Counter Credit applied, tax, final balance, and NTEP scale certification — keep the physical shop scale certification current.',
    '[Ask Owner / Scale Setup] Packaging Tare Weights: Does your physical counter scale already tare out butcher paper, foam trays, and deli tubs automatically (keep default 0.00 lb Scale Tared), or should we adjust the built-in presets to match the exact weights of Hofherr’s paper (0.04 lb), foam trays (0.06 lb), and deli tubs (0.08 lb)?',
    '[Ask Owner / Hardware Scale] Live USB / Serial Scale Connector: Do you already have a USB/Serial legal-for-trade digital scale (like a Brecknell 6710U or CAS SW-RS), and do you want to use live 1-click weight streaming on the counter screen (drop a cut on the platter → weight fills automatically, zero typing)? Software support is already built in ($0/mo); if you need new hardware, an NTEP legal-for-trade USB POS scale runs ~$300–$450 one-time — or we can hide the USB Scale buttons if you prefer scanning printed Hobart/CAS stickers or typing weights.',
];

interface Principle {
    principle: string;
    built: string;
    why: string;
}

const PRINCIPLES: Principle[] = [
    {
        principle: 'Commitment',
        built: 'A flat Butcher Counter Credit on orders of $50 or more.',
        why: 'People follow through on things they have already paid toward. Loading a small upfront credit cuts no-shows, which matters when the meat is cut to order and cannot go back in the case. Flat dollar tiers are easier to understand at a glance than a percentage.',
    },
    {
        principle: 'Counter Credit, not "deposit"',
        built: 'Framed as "Butcher Counter Credit" instead of a deposit or down payment, plus the "$0 extra due today" tier nudge.',
        why: 'Words like "deposit" or "down payment" feel like a penalty or a hold. Framing the exact same money as loaded Butcher Counter Credit triggers the "Monopoly Money" effect (Raghubir & Srivastava, 2008): customers feel like they already have credit waiting on their ticket, so they gladly add more cuts online and grab extra rubs, sausages, or sides from the case at pickup.',
    },
    {
        principle: 'Certainty',
        built: 'The "Most you could pay" line and the $15 cap.',
        why: 'The biggest worry with by-the-pound ordering is not knowing the final bill. A hard ceiling removes that worry, so the customer can say yes without doing math.',
    },
    {
        principle: 'Goal-gradient effect',
        built: 'The progress bar toward a free compound butter.',
        why: 'People push harder the closer they are to a goal (Kivetz, Urminsky & Zheng, 2006). Seeing "$2 more" makes adding one small item feel like finishing something.',
    },
    {
        principle: 'Zero-price effect',
        built: 'The reward is a free item, not a discount.',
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
        built: 'Sean’s photo, "Sean Hofherr & his butchers cut this fresh", and the "Ooo yeah!" when the box is ticked.',
        why: 'People feel more obligation to a person than to a company. Putting Sean at the moment of commitment makes the order feel like a promise to someone, which helps pickup rates and loyalty. The cheer also softens the moment of paying.',
    },
    {
        principle: 'Suggest at the moment of decision',
        built: '"Goes with your order" one-tap add-ons in the cart.',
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
        built: 'No deposit under $50.',
        why: 'A deposit on a pound of bratwurst would cost more goodwill than it protects. Small orders stay quick, and the shop’s risk on them is low.',
    },
];

export default async function CheckoutDetailsPage() {
    const depotItalianBeefPath = '/online-orders?store=depot&add=Italian%20Beef%20Sandwich&price=%2414.99';
    const depotItalianBeefPublicUrl = `https://meat-hofherr.netlify.app${depotItalianBeefPath}`;
    const depotQrDataUrl = await QRCode.toDataURL(depotItalianBeefPublicUrl, {
        width: 320,
        margin: 1,
        color: { dark: '#0b0b0b', light: '#ffffff' },
    });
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
                        How a customer goes from choosing a shop to picking up a wrapped order: what each part of the
                        online order page does, what the customer is told and agrees to, and why it was built this way.
                    </p>
                </div>
            </header>

            <section id="walkthrough" aria-labelledby="walkthrough-heading" className="section">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="walkthrough-heading" className={styles.sectionTitle}>
                            Watch the ordering flow
                        </h2>
                        <p className={styles.sectionSub}>
                            A 77-second walkthrough of the whole flow: choose a shop, reorder, build the cart, pay the
                            deposit, and track the order.
                        </p>
                    </div>
                    <div className={styles.videoFrame}>
                        <video
                            className={styles.video}
                            controls
                            playsInline
                            preload="metadata"
                            poster="/images/checkout-details/ordering-flow-poster.jpg"
                            aria-label="Walkthrough video of the Hofherr online ordering and checkout flow"
                        >
                            <source src="/videos/ordering-flow.mp4" type="video/mp4" />
                            <track kind="captions" srcLang="en" label="English captions" />
                        </video>
                    </div>
                </div>
            </section>

            <section id="depot-social-video" aria-labelledby="depot-social-video-heading" className="section">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="depot-social-video-heading" className={styles.sectionTitle}>
                            The Depot — Social Media Video (With Sound)
                        </h2>
                        <p className={styles.sectionSub}>
                            A 17-second widescreen social spot for Hofherr Meat Co. at The Depot featuring Italian Beef,
                            produced with full audio for Instagram, Facebook, and YouTube.
                        </p>
                    </div>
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
                                📱 Live QR Deep-Link: Goes Straight to The Depot &amp; Adds Italian Beef
                            </h3>
                            <p className={styles.qrDesc}>
                                Any QR code on a video, window poster, table tent, or flyer can point directly to a
                                specific location and automatically add the featured item to the customer&apos;s cart.
                                Point your phone camera at this QR code (or click the test button below):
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
                                    <strong>Opens the cart drawer ready for pickup</strong> — works for any cut, sandwich, or holiday roast.
                                </li>
                            </ol>
                            <div className={styles.qrActions}>
                                <Link href={depotItalianBeefPath} className={styles.qrCta}>
                                    🥖 Test QR Link → Open The Depot &amp; Add Italian Beef
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section id="deposit" aria-labelledby="deposit-heading" className="section">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="deposit-heading" className={styles.sectionTitle}>
                            How the deposit works
                        </h2>
                        <p className={styles.sectionSub}>
                            Meat sold by the pound cannot be priced exactly until it is cut. The customer pays a flat
                            deposit at checkout, the card is saved, and the balance is charged for the true weight at
                            pickup.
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
                                <h3 className={styles.cardTitle}>Option 1: Flat Butcher Counter Credit</h3>
                                <span className={styles.compareTagActive}>Active Setup · Recommended</span>
                            </div>
                            <p className={styles.body}>
                                Clean round tiers ($0 / $20 / $40 / $75 / $100) framed as{' '}
                                <strong>Butcher Counter Credit</strong> instead of a &ldquo;deposit&rdquo; or
                                &ldquo;down payment.&rdquo; Calling it credit makes it feel like loaded store money on
                                their ticket — giving shoppers the itch to spend more online and grab extra rubs,
                                sausages, or cuts at the counter.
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

            <section id="steps" aria-labelledby="steps-heading" className="section">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="steps-heading" className={styles.sectionTitle}>
                            Checkout, step by step
                        </h2>
                        <p className={styles.sectionSub}>
                            What the customer sees and does from the cart to walking out with the order.
                        </p>
                    </div>
                    <div className={styles.disclosureGrid}>
                        {CHECKOUT_STEPS.map((point, idx) => (
                            <article key={point.title} className={styles.card}>
                                <div className={styles.disclosureHead}>
                                    <span className={styles.disclosureNum}>{String(idx + 1).padStart(2, '0')}</span>
                                    <h3 className={styles.cardTitle}>{point.title}</h3>
                                </div>
                                <p className={styles.body}>{point.body}</p>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            <section id="tax" aria-labelledby="tax-heading" className="section">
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
                            The Butcher Counter Credit is a prepayment and is not taxed on its own. Buying a gift card is
                            not taxed; a gift card is applied after tax, like any other payment.
                        </li>
                    </ul>
                </div>
            </section>

            <section id="prices" aria-labelledby="prices-heading" className="section">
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
                    <div className={styles.disclosureGrid}>
                        {PRICE_PROTECTIONS.map((point, idx) => (
                            <article key={point.title} className={styles.card}>
                                <div className={styles.disclosureHead}>
                                    <span className={styles.disclosureNum}>{String(idx + 1).padStart(2, '0')}</span>
                                    <h3 className={styles.cardTitle}>{point.title}</h3>
                                </div>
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

            <section id="staff" aria-labelledby="staff-heading" className="section">
                <div className={`container ${styles.stack}`}>
                    <div className={styles.sectionHead}>
                        <h2 id="staff-heading" className={styles.sectionTitle}>
                            What staff do
                        </h2>
                        <p className={styles.sectionSub}>
                            The flow is built to add as little counter work as possible: nothing is entered until the
                            customer is standing there.
                        </p>
                    </div>
                    <div className={styles.disclosureGrid}>
                        {STAFF_STEPS.map((point, idx) => (
                            <article key={point.title} className={styles.card}>
                                <div className={styles.disclosureHead}>
                                    <span className={styles.disclosureNum}>{String(idx + 1).padStart(2, '0')}</span>
                                    <h3 className={styles.cardTitle}>{point.title}</h3>
                                </div>
                                <p className={styles.body}>{point.body}</p>
                            </article>
                        ))}
                    </div>
                </div>
            </section>

            <section id="legal" aria-labelledby="legal-heading" className="section">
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
                    <div className={styles.disclosureGrid}>
                        {DISCLOSURES.map((point, idx) => {
                            const isLast = idx === DISCLOSURES.length - 1;
                            const num = String(idx + 1).padStart(2, '0');
                            return (
                                <article
                                    key={point.title}
                                    className={`${styles.card} ${isLast ? styles.disclosureSummaryCard : ''}`}
                                >
                                    <div className={styles.disclosureHead}>
                                        <span className={styles.disclosureNum}>{num}</span>
                                        <h3 className={styles.cardTitle}>{point.title}</h3>
                                    </div>
                                    <p className={styles.body}>{point.body}</p>
                                </article>
                            );
                        })}
                    </div>
                    <div className={styles.card}>
                        <h3 className={styles.cardTitle}>The exact words next to the checkbox</h3>
                        <p className={styles.body}>
                            <strong>Order of $50 or more (example: $40 credit, $130.16 maximum):</strong> &ldquo;
                            {consentExample}&rdquo;
                        </p>
                        <p className={styles.body}>
                            <strong>Order under $50 (example: $46.20 maximum):</strong> &ldquo;{consentExampleNoDeposit}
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

            <section id="psychology" aria-labelledby="psychology-heading" className="section">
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
                    <div className={styles.cardGrid}>
                        {PRINCIPLES.map(item => (
                            <article key={item.principle} className={styles.card}>
                                <h3 className={styles.cardTitle}>{item.principle}</h3>
                                <p className={styles.built}>{item.built}</p>
                                <p className={styles.body}>{item.why}</p>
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
        </main>
    );
}
