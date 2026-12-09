import type { Metadata } from 'next';
import Link from 'next/link';
import PageHero from '@/components/PageHero';
import styles from '../legal.module.css';

export const metadata: Metadata = {
    title: 'Accessibility Statement — Hofherr Meat Co.',
    description:
        'Hofherr Meat Co. is committed to WCAG 2.2 AA accessibility across our online ordering, butcher cut guides, and customer accounts.',
    alternates: { canonical: 'https://hofherrmeatco.com/accessibility' },
};

export default function AccessibilityPage() {
    return (
        <main className={styles.pageWrap}>
            <PageHero
                title={
                    <>
                        Accessibility <em>Statement</em>
                    </>
                }
                lead="Everyone in our community deserves an easy, welcoming experience at hofherrmeatco.com — whether you are ordering dry-aged steaks on a phone, browsing with a screen reader, or navigating purely by keyboard."
            >
                <p className={styles.effective}>
                    Last Reviewed: <time dateTime="2026-12-08">December 8, 2026</time>
                </p>
            </PageHero>

            <section id="accessibility-content" aria-labelledby="accessibility-content-heading" className="section">
                <div className="container">
                    <div className={styles.legalGrid}>
                        <aside className={styles.sidebar} aria-label="Legal policies">
                            <nav className={styles.sidebarPanel} aria-label="Related policies">
                                <h2 className={styles.sidebarHeading}>Policies &amp; Help</h2>
                                <ul className={styles.policyList}>
                                    <li>
                                        <Link
                                            href="/accessibility"
                                            aria-current="page"
                                            className={`${styles.policyLink} ${styles.policyLinkActive}`}
                                        >
                                            <span>Accessibility Statement</span>
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href="/privacy" className={styles.policyLink}>
                                            <span>Privacy Policy</span>
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href="/terms" className={styles.policyLink}>
                                            <span>Terms of Service</span>
                                        </Link>
                                    </li>
                                    <li>
                                        <Link href="/card-on-file-policy" className={styles.policyLink}>
                                            <span>Card-on-File &amp; Weight Policy</span>
                                        </Link>
                                    </li>
                                </ul>
                            </nav>
                        </aside>

                        <article className={styles.documentSurface} aria-labelledby="accessibility-content-heading">
                            <h2 id="accessibility-content-heading" className={styles.clauseHeading}>
                                Our Commitment to WCAG 2.2 Level AA
                            </h2>

                            <div className={styles.clause}>
                                <h3 className={styles.clauseHeading}>1. Standards &amp; Built-In Practices</h3>
                                <p className={styles.clauseProse}>
                                    Hofherr Meat Co. designs and tests hofherrmeatco.com against the Web Content
                                    Accessibility Guidelines (WCAG) 2.2 Level AA rather than relying on third-party
                                    overlay widgets. Key practices built directly into the site include:
                                </p>
                                <ul className={styles.clauseItems}>
                                    <li className={styles.clauseItem}>
                                        Keyboard-accessible navigation, skip-to-content links, visible focus rings, and
                                        logical heading structure across ordering, checkout, and account pages.
                                    </li>
                                    <li className={styles.clauseItem}>
                                        Explicit form labels, error announcements, and ARIA state attributes on time-slot
                                        pickers, cart controls, and consent checkboxes.
                                    </li>
                                    <li className={styles.clauseItem}>
                                        An accessible text list view alternative on our interactive Cut Collector butcher
                                        chart so every primal cut can be browsed without a visual diagram.
                                    </li>
                                    <li className={styles.clauseItem}>
                                        Color contrast meeting 4.5:1+ for body text and full support for{' '}
                                        <code>prefers-reduced-motion</code>.
                                    </li>
                                </ul>
                            </div>

                            <div className={styles.clause}>
                                <h3 className={styles.clauseHeading}>2. Ordering Assistance &amp; Feedback</h3>
                                <p className={styles.clauseProse}>
                                    If you run into any barrier on our site — or prefer to place a custom cut, holiday
                                    roast, or catering order directly with a butcher — we are always happy to help:
                                </p>
                                <ul className={styles.clauseItems}>
                                    <li className={styles.clauseItem}>
                                        <strong>Call The Butcher Shop (Northfield):</strong>{' '}
                                        <a href="tel:8474416328" className={styles.contactLink}>
                                            (847) 441-6328
                                        </a>
                                    </li>
                                    <li className={styles.clauseItem}>
                                        <strong>Call The Depot (Winnetka):</strong>{' '}
                                        <a href="tel:8474415262" className={styles.contactLink}>
                                            (847) 441-5262
                                        </a>
                                    </li>
                                    <li className={styles.clauseItem}>
                                        <strong>Email Accessibility Feedback:</strong>{' '}
                                        <a
                                            href="mailto:info@hofherrmeatco.com?subject=Website%20Accessibility%20Feedback"
                                            className={styles.contactLink}
                                        >
                                            info@hofherrmeatco.com
                                        </a>
                                    </li>
                                </ul>
                                <p className={styles.clauseProse}>
                                    We review every accessibility report promptly and aim to respond within 2 business
                                    days.
                                </p>
                            </div>
                        </article>
                    </div>
                </div>
            </section>
        </main>
    );
}
