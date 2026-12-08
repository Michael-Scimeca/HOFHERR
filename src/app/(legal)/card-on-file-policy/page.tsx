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
    { id: 'preauth-vs-deposit', index: '3.', label: 'Pre-Auth Holds vs. Holiday Deposits' },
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
                            <p className={styles.tocHeading}>On this page</p>
                            <ol className={styles.tocList}>
                                {TOC_ITEMS.map((item) => (
                                    <li key={item.id}>
                                        <a href={`#${item.id}`} className={styles.tocLink}>
                                            <span>{item.index}</span> {item.label}
                                        </a>
                                    </li>
                                ))}
                            </ol>
                        </aside>

                        <div className={styles.contentCol}>
                            <h2 id="cof-content-heading" className="sr-only">
                                Card-on-File, Scale-Weight Adjustment &amp; Refund Policy Details
                            </h2>

                            <section id="cof-consent" className={styles.sectionBlock}>
                                <h2>1. Card-on-File Authorization (Stored Credential)</h2>
                                <p>
                                    When you check out online with a credit/debit card, Apple Pay, or Google Pay at Hofherr Meat Co., you authorize us (through our PCI-DSS Level 1 payment processor, Stripe) to store your payment credential and initiate a <strong>merchant-initiated transaction (MIT)</strong> solely to settle the final weighed balance of your order when our butchers cut and weigh it on our certified legal-for-trade counter scale.
                                </p>
                                <p>
                                    We never store your full card number or CVV on Hofherr Meat Co. servers. You will never be charged for recurring subscriptions or unrelated orders without your explicit checkout authorization.
                                </p>
                            </section>

                            <section id="scale-weight" className={styles.sectionBlock}>
                                <h2>2. Scale-Weight Adjustments &amp; Maximum Charge Cap</h2>
                                <p>
                                    Because fresh steaks, roasts, poultry, and house sausages are hand-cut to order, the exact net weight (after tare subtraction for butcher paper, trays, or bags) may vary slightly from the online estimate.
                                </p>
                                <ul>
                                    <li>
                                        <strong>Exact Net Weight Billing:</strong> You pay only for the exact net poundage weighed on our counter scale, multiplied by the menu per-pound price, plus applicable Illinois and municipal sales tax.
                                    </li>
                                    <li>
                                        <strong>Built-In Maximum Cap:</strong> Your final weighed charge is capped at no more than <strong>+5% above your estimated subtotal (maximum +$15.00)</strong> unless you request additional items at the counter.
                                    </li>
                                    <li>
                                        <strong>Itemized Weight Receipt:</strong> Every settled order sends an email receipt showing gross weight, tare deducted, net weight, unit price, tax breakdown, and final settled total.
                                    </li>
                                </ul>
                            </section>

                            <section id="preauth-vs-deposit" className={styles.sectionBlock}>
                                <h2>3. Pre-Authorization Holds vs. Holiday Pre-Order Deposits</h2>
                                <ul>
                                    <li>
                                        <strong>Standard Pickups (Within 4 Days):</strong> We place a temporary authorization hold (Stripe manual-capture) up to your capped maximum estimate, which reduces your available credit until pickup. Only the exact final weighed total is captured; your bank may take 3–7 business days to release any unused hold.
                                    </li>
                                    <li>
                                        <strong>Advance &amp; Holiday Pre-Orders (5+ Days Ahead):</strong> Because Visa merchant-initiated holds expire after ~5 days, advance and holiday orders of $50+ collect a clearly disclosed <strong>Order Deposit (applied to your order)</strong> upfront and store your card for the remaining weighed balance. Advance orders under $50 (5+ days out) save your card via Stripe SetupIntent with <strong>$0.00 reserved today</strong> (no funds are held until weighed at pickup).
                                    </li>
                                    <li>
                                        <strong>Pay at Store Option:</strong> You may also choose Pay at Store at checkout to settle in person with card, cash, or gift card when you pick up.
                                    </li>
                                </ul>
                            </section>

                            <section id="cancellations-refunds" className={styles.sectionBlock}>
                                <h2>4. Cancellations, No-Shows &amp; Refunds</h2>
                                <ul>
                                    <li>
                                        <strong>Self-Service Cancellation Before Cutting:</strong> You may cancel your order online from your{' '}
                                        <Link href="/dashboard">Account Dashboard</Link> anytime before our butchers begin cutting. Any uncaptured pre-authorization hold is released immediately.
                                    </li>
                                    <li>
                                        <strong>After Cutting Begins:</strong> Once your cuts are on the block or wrapped, please call us at{' '}
                                        <ContactLink kind="phone" />. Custom-cut perishable orders cannot be returned after pickup, but if anything is ever short of Hofherr standards, we will make it right with a replacement or refund.
                                    </li>
                                    <li>
                                        <strong>Refund Timing:</strong> Approved full or partial refunds are issued immediately to your original payment method via Stripe and typically post within 3–5 business days depending on your bank.
                                    </li>
                                </ul>
                            </section>

                            <section id="revoking-card" className={styles.sectionBlock}>
                                <h2>5. Updating or Removing Your Stored Card</h2>
                                <p>
                                    You may revoke Card-on-File authorization before your order is weighed by cancelling your order in your dashboard or calling{' '}
                                    <ContactLink kind="phone" /> (or emailing{' '}
                                    <ContactLink kind="email" />). For our complete website terms and privacy practices, see our{' '}
                                    <Link href="/terms">Terms of Service</Link> and <Link href="/privacy">Privacy Policy</Link>.
                                </p>
                            </section>
                        </div>
                    </div>
                </div>
            </section>
        </main>
    );
}
