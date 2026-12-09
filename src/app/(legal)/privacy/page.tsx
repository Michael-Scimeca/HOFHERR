import Link from 'next/link';
import ContactLink from '@/components/ContactLink';
import PageHero from '@/components/PageHero';
import styles from '../legal.module.css';

export const metadata = {
    title: 'Privacy Policy — Hofherr Meat Co.',
    description: 'Learn how Hofherr Meat Co. collects, uses, and protects your personal information when you use our website and services.',
    alternates: { canonical: 'https://hofherrmeatco.com/privacy' },
    openGraph: {
        siteName: 'Hofherr Meat Co.',
        type: 'website',
        locale: 'en_US',
        title: 'Privacy Policy | Hofherr Meat Co.',
        description: 'How Hofherr Meat Co. collects, uses, and protects your personal information.',
        url: 'https://hofherrmeatco.com/privacy',
        images: [{ url: '/OG/og-image.jpg', width: 1200, height: 630, alt: 'Privacy Policy | Hofherr Meat Co.' }],
    },
};

const TOC_ITEMS = [
    { id: 'information-we-collect', index: '1.', label: 'Information We Collect' },
    { id: 'how-we-use', index: '2.', label: 'How We Use Your Info' },
    { id: 'payment-processing', index: '3.', label: 'Payment Processing' },
    { id: 'data-sharing', index: '4.', label: 'Data Sharing' },
    { id: 'data-retention', index: '5.', label: 'Data Retention' },
    { id: 'your-rights', index: '6.', label: 'Your Rights' },
    { id: 'security', index: '7.', label: 'Security' },
    { id: 'text-messaging', index: '8.', label: 'Text Messaging' },
    { id: 'children', index: '9.', label: 'Children' },
    { id: 'questions-contact', index: '10.', label: 'Questions & Contact' },
];

