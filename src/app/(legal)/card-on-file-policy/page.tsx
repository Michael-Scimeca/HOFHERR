import Link from 'next/link';
import ContactLink from '@/components/ContactLink';
import PageHero from '@/components/PageHero';
import styles from '../legal.module.css';

export const metadata = {
    title: 'Card-on-File, Weight-Adjustment & Refund Policy — Hofherr Meat Co.',
    description:
        'Standalone Card-on-File (CoF) authorization terms, scale-weight pricing adjustments, pre-authorization holds, and refund/cancellation policy for Hofherr Meat Co.',
    alternates: { canonical: 'https://hofherrmeatco.com/card-on-file-policy' },
};

const TOC_ITEMS = [
    { id: 'cof-consent', index: '1.', label: 'Card-on-File Authorization' },
    { id: 'scale-weight', index: '2.', label: 'Scale-Weight Adjustments & Cap' },
    { id: 'preauth-vs-deposit', index: '3.', label: 'Pre-Auth Holds vs. Order Deposits' },
    { id: 'cancellations-refunds', index: '4.', label: 'Cancellations, No-Shows & Refunds' },
    { id: 'revoking-card', index: '5.', label: 'Updating or Removing Your Card' },
];

export default function CardOnFilePolicyPage() {
    return (
        <main className={styles.pageWrap}>
            <PageHero
                title={
                    <>
                        Card-on-File &amp; <em>Weight Policy</em>
                    </>
                }
                lead="Presented separately from our general Terms of Service per Visa and Mastercard stored-credential guidelines. Here is exactly how your card is authorized, how hand-cut scale weights are settled, and how refunds work."
            >
                <p className={styles.effective}>
                    Effective: <time dateTime="2026-12-08">December 8, 2026</time>
                </p>
            </PageHero>

            <section id="cof-content" aria-labelledby="cof-content-heading" className="section">
                <div className="container">
                    <div className={styles.legalGrid}>
                        <aside className={styles.sidebar} aria-label="Document navigation">
                            <nav className={styles.sidebarPanel} aria-label="Policy sections">
                                <h2 className={styles.sidebarHeading}>On This Page</h2>
                                <ol className={styles.tocList}>
                                    {TOC_ITEMS.map((item) => (
                                        <li key={item.id}>
                                            <a href={`#${item.id}`} className={styles.tocLink}>
                                                <span className={styles.tocIndex}>{item.index}</span>
                                                <span>{item.label}</span>
                                            </a>
                                        </li>
                                    ))}
                                </ol>
                            </nav>

                            <nav className={styles.sidebarPanel} aria-label="Legal policies">
                                <h2 className={styles.sidebarHeading}>Legal Policies</h2>
                                <ul className={styles.policyList}>
                                    <li>
                                        <Link href="/terms" className={styles.policyLink}>
                                            <span>Terms of Service</span>
                                            <svg
                                                width="14"
                                                height="14"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="2"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                aria-hidden="true"
                                            >
                                                <polyline points="9 18 15 12 9 6" />
                                            </svg>
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href="/privacy" className={styles.policyLink}>
                                            <span>Privacy Policy</span>
                                            <svg
                                                width="14"
                                                height="14"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="2"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                aria-hidden="true"
                                            >
                                                <polyline points="9 18 15 12 9 6" />
                                            </svg>
                                        </Link>
                                    </li>
                                    <li>
                                        <Link
                                            href="/card-on-file-policy"
                                            aria-current="page"
                                            className={`${styles.policyLink} ${styles.policyLinkActive}`}
                                        >
                                            <span>Card-on-File &amp; Weight Policy</span>
                                        </Link>
                                    </li>
                                </ul>
                            </nav>
                        </aside>

                        <article className={styles.documentSurface} aria-labelledby="cof-content-heading">
                            <div className={styles.docHeader}>
                                <h2 id="cof-content-heading" className={styles.docHeading}>
                                    Stored-Credential &amp; Scale-Weight Policy
                                </h2>
                                <span className={styles.docMeta}>Northfield &amp; Winnetka, IL &middot; Visa &amp; Mastercard MIT</span>
                            </div>

                            <div className={styles.clauseListWrap}>
                                <div id="cof-consent" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>1. Card-on-File Authorization (Stored Credential)</h3>
                                    <p className={styles.clauseProse}>
                                        When you check out online with a credit/debit card, Apple Pay, or Google Pay at
                                        Hofherr Meat Co., you authorize us (through our PCI-DSS Level 1 payment processor,
                                        <strong> Stripe</strong>) to store your payment credential and initiate a{' '}
                                        <strong>merchant-initiated transaction (MIT)</strong> solely to settle the final
                                        weighed balance of your order when our butchers cut and weigh it on our
                                        legal-for-trade counter scale.
                                    </p>
                                    <p className={styles.clauseProse}>
                                        We never store your full card number or CVV on Hofherr Meat Co. servers. You will
                                        never be charged for recurring subscriptions or unrelated orders without your
                                        explicit checkout authorization.
                                    </p>
                                </div>

                                <div id="scale-weight" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>2. Scale-Weight Adjustments &amp; Maximum Charge Cap</h3>
                                    <p className={styles.clauseProse}>
                                        Because fresh steaks, roasts, poultry, and house sausages are hand-cut to order,
                                        the exact net weight (after tare subtraction for butcher paper, trays, or bags)
                                        may vary slightly from the online estimate.
                                    </p>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Exact Net Weight Billing:</strong> You pay only for the exact net
                                            poundage weighed on our counter scale, multiplied by the menu per-pound price,
                                            plus applicable Illinois and municipal sales tax.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Built-In Maximum Cap:</strong> Your final weighed charge is capped at
                                            no more than <strong>+5% above your estimated subtotal (maximum +$15.00)</strong>{' '}
                                            unless you request additional items at the counter.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Itemized Weight Receipt:</strong> Every settled order sends an email
                                            receipt showing net weight, unit price, tax breakdown, any Order Deposit
                                            applied, and final settled total.
                                        </li>
                                    </ul>
                                </div>

                                <div id="preauth-vs-deposit" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>3. Pre-Authorization Holds vs. Order Deposits</h3>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Online Card Orders $50+ (Flat Order Deposit):</strong> All online
                                            card, Apple Pay, and Google Pay orders of $50+ collect a clearly disclosed
                                            flat <strong>Order Deposit (applied 100% to your order)</strong> at checkout
                                            ($20 / $40 / $75 / $100) and securely save your card with Stripe to settle the
                                            exact remaining weighed balance at pickup.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Orders Under $50 ($0 Deposit):</strong> For pickups within 4 days, we
                                            place a temporary authorization hold (Stripe manual-capture) up to your capped
                                            maximum estimate, which reduces your available credit until pickup; only the
                                            exact weighed total is captured and banks may take 3–7 business days to
                                            release any unused hold. For pickups 5+ days out, we save your card via Stripe
                                            SetupIntent with <strong>$0.00 reserved today</strong>.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Pay at Store Option:</strong> You may also choose Pay at Store at
                                            checkout to settle in person with card, cash, or gift card when you pick up.
                                        </li>
                                    </ul>
                                </div>

                                <div id="cancellations-refunds" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>4. Cancellations, No-Shows &amp; Refunds</h3>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Self-Service Cancellation Before Cutting:</strong> You may cancel your
                                            order online from your{' '}
                                            <Link href="/dashboard" className={styles.contactLink}>
                                                Account Dashboard
                                            </Link>{' '}
                                            anytime up to 48 hours before pickup (or before our butchers begin cutting).
                                            Any uncaptured pre-authorization hold is released immediately.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>After Cutting Begins:</strong> Once your cuts are on the block or
                                            wrapped, please call us at <ContactLink kind="phone" />. Custom-cut perishable
                                            orders cannot be returned after pickup, but if anything is ever short of
                                            Hofherr standards, we will make it right with a replacement or refund.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Refund Timing:</strong> Approved full or partial refunds are issued
                                            immediately to your original payment method via Stripe and typically post
                                            within 3–5 business days depending on your bank.
                                        </li>
                                    </ul>
                                </div>

                                <div id="revoking-card" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>5. Updating or Removing Your Stored Card</h3>
                                    <p className={styles.clauseProse}>
                                        You may revoke Card-on-File authorization before your order is weighed by
                                        cancelling your order in your dashboard or calling <ContactLink kind="phone" />{' '}
                                        (or emailing <ContactLink kind="email" />). For our complete website terms and
                                        privacy practices, see our{' '}
                                        <Link href="/terms" className={styles.contactLink}>
                                            Terms of Service
                                        </Link>{' '}
                                        and{' '}
                                        <Link href="/privacy" className={styles.contactLink}>
                                            Privacy Policy
                                        </Link>
                                        .
                                    </p>
                                </div>
                            </div>
                        </article>
                    </div>
                </div>
            </section>
        </main>
    );
}
