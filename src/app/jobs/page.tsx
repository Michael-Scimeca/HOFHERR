import Image from 'next/image';
import Link from 'next/link';
import ActionButton from '@/components/ActionButton';
import PageHero from '@/components/PageHero';
import { SITE_CONTACT } from '@/lib/siteContact';
import styles from './page.module.css';

import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Jobs & Careers | Hofherr Meat Co. — Northfield, IL',
    description:
        "Join the team at Hofherr Meat Co. — one of Chicago's North Shore premier butcher shops. Open positions in butchery, customer service, and kitchen. Health care, retirement savings & more.",
    alternates: { canonical: 'https://hofherrmeatco.com/jobs' },
    openGraph: {
        siteName: 'Hofherr Meat Co.',
        type: 'website',
        locale: 'en_US',
        title: 'Jobs & Careers | Hofherr Meat Co.',
        description: 'Work with passionate craftspeople at Hofherr Meat Co. Open roles in Northfield, IL.',
        url: 'https://hofherrmeatco.com/jobs',
        images: [{ url: '/OG/og-image.jpg', width: 1200, height: 630, alt: 'Jobs — Hofherr Meat Co.' }],
    },
    twitter: {
        card: 'summary_large_image',
        title: 'Jobs & Careers | Hofherr Meat Co.',
        description: 'Join the Hofherr Meat Co. team in Northfield, IL. Health care, retirement & great perks.',
    },
};

const POSITIONS = [
    {
        title: 'Meat Cutter',
        department: 'Butcher Counter · Northfield',
        schedule: 'Full-Time / Part-Time',
        description: 'Master your craft with the finest cuts at our full-service butcher counter.',
    },
    {
        title: 'Cashier',
        department: 'Guest Service · Northfield & Winnetka Depot',
        schedule: 'Full-Time / Part-Time',
        description: 'Deliver exceptional service to our customers at the counter and register.',
    },
    {
        title: 'Dishwasher',
        department: 'Kitchen · Northfield',
        schedule: 'Full-Time / Part-Time',
        description: 'Keep the kitchen clean, organized, and running smoothly throughout daily service.',
    },
];

const PERKS = [
    {
        num: '01',
        title: 'Health Care Plans',
        detail: 'Comprehensive medical coverage options to take care of you and your family.',
    },
    {
        num: '02',
        title: 'Retirement Savings Accounts',
        detail: 'Long-term savings plans designed to invest in your future beyond the counter.',
    },
    {
        num: '03',
        title: 'Other Great Perks',
        detail: 'Craft butcher training, team culture, and exclusive employee perks across both shops.',
    },
];

