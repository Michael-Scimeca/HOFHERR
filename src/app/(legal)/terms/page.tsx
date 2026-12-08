import Link from 'next/link';
import ContactLink from '@/components/ContactLink';
import PageHero from '@/components/PageHero';
import { formatTaxRate, getTaxRate } from '@/lib/tax';
import styles from '../legal.module.css';

export const metadata = {
    title: 'Terms of Service — Hofherr Meat Co.',
    description: 'Terms and conditions governing your use of the Hofherr Meat Co. website and online ordering services.',
    alternates: { canonical: 'https://hofherrmeatco.com/terms' },
    openGraph: {
        siteName: 'Hofherr Meat Co.',
        type: 'website',
        locale: 'en_US',
        title: 'Terms of Service | Hofherr Meat Co.',
        description: 'Terms and conditions for the Hofherr Meat Co. website and online ordering.',
        url: 'https://hofherrmeatco.com/terms',
        images: [{ url: '/OG/og-image.jpg', width: 1200, height: 630, alt: 'Terms of Service | Hofherr Meat Co.' }],
    },
};

const TOC_ITEMS = [
    { id: 'ordering-pricing', index: '1.', label: 'Ordering & Scale-Weight Pricing' },
    { id: 'orders-pickup', index: '2.', label: 'Orders, Cutoff & Pickup' },
    { id: 'payment', index: '3.', label: 'Deposits, Saved Cards & Payment' },
    { id: 'refunds-cancellations', index: '4.', label: 'Refunds, Cancellations & Catering' },
    { id: 'food-safety', index: '5.', label: 'Food Safety & Handling' },
    { id: 'gift-cards', index: '6.', label: 'Gift Cards' },
    { id: 'messages', index: '7.', label: 'Texts & Emails' },
    { id: 'accessibility', index: '8.', label: 'Accessibility' },
    { id: 'legal-fine-print', index: '9.', label: 'The Legal Fine Print' },
    { id: 'questions-contact', index: '10.', label: 'Questions & Contact' },
];