export default function PrivacyPolicyPage() {
    return (
        <main className={styles.pageWrap}>
            <PageHero
                title={
                    <>
                        Privacy <em>Policy</em>
                    </>
                }
                lead='We take your privacy as seriously as we take our dry-aging process. Hofherr Meat Co. ("we," "us," or "the folks behind the counter") operates hofherrmeatco.com. This Privacy Policy explains how we handle your information — no funny business.'
            >
                <p className={styles.effective}>
                    Effective: <time dateTime="2026-12-08">December 8, 2026</time>
                </p>
            </PageHero>

            <section id="privacy-content" aria-labelledby="privacy-content-heading" className="section">
                <div className="container">
                    <div className={styles.legalGrid}>
                        <aside className={styles.sidebar} aria-label="Document navigation">
                            <nav className={styles.sidebarPanel} aria-label="Privacy policy sections">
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
                                        <Link
                                            href="/privacy"
                                            aria-current="page"
                                            className={`${styles.policyLink} ${styles.policyLinkActive}`}
                                        >
                                            <span>Privacy Policy</span>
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

                        <article className={styles.documentSurface} aria-labelledby="privacy-content-heading">
                            <div className={styles.docHeader}>
                                <h2 id="privacy-content-heading" className={styles.docHeading}>
                                    Customer Privacy &amp; Data Protection Policy
                                </h2>
                                <span className={styles.docMeta}>Northfield &amp; Winnetka, IL</span>
                            </div>

                            <div className={styles.clauseListWrap}>
                                <div id="information-we-collect" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>1. Information We Collect</h3>
                                    <p className={styles.clauseProse}>
                                        We only collect what we need to get your order right. No more, no less.
                                    </p>
                                    <p className={styles.clauseProse}>
                                        <strong>Information You Provide</strong>
                                    </p>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Order Information &amp; Consent Records:</strong> Name, email, phone
                                            number, preferred pickup location/time, custom butcher notes, and checkout
                                            consent records (timestamp, deposit tier, and maximum cap) — so we know
                                            who&apos;s picking up that beautiful ribeye and honor your exact terms.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Counter Sales:</strong> If you buy at the counter, we record what
                                            you bought, the weight and price, tax, how you paid and the staff member who
                                            rang it up. A phone number or name is optional. We keep them with the order so staff can
                                            look up your order history and text you about that order (for example, when it&rsquo;s ready). If you later
                                            create an account, we ask you to confirm your phone number with a one-time texted code before earlier
                                            counter orders are added to it. We keep your name and phone on counter orders for up to 24 months after
                                            the sale, then remove them; the sales record itself stays as long as tax law requires. We send marketing
                                            texts or emails only if you separately opt in, and you can reply STOP at any time. To see or delete your
                                            information, contact us. Card details go straight to Stripe and are
                                            never stored by us. We keep sales records for the length of time tax law
                                            requires.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Account, Standing Orders &amp; Reorder History:</strong> If you
                                            create a member account, we save your past orders, favorite cuts, saved
                                            standing orders, and preferred thickness notes to power 1-tap reordering.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>E-Gift Cards, Custom Cuts &amp; Wholesale Applications:</strong>{' '}
                                            When you send an eGift card, submit a custom-cut / dry-age request, or apply
                                            for a wholesale house account, we collect the recipient or business contact
                                            details solely to deliver your gift card, prepare your cuts, or issue
                                            requested Stripe Net-15/Net-30 invoices.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Restock Requests:</strong> Name and contact info, so we can let you
                                            know when your favorites are back in the case.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Newsletter &amp; Order-Based Announcements:</strong> Email address
                                            and past order categories, if you opt in to seasonal specials (e.g., holiday
                                            brisket or prime rib pre-orders). Every marketing email includes a 1-click
                                            unsubscribe link.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Catering Inquiries:</strong> Contact details and event info for BBQ
                                            catering — we promise to only use it to plan your party.
                                        </li>
                                    </ul>
                                    <p className={styles.clauseProse}>
                                        <strong>Information Collected Automatically</strong>
                                    </p>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Browser Storage:</strong> Your shopping cart, recent searches, and
                                            preferences are saved locally on your device. We never see this data —
                                            it&apos;s between you and your browser.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Usage Data:</strong> Standard server logs (IP address, browser type,
                                            pages visited). The boring technical stuff.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Analytics &amp; Maps:</strong> We use Google Analytics to see which
                                            pages are useful, and Google Maps to show our locations. These Google
                                            services may set cookies and receive your IP address. We do not run
                                            advertising trackers or sell data for targeted ads. You can block
                                            analytics cookies in your browser or with Google&apos;s opt-out add-on.
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Consent Records:</strong> When you agree to a saved-card charge or to
                                            text messages, we store the exact wording you
                                            agreed to, the time and your IP address as proof of your consent.
                                        </li>
                                    </ul>
                                </div>

                                <div id="how-we-use" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>2. How We Use Your Information</h3>
                                    <p className={styles.clauseProse}>
                                        Short version: to get you great meat, and nothing shady.
                                    </p>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>Process and fulfill your orders</li>
                                        <li className={styles.clauseItem}>
                                            Send transactional order emails and SMS text alerts (order confirmations,
                                            deposit/scale-weight receipts, and &ldquo;Weighed &amp; Ready for
                                            Pickup&rdquo; texts — reply <strong>STOP</strong> anytime to opt out of SMS)
                                        </li>
                                        <li className={styles.clauseItem}>
                                            Respond to restock requests and catering inquiries
                                        </li>
                                        <li className={styles.clauseItem}>
                                            Send newsletters and specials (only if you asked for them)
                                        </li>
                                        <li className={styles.clauseItem}>Improve our website and services</li>
                                        <li className={styles.clauseItem}>
                                            Comply with legal obligations (the un-fun but necessary part)
                                        </li>
                                    </ul>
                                </div>

                                <div id="payment-processing" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>3. Payment Processing &amp; Saved Cards</h3>
                                    <p className={styles.clauseProse}>
                                        We handle the meat. <strong>Stripe</strong> handles the money. When you place an
                                        online deposit or under-$50 pay-after-weighing order, Stripe securely tokenizes
                                        and vaults your payment method so the final scale-weighted balance can be
                                        settled once your cuts are weighed. We never see, store, or touch your raw
                                        credit card numbers on our servers or order database. Stripe is PCI-DSS Level 1
                                        compliant — that&apos;s the gold standard. Their privacy practices are governed
                                        by their{' '}
                                        <a
                                            href="https://stripe.com/privacy"
                                            target="_blank"
                                            rel="noreferrer"
                                            className={styles.contactLink}
                                        >
                                            Privacy Policy
                                        </a>
                                        .
                                    </p>
                                </div>

                                <div id="data-sharing" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>4. Data Sharing</h3>
                                    <p className={styles.clauseProse}>
                                        We don&apos;t sell your data. Period. We&apos;re butchers, not data brokers. We
                                        only share information with:
                                    </p>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            <strong>Stripe:</strong> For payment processing
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Email provider (Resend):</strong> To
                                            send order confirmations and receipts, and the newsletter if you signed up
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Text message providers (Bird and Twilio):</strong> To deliver
                                            ready-for-pickup texts and, only if you opted in, text alerts
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Website &amp; data hosting (Sanity, Netlify):</strong> Where your
                                            account, order history and this website are stored and served
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Google:</strong> Analytics, maps, and sign-in if you choose
                                            &ldquo;Continue with Google&rdquo;
                                        </li>
                                        <li className={styles.clauseItem}>
                                            <strong>Legal authorities:</strong> Only when required by law
                                        </li>
                                    </ul>
                                </div>

                                <div id="data-retention" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>5. Data Retention</h3>
                                    <p className={styles.clauseProse}>
                                        Order, tax and consent records are kept for up to seven years. Account
                                        details, saved favorites and saved carts are kept until you delete your
                                        account. Your saved card lives only at Stripe; ask us and we will remove it,
                                        or it is removed when you delete your account. Marketing lists keep your
                                        address until you unsubscribe, after which we keep only a do-not-contact
                                        record.
                                    </p>
                                    <p className={styles.clauseProse}>
                                        We keep order records for accounting and tax purposes as required by Illinois
                                        law. Unlike our steaks, your data doesn&apos;t need to age. You can request
                                        deletion at any time by{' '}
                                        <a
                                            href="mailto:info@hofherrmeatco.com?subject=Data%20Deletion%20Request&body=Hi%20Hofherr%20Meat%20Co.%2C%0A%0AI%20would%20like%20to%20request%20deletion%20of%20my%20personal%20data.%0A%0AFull%20Name%3A%20%0AEmail%20on%20file%3A%20%0APhone%20on%20file%3A%20%0A%0AThank%20you."
                                            className={styles.contactLink}
                                        >
                                            requesting deletion here
                                        </a>
                                        .
                                    </p>
                                </div>

                                <div id="your-rights" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>6. Your Rights</h3>
                                    <p className={styles.clauseProse}>
                                        You&apos;re the boss of your data. Depending on your location, you can:
                                    </p>
                                    <ul className={styles.clauseItems}>
                                        <li className={styles.clauseItem}>
                                            Access the personal data we hold about you
                                        </li>
                                        <li className={styles.clauseItem}>Correct inaccurate data</li>
                                        <li className={styles.clauseItem}>Delete your personal data</li>
                                        <li className={styles.clauseItem}>Opt out of marketing communications</li>
                                        <li className={styles.clauseItem}>Object to data processing</li>
                                    </ul>
                                    <p className={styles.clauseProse}>
                                        <strong>California Residents (CCPA):</strong> You have the right to know what
                                        personal information we collect, request deletion, and opt out of
                                        &quot;sales&quot; of personal information. We do not sell personal information.
                                    </p>
                                    <p className={styles.clauseProse}>
                                        <strong>Illinois Residents:</strong> We comply with the Illinois Personal
                                        Information Protection Act (PIPA), including notifying affected residents
                                        without unreasonable delay—and notifying the Illinois Attorney General if more
                                        than 500 Illinois residents are affected—if a security breach exposes personal
                                        information. We do not collect biometric data.
                                    </p>
                                    <p className={styles.clauseProse}>
                                        To download a copy of your order history or remove your personal contact details
                                        right now, use our self-service{' '}
                                        <Link href="/privacy/data-request" className={styles.contactLink}>
                                            Data Export &amp; Delete Portal
                                        </Link>{' '}
                                        (verified by 6-digit text code). You can also email{' '}
                                        <a href="mailto:info@hofherrmeatco.com?subject=Privacy%20Request" className={styles.contactLink}>
                                            info@hofherrmeatco.com
                                        </a>{' '}
                                        or call (847) 441-MEAT. We answer within 30 days and never charge for it.
                                    </p>
                                </div>

                                <div id="security" className={styles.clause}>
                                    <h3 className={styles.clauseHeading}>7. Security</h3>
                                    <p className={styles.clauseProse}>
                                        We guard your data like we guard our dry-aging room. SSL/TLS encryption on every
                                        page, Stripe&apos;s 256-bit encryption for payments, and commercially reasonable
                                        security measures across the board.
                                    </p>
                                </div>


                                <div id="text-messaging" className={styles.clause}>

                                    <h3 className={styles.clauseHeading}>8. Text Messaging</h3>

                                    <p className={styles.clauseProse}>

                                        If you give us a mobile number with an order, we text you about that order only. Marketing

                                        texts (&ldquo;Hofherr Meat Co. Text Alerts&rdquo;) are sent only if you separately opt in.

                                        Reply <strong>STOP</strong> to any text to opt out and <strong>HELP</strong> for help; msg

                                        &amp; data rates may apply.

                                    </p>

                                    <p className={styles.clauseProse}>

                                        <strong>

                                            We do not sell, rent or share your mobile number or your text-message opt-in consent with

                                            any third party or affiliate for their marketing purposes.

                                        </strong>{' '}

                                        Your number is shared only with the messaging providers that deliver our texts on our behalf.

                                    </p>

                                </div>


                                <div id="children" className={styles.clause}>

                                    <h3 className={styles.clauseHeading}>9. Children</h3>

                                    <p className={styles.clauseProse}>

                                        This website is for adults placing orders. It is not directed to children under 13 and we do

                                        not knowingly collect personal information from them. If you believe a child has given us

                                        information, contact us and we will delete it.

                                    </p>

                                </div>
                            </div>

                            <div id="questions-contact" className={styles.contactBlock}>
                                <h3 className={styles.contactTitle}>Questions? We&apos;re an open book.</h3>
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
