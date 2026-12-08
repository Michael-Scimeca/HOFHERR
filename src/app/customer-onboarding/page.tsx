import type { Metadata } from 'next';
import Link from 'next/link';
import styles from './page.module.css';

export const metadata: Metadata = {
    title: 'Customer Onboarding & Legal Migration Playbook | Hofherr Meat Co.',
    description:
        'How to legally onboard existing Hofherr Meat Co. customers whose name, phone, and email we already have — without violating TCPA, CAN-SPAM, or PCI rules.',
    robots: { index: false, follow: false },
};

export default function CustomerOnboardingPage() {
    return (
        <main className={styles.page}>
            <div className={`container ${styles.sectionsStack}`}>
                <header className={styles.header}>
                    <h1 className={styles.title}>
                        Existing Customer <span className={styles.titleAccent}>Onboarding</span> &amp; Legal Guide
                    </h1>
                    <p className={styles.lead}>
                        If Hofherr already has customer names, phone numbers, and emails from Toast POS, Square,
                        Mailchimp, or past holiday orders, can we sign them up automatically? Here is exactly what is
                        legal in the U.S. &amp; Illinois — and the smoothest 1-tap way to bring everyone onto the new
                        site.
                    </p>
                    <p className={styles.disclaimer}>
                        <strong>Practical Compliance Overview:</strong> This playbook summarizes standard U.S. federal
                        (CAN-SPAM, TCPA, PCI-DSS) and Illinois (PIPA) rules for restaurant/retail migrations. Have
                        Hofherr&rsquo;s attorney review final opt-in copy before sending bulk campaigns.
                    </p>
                </header>

                {/* ── 1. Legal Breakdown ── */}
                <section id="legal-rules" aria-labelledby="legal-rules-heading" className="section">
                    <div className={styles.sectionBody}>
                        <h2 id="legal-rules-heading" className={styles.sectionHeading}>
                            1. What You Can &amp; Cannot Do Legally
                        </h2>
                        <p className={styles.sectionIntro}>
                            You <strong>can</strong> pre-load existing customer info so they never have to re-type it,
                            as long as they take one explicit action to activate their account and opt in to texts.
                        </p>

                        <div className={styles.verdictGrid}>
                            <article className={`${styles.verdictCard} ${styles.verdictAllowed}`}>
                                <div className={styles.verdictHeader}>
                                    <h3 className={styles.verdictTitle}>Pre-Filled &ldquo;Claim&rdquo; Profiles</h3>
                                    <span className={`${styles.statusTag} ${styles.statusOk}`}>Allowed</span>
                                </div>
                                <div className={styles.verdictLaw}>Account Migration · Best Practice</div>
                                <p className={styles.verdictText}>
                                    You can legally import existing customer records (name, email, phone, past order
                                    history) into Sanity as <strong>invited / unclaimed</strong> profiles so their info
                                    is already waiting when they visit.
                                </p>
                                <ul className={styles.bulletList}>
                                    <li>
                                        <strong>Require 1-tap activation:</strong> Customer clicks a signed magic link
                                        to set a password (or sign in with Google) and accept Terms &amp; Privacy.
                                    </li>
                                    <li>
                                        <strong>Never expose PII in URLs:</strong> Use random expiring tokens (e.g.
                                        <code>?token=abc123</code>), never email/phone in plain query strings.
                                    </li>
                                </ul>
                            </article>

                            <article className={`${styles.verdictCard} ${styles.verdictCaution}`}>
                                <div className={styles.verdictHeader}>
                                    <h3 className={styles.verdictTitle}>Migration &amp; Promo Emails</h3>
                                    <span className={`${styles.statusTag} ${styles.statusWarn}`}>Allowed w/ Rules</span>
                                </div>
                                <div className={styles.verdictLaw}>Federal CAN-SPAM Act</div>
                                <p className={styles.verdictText}>
                                    In the U.S., CAN-SPAM allows sending a launch/migration email — and even marketing
                                    emails — to existing customers you have a prior business relationship with, as long
                                    as you follow four strict rules:
                                </p>
                                <ul className={styles.bulletList}>
                                    <li>
                                        <strong>1-click Unsubscribe:</strong> Clearly visible in every email and
                                        honored within 10 business days.
                                    </li>
                                    <li>
                                        <strong>Physical Address:</strong> Include 300 Happ Rd, Northfield, IL 60093 in
                                        the footer.
                                    </li>
                                    <li>
                                        <strong>Respect past opt-outs:</strong> Never re-import anyone who previously
                                        unsubscribed in Mailchimp/Toast.
                                    </li>
                                </ul>
                            </article>

                            <article className={`${styles.verdictCard} ${styles.verdictBlocked}`}>
                                <div className={styles.verdictHeader}>
                                    <h3 className={styles.verdictTitle}>Auto-Opt-In for Marketing SMS</h3>
                                    <span className={`${styles.statusTag} ${styles.statusNo}`}>Do Not Do</span>
                                </div>
                                <div className={styles.verdictLaw}>Federal TCPA ($500–$1,500 / text penalty)</div>
                                <p className={styles.verdictText}>
                                    SMS is the strictest channel in the U.S. Having someone&rsquo;s phone number from a
                                    past order does <strong>not</strong> give legal permission to send promotional text
                                    blasts.
                                </p>
                                <ul className={styles.bulletList}>
                                    <li>
                                        <strong>Marketing SMS requires fresh written consent:</strong> An unchecked
                                        checkbox with TCPA disclosure (e.g. &ldquo;Reply STOP to opt out&rdquo;) or the
                                        customer texting a keyword first.
                                    </li>
                                    <li>
                                        <strong>Transactional pickup texts ARE allowed:</strong> When a customer enters
                                        their phone at checkout for a live order, texting &ldquo;Your order is
                                        ready!&rdquo; is permitted.
                                    </li>
                                </ul>
                            </article>

                            <article className={`${styles.verdictCard} ${styles.verdictBlocked}`}>
                                <div className={styles.verdictHeader}>
                                    <h3 className={styles.verdictTitle}>Moving Raw Credit Cards</h3>
                                    <span className={`${styles.statusTag} ${styles.statusNo}`}>Do Not Do</span>
                                </div>
                                <div className={styles.verdictLaw}>PCI-DSS &amp; Card Network Rules</div>
                                <p className={styles.verdictText}>
                                    You cannot export raw card numbers from Toast/Square or charge a stored card on a
                                    new website without the customer&rsquo;s explicit consent on the new processor.
                                </p>
                                <ul className={styles.bulletList}>
                                    <li>
                                        <strong>Cleanest path:</strong> Let returning customers tap Apple Pay / Google
                                        Pay or enter their card once on their first order, with the weight-cap consent
                                        checkbox checked.
                                    </li>
                                    <li>
                                        <strong>Zero-friction fallback:</strong> Pay at Store ($0 online fee) lets
                                        them order immediately with zero card setup.
                                    </li>
                                </ul>
                            </article>
                        </div>
                    </div>
                </section>

                {/* ── 2. Best 3 Onboarding Flows ── */}
                <section id="onboarding-flows" aria-labelledby="onboarding-flows-heading" className="section">
                    <div className={styles.sectionBody}>
                        <h2 id="onboarding-flows-heading" className={styles.sectionHeading}>
                            2. Three Frictionless Ways to Onboard Existing Customers
                        </h2>
                        <p className={styles.sectionIntro}>
                            Combine all three so VIPs from your existing list are onboarded automatically without ever
                            feeling spammed or filling out a long form.
                        </p>

                        <div className={styles.flowGrid}>
                            <article className={`${styles.flowCard} ${styles.flowCardFeatured}`}>
                                <div className={styles.flowNum}>01 · Recommended</div>
                                <h3 className={styles.flowTitle}>1-Tap &ldquo;Claim Your Profile&rdquo; Email</h3>
                                <p className={styles.flowBody}>
                                    Import existing customers as <code>status: &apos;invited&apos;</code> and send one
                                    clean launch email from Sean Hofherr:
                                </p>
                                <ul className={styles.bulletList}>
                                    <li>
                                        Subject: <strong>&ldquo;We upgraded Hofherr online ordering — your profile is ready&rdquo;</strong>
                                    </li>
                                    <li>
                                        Button links to a pre-filled claim screen (Name, Email, Phone already filled).
                                    </li>
                                    <li>
                                        Customer sets a password (or taps Google), optionally checks the SMS VIP box,
                                        and unlocks a welcome perk (e.g. Free House Compound Butter on first order).
                                    </li>
                                </ul>
                            </article>

                            <article className={styles.flowCard}>
                                <div className={styles.flowNum}>02 · Zero Friction</div>
                                <h3 className={styles.flowTitle}>Silent Match on Quick Buy</h3>
                                <p className={styles.flowBody}>
                                    For customers who ignore the email and just use <strong>Quick Buy</strong> (Name +
                                    Phone, email optional):
                                </p>
                                <ul className={styles.bulletList}>
                                    <li>
                                        At the counter, staff see &ldquo;seen before&rdquo; and the last visit as soon as the
                                        phone is typed (built). The customer never sees order history from a phone number
                                        alone; they confirm the number with a texted code first.
                                    </li>
                                    <li>
                                        On the Order Confirmed screen, show a 1-tap{' '}
                                        <strong>&ldquo;Save my info &amp; unlock Cut Collector&rdquo;</strong> prompt
                                        with zero re-typing.
                                    </li>
                                </ul>
                            </article>

                            <article className={styles.flowCard}>
                                <div className={styles.flowNum}>03 · In-Store Counter</div>
                                <h3 className={styles.flowTitle}>Butcher Counter QR + Parcel Sheet</h3>
                                <p className={styles.flowBody}>
                                    Capture clean, airtight TCPA SMS consent from walk-in regulars at 300 Happ Rd &amp;
                                    Winnetka Depot:
                                </p>
                                <ul className={styles.bulletList}>
                                    <li>
                                        Small tent card at the register &amp; QR on every wrapped butcher parcel.
                                    </li>
                                    <li>
                                        Customer scans → enters phone → checks the unchecked SMS box → instantly gets
                                        1-tap reorders &amp; Thursday rotisserie drop alerts.
                                    </li>
                                </ul>
                            </article>
                        </div>
                    </div>
                </section>

                {/* ── 3. Visual Preview of the Pre-Filled Claim Screen ── */}
                <section id="claim-preview" aria-labelledby="claim-preview-heading" className="section">
                    <div className={styles.sectionBody}>
                        <h2 id="claim-preview-heading" className={styles.sectionHeading}>
                            3. What the Pre-Filled &ldquo;Claim Your Account&rdquo; Screen Looks Like
                        </h2>
                        <div className={styles.previewWrap}>
                            <div className={styles.previewCard}>
                                <h3 className={styles.previewTitle}>Welcome Back, Jordan</h3>
                                <p className={styles.flowBody}>
                                    We brought your Hofherr Meat Co. contact details over to the new ordering site so
                                    you don&rsquo;t have to re-type anything. Confirm below to activate your account.
                                </p>
                                <div className={styles.prefillRow}>
                                    <div className={styles.prefillField}>
                                        <span className={styles.prefillLabel}>Name (Pre-Filled)</span>
                                        <span className={styles.prefillVal}>Jordan Miller</span>
                                    </div>
                                    <div className={styles.prefillField}>
                                        <span className={styles.prefillLabel}>Phone (Pre-Filled)</span>
                                        <span className={styles.prefillVal}>(847) 555-0192</span>
                                    </div>
                                </div>
                                <div className={styles.prefillField}>
                                    <span className={styles.prefillLabel}>Email (Pre-Filled)</span>
                                    <span className={styles.prefillVal}>jordan@example.com</span>
                                </div>
                                <div className={styles.consentBox}>
                                    <div className={styles.consentRow}>
                                        <span className={`${styles.checkFake} ${styles.checkChecked}`} aria-hidden="true">
                                            ✓
                                        </span>
                                        <span>
                                            <strong>Required:</strong> I agree to Hofherr Meat Co.&rsquo;s Terms of
                                            Service &amp; Privacy Policy to activate my account.
                                        </span>
                                    </div>
                                    <div className={styles.consentRow}>
                                        <span className={styles.checkFake} aria-hidden="true" />
                                        <span>
                                            <strong>Optional (TCPA-compliant — unchecked by default):</strong> Text me
                                            specials &amp; seasonal drops at (847) 555-0192. Msg &amp; data rates may
                                            apply. Reply STOP anytime.
                                        </span>
                                    </div>
                                </div>
                                <div className={styles.ctaPreview}>Activate My Account →</div>
                            </div>

                            <div className={styles.flowCard}>
                                <div className={styles.flowNum}>Step-by-Step Rollout</div>
                                <h3 className={styles.flowTitle}>How We Build &amp; Launch This</h3>
                                <ol className={styles.stepsList}>
                                    <li>
                                        <strong>Export clean CSV:</strong> Pull Name, Email, Phone from Toast/Square &amp;
                                        Mailchimp, stripping anyone who previously unsubscribed.
                                    </li>
                                    <li>
                                        <strong>Import as &ldquo;Invited&rdquo;:</strong> Load records into Sanity with
                                        <code>status: &apos;invited&apos;</code>, <code>smsOptIn: false</code>, and a
                                        secure 30-day claim token.
                                    </li>
                                    <li>
                                        <strong>Send 1 launch email via Resend:</strong> Personal note from Sean with
                                        their unique 1-tap claim link + unsubscribe footer.
                                    </li>
                                    <li>
                                        <strong>Link earlier orders only after a texted code:</strong> The customer
                                        confirms their phone with a 6-digit code, sees only a count, then confirms.
                                        Built for counter orders in the account dashboard; the prompt after Quick Buy
                                        checkout is still to do.
                                    </li>
                                </ol>
                                <div className={styles.actionsRow}>
                                    <Link href="/buy-test" className={styles.actionLink}>
                                        Test Quick Buy Flow →
                                    </Link>
                                    <Link href="/launch-checklist" className={styles.actionLink}>
                                        Back to Launch Checklist
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </div>
        </main>
    );
}