export default function TermsPage() {
    // Always print the rates the checkout is actually charging (see src/lib/tax.ts).
    const groceryRate = formatTaxRate(getTaxRate('butcher', 'grocery'));
    const preparedRate = formatTaxRate(getTaxRate('butcher', 'general'));
    const depotGroceryRate = formatTaxRate(getTaxRate('depot', 'grocery'));
    const depotPreparedRate = formatTaxRate(getTaxRate('depot', 'general'));
    const sameRates = groceryRate === depotGroceryRate && preparedRate === depotPreparedRate;
    return (
        <main className={styles.pageWrap}>
            <PageHero
                title={
                    <>
                        Terms of <em>Service</em>
                    </>
                }
                lead="Welcome to Hofherr Meat Co. — where the steaks are high and the terms are fair. By using our website or placing an order, you agree to these Terms. They're straightforward, we promise."
            >
                <p className={styles.effective}>
                    Effective: <time dateTime="2026-12-08">December 8, 2026</time>
                </p>
            </PageHero>

            <section id="terms-content" aria-labelledby="terms-content-heading" className="section">
                <div className="container">
                    <div className={styles.legalGrid}>
                        <aside className={styles.sidebar} aria-label="Document navigation">
                            <nav className={styles.sidebarPanel} aria-label="Terms sections">
                                <h2 className={styles.sidebarHeading}>On This Page</h2>
                                <ol className={styles.tocList}>
                                    {TOC_ITEMS.map(item => (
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
                                        <Link
                                            href="/terms"
                                            aria-current="page"
                                            className={`${styles.policyLink} ${styles.policyLinkActive}`}
                                        >
                                            <span>Terms of Service</span>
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
                                        <Link href="/card-on-file-policy" className={styles.policyLink}>
                                            <span>Card-on-File &amp; Weight Policy</span>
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
                                </ul>
                            </nav>
                        </aside>

                        <article className={styles.documentSurface} aria-labelledby="terms-content-heading">
                            <div className={styles.docHeader}>
                                <h2 id="terms-content-heading" className={styles.docHeading}>
                                    Store &amp; Online Ordering Agreement
                                </h2>
                                <span className={styles.docMeta}>Northfield &amp; Winnetka, IL &middot; In-Store Pickup</span>
                            </div>

                            <div className={styles.clauseListWrap}>
                                <div id="ordering-pricing" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>1. Ordering &amp; Scale-Weight Pricing</h3>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>By-the-Pound Price Estimates:</strong> Many cuts are priced per
                                            pound. Online prices are estimates based on standard cut weights. Your final
                                            charge is determined by <strong>actual certified scale weight</strong> after
                                            our butchers cut and trim your order — just like at the counter.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>&ldquo;Most You Could Pay&rdquo; Cap:</strong> Before you check out,
                                            we display a hard maximum total calculated as your estimate plus a{' '}
                                            <strong>5% weight allowance</strong> on cut-to-order items, capped at{' '}
                                            <strong>no more than $15 over your estimate</strong> per order (plus
                                            applicable sales tax). You will never be charged above that stated cap.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Walk-In Counter Sales:</strong> At the counter, your price is the
                                            weight and price per pound printed on the scale label, plus sales tax at the
                                            rate for each item and store. If our system is down we may write your sale on a
                                            numbered paper ticket and enter it afterward at the time you paid. Entering a
                                            paper ticket never charges your card a second time.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Custom Cuts &amp; Trim Requests:</strong> Special requests
                                            (thickness, trim, vacuum sealing) are honored at no extra charge whenever
                                            possible.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Price Changes &amp; Availability:</strong> Market prices fluctuate,
                                            but we honor the per-pound or unit price shown when your order is placed.
                                            All cuts are subject to daily case availability; if an item is unavailable,
                                            we&apos;ll contact you before cutting.
                                        </li>
                                    </ul>
                                </div>

                                <div id="orders-pickup" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>2. Orders, Cutoff &amp; Pickup</h3>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Two Pickup Locations:</strong> Online orders are for{' '}
                                            <strong>in-store or curbside pickup</strong> at either{' '}
                                            <strong>The Butcher Shop</strong> (300 Happ Rd, Northfield) or{' '}
                                            <strong>The Depot</strong> (754 Elm St, Winnetka Metra Station), depending
                                            on which storefront you select when ordering.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>24/7 Ordering &amp; Same-Day Cutoff:</strong> You can place orders
                                            online anytime. Same-day pickup orders must be submitted before the daily
                                            cutoff (<strong>2 hours before closing</strong> at The Butcher Shop;{' '}
                                            <strong>1:30 PM</strong> at The Depot). Orders placed after cutoff or on
                                            closed days automatically schedule for the next business day.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Order Updates:</strong> You&apos;ll receive an email and/or SMS
                                            confirmation with your ticket number and pickup window, plus a notification
                                            as soon as your order is weighed, wrapped, and ready.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Pickup Verification:</strong> A valid photo ID or order confirmation
                                            may be requested at pickup.
                                        </li>
                                    </ul>
                                </div>

                                <div id="payment" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>3. Deposits, Saved Cards &amp; Payment</h3>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Flat Order Deposit (All Online Card Orders $50+):</strong> For online
                                            card, Apple Pay, or Google Pay orders of $50 or more, a flat{' '}
                                            <strong>Order Deposit (applied 100% to your order)</strong> is collected at
                                            checkout: <strong>$50–$100: $20</strong>; <strong>$100–$200: $40</strong>;{' '}
                                            <strong>$200–$400: $75</strong>; <strong>Over $400: $100</strong>. Your card
                                            is saved with Stripe to settle the exact remaining weighed balance at pickup.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Orders Under $50 ($0 Deposit):</strong> For pickups within 4 days, we
                                            place a temporary Stripe manual-capture authorization hold up to your
                                            &ldquo;Most You Could Pay&rdquo; cap (reduces available credit until pickup;
                                            only the exact weighed total is captured and banks may take 3–7 business days
                                            to release any unused hold). For pickups 5+ days out, your card is saved via
                                            Stripe SetupIntent with <strong>$0.00 reserved today</strong>.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>MIT Saved-Card Authorization, Standing Orders &amp; Wholesale:</strong>{' '}
                                            When you check the checkout consent box, you authorize our PCI-DSS Level 1
                                            processor (<strong>Stripe</strong>) to store your payment method and
                                            initiate a merchant-initiated transaction (MIT) for the exact weighed
                                            balance at pickup (never exceeding your stated cap). See our standalone{' '}
                                            <Link href="/card-on-file-policy">Card-on-File &amp; Weight Policy</Link>.
                                            Standing orders in your dashboard can be paused or removed anytime and are
                                            never auto-billed without an active checkout. Approved wholesale / house
                                            accounts are billed via Stripe Net-15 or Net-30 invoices.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Pay at Store Option:</strong> Where available, you may choose{' '}
                                            <strong>Pay at Store</strong> ($0 charged online, no online card fee) and
                                            settle the exact scale-weighted total at the counter when you pick up.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Accepted Methods:</strong> We accept major credit/debit cards,
                                            Apple Pay, Google Pay, and Hofherr Gift Cards. We do not add a surcharge
                                            for paying by card.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Sales Tax:</strong> Illinois and local sales tax is added to every
                                            order and shown as its own line before you pay. The rate depends on the
                                            item and the store you pick up from. Today that is{' '}
                                            <strong>{groceryRate}</strong> on groceries (raw meat, poultry, seafood,
                                            sausages, deli items sold by weight, cold or frozen prepared foods,
                                            take-home bakery, produce, dairy and pantry items) and{' '}
                                            <strong>{preparedRate}</strong> on hot or made-to-order food, coffee and
                                            other prepared drinks, soft drinks, candy, catering and merchandise
                                            {sameRates
                                                ? ' at both the Northfield Butcher Shop and The Depot in Winnetka'
                                                : ` at the Northfield Butcher Shop (${depotGroceryRate} and ${depotPreparedRate} at The Depot in Winnetka)`}
                                            . The tax shown at checkout is an estimate; the tax you pay is calculated
                                            on your <strong>final weighed total</strong> at pickup, at the rates in
                                            effect that day. Your Order Deposit is a prepayment applied to your order,
                                            not a separate taxed sale or store gift certificate. Voluntary tips and gift
                                            card purchases are not taxed; items you buy with a gift card are taxed like
                                            any other purchase.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Receipts:</strong> You&apos;ll get an email receipt for any deposit
                                            charged at checkout and a second itemized receipt when the final balance
                                            is charged, plus a printed Counter Scale Receipt at pickup showing net
                                            weight, price per pound, tax, credit applied and balance. Card charges
                                            appear as <strong>Hofherr Meat Co.</strong> If a charge looks wrong, call{' '}
                                            <strong>(847) 441-MEAT</strong> first — we&apos;ll fix it on the spot.
                                        </li>
                                    </ul>
                                </div>

                                <div id="refunds-cancellations" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>4. Refunds, Cancellations &amp; Catering</h3>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Butcher &amp; Depot Order Refunds:</strong> Your deposit is{' '}
                                            <strong>100% refundable until our butchers start cutting</strong> your
                                            order. For orders under $50, nothing is charged until weighed and you may
                                            cancel before cutting starts at no cost. Call{' '}
                                            <strong>(847) 441-MEAT</strong> to modify or cancel an order.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Custom Cuts &amp; No-Shows:</strong> Cutting begins when your order
                                            status changes to <strong>&ldquo;On the Block&rdquo;</strong> (being cut) in
                                            your order tracker. From that point your deposit is{' '}
                                            <strong>non-refundable</strong>, because hand-cut perishable items cannot
                                            be returned to the case. Orders not picked up by closing on your scheduled
                                            pickup day (unless you call ahead to arrange a next-day hold) may be
                                            restocked and the deposit retained to cover prep and perishable loss.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Catering &amp; Pig Roast Deposits:</strong> Submitting a catering
                                            quote request charges <strong>$0 today</strong>. Once Sean confirms
                                            availability, a deposit locks your date (<strong>$50</strong> under $300;{' '}
                                            <strong>$150</strong> for $300–$750; <strong>$300</strong> for $750–$1,500;{' '}
                                            <strong>25% / $400 min</strong> over $1,500). Final guest counts are due{' '}
                                            <strong>4 days prior</strong> (<strong>14 days</strong> for whole-hog Pig
                                            Roasts). Catering deposits are fully refundable until{' '}
                                            <strong>7 days before your event</strong> (<strong>14 days</strong> for Pig
                                            Roasts) and <strong>non-refundable after that</strong>. Catering quotes do
                                            not include sales tax: prepared and catered food is taxed at{' '}
                                            <strong>{preparedRate}</strong>, added to your final invoice. Any delivery
                                            or service charge is listed separately on your quote.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>If Something Isn&apos;t Right:</strong> If a product we sold you is
                                            not what you ordered or not up to standard, tell us within 48 hours and
                                            we will replace it or refund it.
                                        </li>
                                    </ul>
                                </div>

                                <div id="food-safety" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>5. Food Safety &amp; Handling</h3>
                                    <p className={styles.clauseProse}>
                                        We take pride in our product — here&apos;s how to keep it at its best:
                                    </p>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            Refrigerate or freeze everything promptly after pickup. Treat it like the
                                            good stuff it is.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            Fresh meats should be consumed or frozen within <strong>3–5 days</strong>.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            Once it leaves our shop, proper handling is on you. We trust you.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Raw meat and poultry</strong> must be cooked before eating. Keep
                                            raw meat separate from other foods, wash hands and surfaces after handling
                                            it, and cook to a safe internal temperature (145°F for whole cuts of beef,
                                            pork, lamb and veal with a 3-minute rest; 160°F for ground meats; 165°F for
                                            poultry).
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Allergens:</strong> Our kitchens and counters handle milk, eggs,
                                            wheat, soy, sesame, fish, shellfish, tree nuts and peanuts, and
                                            cross-contact is possible on any item — including sausages, marinades,
                                            prepared foods and bakery. Ingredient and allergen information is
                                            available for every house-made item. <strong>Please call us</strong>{' '}
                                            before ordering if you have a food allergy — we&apos;d rather be safe.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Consumer advisory:</strong> Consuming raw or undercooked meats,
                                            poultry, seafood, shellfish or eggs may increase your risk of foodborne
                                            illness, especially if you have certain medical conditions.
                                        </li>
                                    </ul>
                                </div>

                                <div id="gift-cards" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>6. Gift Cards</h3>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            Hofherr physical gift cards and online eGift cards (delivered instantly by
                                            email with a unique <code>HMC-XXXX-XXXX</code> code) <strong>never expire</strong>{' '}
                                            and have <strong>no fees</strong> of any kind. E-Gift Cards are redeemable
                                            both at online checkout and in person at Northfield or The Depot.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            Gift cards are redeemable for merchandise and food only. They are{' '}
                                            <strong>not redeemable for cash</strong> except where required by law, and
                                            cannot be reloaded, resold or used to buy other gift cards.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            No sales tax is charged when you buy a gift card; tax applies to the items
                                            purchased with it. Mailed cards are sent by USPS and usually arrive in 3–5
                                            business days. Treat a gift card like cash — we can replace a lost card only
                                            with proof of purchase and only for the remaining balance.
                                        </li>
                                    </ul>
                                </div>

                                <div id="messages" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>7. Texts &amp; Emails</h3>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Order Texts:</strong> When you give us a mobile number with an
                                            order, we text that number about that order only (confirmation, ready for
                                            pickup, receipt). Msg &amp; data rates may apply. Reply{' '}
                                            <strong>STOP</strong> to opt out or <strong>HELP</strong> for help.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Hofherr Meat Co. Text Alerts (marketing):</strong> Only if you
                                            separately opt in by checking the box on a signup form. Recurring
                                            automated marketing texts, up to 4 messages per month. Consent is{' '}
                                            <strong>not a condition of any purchase</strong>. Msg &amp; data rates may
                                            apply. Reply <strong>STOP</strong> to cancel at any time or{' '}
                                            <strong>HELP</strong> for help, or call (847) 441-MEAT. Carriers are not
                                            liable for delayed or undelivered messages.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Emails:</strong> Every marketing email, including cart reminders,
                                            has an unsubscribe link that works immediately. Order emails
                                            (confirmations and receipts) are sent regardless, because you need them.
                                        </li>
                                    </ul>
                                </div>

                                <div id="accessibility" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>8. Accessibility</h3>
                                    <p className={styles.clauseProse}>
                                        We want everyone to be able to order from us. We work toward the Web Content
                                        Accessibility Guidelines (WCAG) 2.1 Level AA. If any part of this site is hard
                                        to use with a keyboard, screen reader or other assistive technology, call{' '}
                                        <strong>(847) 441-MEAT</strong> or email{' '}
                                        <a href="mailto:info@hofherrmeatco.com?subject=Accessibility" className={styles.contactLink}>
                                            info@hofherrmeatco.com
                                        </a>{' '}
                                        — we will take your order by phone at the same prices and fix the problem.
                                    </p>
                                </div>

                                <div id="legal-fine-print" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>9. The Legal Fine Print</h3>
                                    <p className={styles.clauseProse}>
                                        Our website is provided &quot;as is.&quot; To the maximum extent permitted by
                                        Illinois law, we&apos;re not liable for indirect or consequential damages. Any
                                        disputes are governed by Illinois law and settled in Cook County courts.
                                    </p>
                                </div>
                            </div>

                            <div id="questions-contact" className={styles.contactBlock}>
                                <h3 className={styles.contactTitle}>Got questions? Just ask.</h3>
                                <p className={styles.contactLead}>Hofherr Meat Co.</p>
                                <div className={styles.contactDetails}>
                                    <div className={styles.contactRow}>
                                        <span className={styles.contactIcon} aria-hidden="true">
                                            <svg
                                                width="16"
                                                height="16"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="1.8"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            >
                                                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                                                <circle cx="12" cy="10" r="3" />
                                            </svg>
                                        </span>
                                        <a
                                            href="https://www.google.com/maps/dir/?api=1&destination=300+Happ+Rd,+Northfield,+IL+60093"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={styles.contactLink}
                                        >
                                            300 Happ Rd, Northfield, IL 60093
                                        </a>
                                    </div>

                                    <div className={styles.contactRow}>
                                        <span className={styles.contactIcon} aria-hidden="true">
                                            <svg
                                                width="16"
                                                height="16"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="1.8"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            >
                                                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                                            </svg>
                                        </span>
                                        <ContactLink kind="phone" className={styles.contactLink}>
                                            (847) 441-6328
                                        </ContactLink>
                                    </div>

                                    <div className={styles.contactRow}>
                                        <span className={styles.contactIcon} aria-hidden="true">
                                            <svg
                                                width="16"
                                                height="16"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                strokeWidth="1.8"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                            >
                                                <rect x="2" y="4" width="20" height="16" rx="2" />
                                                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                                            </svg>
                                        </span>
                                        <ContactLink kind="email" className={styles.contactLink} />
                                    </div>
                                </div>
                            </div>
                        </article>
                    </div>
                </div>
            </section>
        </main>
    );
}
