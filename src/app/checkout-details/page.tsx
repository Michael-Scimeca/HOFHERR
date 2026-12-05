import type { Metadata } from 'next';
import Link from 'next/link';
import DepositCompareSimulator from './DepositCompareSimulator';
import styles from './page.module.css';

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
        body: 'The checkbox starts unticked and names all three things: the deposit now, the balance charged after weighing, and the maximum total. The order cannot be placed without it.',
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
        title: 'A record for the customer',
        body: 'The confirmation page and the confirmation email give the customer the order, the pickup window and a receipt.',
    },
];

const TO_CONFIRM: string[] = [
    '[Before Live Cards] Ask Stripe to confirm the saved-card wording meets its rules, and the card networks’ rules, for charging a stored card later for an amount that is not fixed at checkout.',
    '[Done] Card numbers are held only by Stripe and never stored on the site or in the Sanity order database.',
    '[Done] Proof of consent is stored with every order (agreed timestamp, exact checkbox text shown, Butcher Counter Credit / deposit, and maximum capped total).',
    '[Done] Deposit / Butcher Counter Credit, refund, cancellation, no-show, and catering deposit rules are written into the Terms page.',
    '[Before Live Cards] Check with an accountant how Illinois food sales tax applies to these items and whether tax is collected with the counter credit or with the final charge.',
    '[Done] Privacy page updated to cover Stripe saved payment methods, Resend order emails, and Bird SMS updates.',
    '[Done in Admin · Keep Shop Scale Certified] The Admin Weigh-at-Pickup panel prints a Counter Scale Receipt showing actual weight, price/lb, Butcher Counter Credit applied, tax, final balance, and NTEP scale certification — keep the physical shop scale certification current.',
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

export default function CheckoutDetailsPage() {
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
