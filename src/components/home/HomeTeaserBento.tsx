import Image from 'next/image';
import ActionButton from '@/components/ActionButton';
import styles from './HomeTeaserBento.module.css';

export default function HomeTeaserBento() {
    return (
        <section
            id="holiday-catering-cta"
            aria-labelledby="holiday-catering-cta-heading"
            className="section-sm"
        >
            <div className="container">
                <div className={styles.bento}>
                    {/* ── Top Full-Width Featured Banner: Holidays & Catering ── */}
                    <article className={`${styles.card} ${styles.cardHoliday}`}>
                        <Image
                            src="/assets/holidays/december-holidays-prime-rib.jpg"
                            alt=""
                            fill
                            sizes="(max-width: 1400px) 100vw, 1400px"
                            className={styles.bgImg}
                            aria-hidden="true"
                        />
                        <div className={styles.scrimHoliday} aria-hidden="true" />

                        <div className={styles.holidayBody}>
                            <div className={styles.holidayCopy}>
                                <h2 id="holiday-catering-cta-heading" className={styles.heading}>
                                    Hosting a <em>Holiday</em> or Big Gathering?
                                </h2>
                                <p className={styles.sub}>
                                    From fresh heritage Thanksgiving turkeys and tied Prime rib roasts to Fourth of
                                    July whole-pig roasts and Super Bowl brisket spreads — see every holiday
                                    centerpiece, lead time, and catering play before allocation fills.
                                </p>
                                <ul className={styles.highlights} aria-label="Holiday catering highlights">
                                    <li>12 Major Holidays Covered</li>
                                    <li>Custom Trimmed &amp; Tied</li>
                                    <li>Serves 20 to 500+ Guests</li>
                                </ul>
                            </div>

                            <div className={styles.holidayActions}>
                                <ActionButton href="/catering/holidays" variant="primary">
                                    Explore Holiday Guide →
                                </ActionButton>
                                <ActionButton href="/catering#build-your-package" variant="secondary" fire>
                                    Build a Package
                                </ActionButton>
                            </div>
                        </div>
                    </article>

                    {/* ── Recipes & Parcel Sheets ── */}
                    <article className={`${styles.card} ${styles.cardRecipes}`}>
                        <Image
                            src="/assets/recipes/herb-butter-roast-turkey.jpg"
                            alt=""
                            fill
                            sizes="(max-width: 1400px) 100vw, 1400px"
                            className={styles.bgImg}
                            aria-hidden="true"
                        />
                        <div className={styles.scrimRecipes} aria-hidden="true" />

                        <div className={styles.splitContent}>
                            <div className={styles.cardTop}>
                                <div className={styles.metaRow}>
                                    <span className={styles.metaLabel}>Recipes &amp; 12×16&quot; Sheets</span>
                                    <span className={styles.metaChip}>18+ Guides</span>
                                </div>
                                <h3 className={styles.headingSub}>
                                    Cook It <em>Like We Do</em>
                                </h3>
                                <p className={styles.sub}>
                                    Recipes for every occasion and season, dinner bundles, and printable
                                    12×16&quot; parcel cooking sheets paired directly to your Hofherr cuts.
                                </p>
                            </div>

                            <div className={styles.cardFoot}>
                                <span className={styles.footTags}>Prime Rib · Brisket · Turkey</span>
                                <ActionButton href="/recipes" variant="primary">
                                    Browse Recipes →
                                </ActionButton>
                            </div>
                        </div>
                    </article>
                </div>
            </div>
        </section>
    );
}