export default function JobsPage() {
    const jobSchema = {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement: POSITIONS.map((job, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            item: {
                '@type': 'JobPosting',
                title: job.title,
                description: job.description,
                hiringOrganization: {
                    '@type': 'Organization',
                    name: 'Hofherr Meat Co.',
                    sameAs: 'https://hofherrmeatco.com',
                },
                jobLocation: {
                    '@type': 'Place',
                    address: {
                        '@type': 'PostalAddress',
                        streetAddress: '300 Happ Rd',
                        addressLocality: 'Northfield',
                        addressRegion: 'IL',
                        postalCode: '60093',
                        addressCountry: 'US',
                    },
                },
                employmentType: 'FULL_TIME',
                datePosted: '2026-11-09',
            },
        })),
    };

    return (
        <main className={styles.main}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jobSchema).replace(/</g, '\\u003c') }}
            />

            {/* ── Hero ── */}
            <PageHero
                title={
                    <>
                        WORK AT <em>HOFHERR MEAT CO.</em>
                    </>
                }
                lead="We are always looking to grow our team. We offer health care plans, retirement savings accounts, and other great perks!"
            >
                <ActionButton href={SITE_CONTACT.jobsEmailHref} variant="primary">
                    Email Us Your Resume
                </ActionButton>
                <ActionButton href={SITE_CONTACT.phoneHref} variant="secondary">
                    Call {SITE_CONTACT.phoneDisplay}
                </ActionButton>
            </PageHero>

            {/* ── Shop Culture & Benefits Band ── */}
            <section id="team-benefits" aria-labelledby="team-benefits-heading" className="section-sm">
                <div className="container">
                    <div className={styles.cultureGrid}>
                        <div className={styles.photoFrame}>
                            <Image
                                src="/images/visit/shop-interior.webp"
                                alt="Inside the Hofherr Meat Co. butcher shop counter in Northfield"
                                fill
                                sizes="(max-width: 960px) 100vw, 48vw"
                                className={styles.culturePhoto}
                                priority
                            />
                            <div className={styles.photoVignette} aria-hidden="true" />
                            <div className={styles.photoCaption}>
                                <span className={styles.captionKicker}>Northfield &amp; Winnetka</span>
                                <p className={styles.captionText}>
                                    Old-world craft, real people, and a counter that takes pride in every cut.
                                </p>
                            </div>
                        </div>

                        <div className={styles.perksPanel}>
                            <div className={styles.panelHeader}>
                                <h2 id="team-benefits-heading" className={styles.sectionTitle}>
                                    Team Benefits &amp; Perks
                                </h2>
                                <p className={styles.panelSub}>
                                    We build careers around craft, consistency, and taking care of the crew behind the
                                    block.
                                </p>
                            </div>

                            <ul className={styles.perksList}>
                                {PERKS.map((perk) => (
                                    <li key={perk.title} className={styles.perkItem}>
                                        <span className={styles.perkNum} aria-hidden="true">
                                            {perk.num}
                                        </span>
                                        <div className={styles.perkCopy}>
                                            <strong className={styles.perkTitle}>{perk.title}</strong>
                                            <p className={styles.perkDetail}>{perk.detail}</p>
                                        </div>
                                    </li>
                                ))}
                            </ul>

                            <p className={styles.perksNote}>
                                Eligibility and plan details are shared when you apply.
                            </p>
                        </div>
                    </div>
                </div>
            </section>

            {/* ── Open Positions ── */}
            <section id="open-positions" aria-labelledby="open-positions-heading" className="section-sm">
                <div className="container">
                    <div className={styles.positionsWrap}>
                        <div className={styles.groupHeader}>
                            <h2 id="open-positions-heading" className={styles.sectionTitle}>
                                Open Positions
                            </h2>
                            <span className={styles.roleCount}>{POSITIONS.length} Active Roles</span>
                        </div>

                        <div className={styles.jobList}>
                            {POSITIONS.map((job) => (
                                <article key={job.title} className={styles.jobCard}>
                                    <div className={styles.jobInfo}>
                                        <div className={styles.jobMetaRow}>
                                            <span className={styles.jobDept}>{job.department}</span>
                                            <span className={styles.metaSep} aria-hidden="true">
                                                ·
                                            </span>
                                            <span className={styles.jobSchedule}>{job.schedule}</span>
                                        </div>
                                        <h3 className={styles.jobTitle}>{job.title}</h3>
                                        <p className={styles.jobDesc}>{job.description}</p>
                                    </div>
                                    <div className={styles.jobAction}>
                                        <a
                                            href={`mailto:jobs@hofherrmeatco.com?subject=Applying for ${encodeURIComponent(job.title)} position`}
                                            className="btn-hit"
                                        >
                                            <span className="btn btn-primary">Apply Now →</span>
                                        </a>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </div>
                </div>
            </section>

            {/* ── Open Application & Locations ── */}
            <section id="apply-direct" aria-labelledby="apply-direct-heading" className="section-sm">
                <div className="container">
                    <div className={styles.closingGrid}>
                        <div className={styles.generalAppCard}>
                            <div className={styles.generalAppCopy}>
                                <h2 id="apply-direct-heading" className={styles.generalAppTitle}>
                                    Don&apos;t See Your Role?
                                </h2>
                                <p className={styles.generalAppDesc}>
                                    We&apos;re always looking for talented cutters, cooks, and counter pros. Send your
                                    resume or a quick note to <strong>jobs@hofherrmeatco.com</strong> and introduce
                                    yourself.
                                </p>
                            </div>
                            <div className={styles.generalAppActions}>
                                <a
                                    href="mailto:jobs@hofherrmeatco.com?subject=General Application — Hofherr Meat Co."
                                    className="btn-hit"
                                >
                                    <span className="btn btn-primary">General Application</span>
                                </a>
                                <a href={SITE_CONTACT.phoneHref} className="btn-hit">
                                    <span className="btn btn-secondary">Call {SITE_CONTACT.phoneDisplay}</span>
                                </a>
                            </div>
                        </div>

                        <aside className={styles.locationsCard} aria-label="Hofherr Meat Co. shop locations">
                            <div className={styles.locationsHeader}>
                                <h3 className={styles.locationsTitle}>Two North Shore Shops</h3>
                                <p className={styles.locationsSub}>
                                    Positions span our flagship Northfield butcher counter and The Depot in Winnetka.
                                </p>
                            </div>

                            <div className={styles.locationsList}>
                                <div className={styles.locBlock}>
                                    <span className={styles.locLabel}>Flagship Butcher Counter</span>
                                    <strong className={styles.locName}>Northfield Butcher Shop</strong>
                                    <span className={styles.locAddr}>300 Happ Rd · Northfield, IL 60093</span>
                                </div>
                                <div className={styles.locBlock}>
                                    <span className={styles.locLabel}>Deli &amp; Provisions</span>
                                    <strong className={styles.locName}>The Depot · Winnetka</strong>
                                    <span className={styles.locAddr}>754 Elm St · Winnetka, IL 60093</span>
                                </div>
                            </div>

                            <div className={styles.locationsFooter}>
                                <Link href="/our-story" className="btn btn-secondary">
                                    Read Our Story →
                                </Link>
                            </div>
                        </aside>
                    </div>
                </div>
            </section>
        </main>
    );
}
