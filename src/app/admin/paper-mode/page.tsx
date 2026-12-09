import type { Metadata } from 'next';
import PrintPaperButton from './PrintPaperButton';
import styles from './page.module.css';

export const metadata: Metadata = {
    title: 'Paper Mode Counter Sheet | Hofherr Meat Co.',
    description: 'Printable 1-page offline & outage counter procedure for Hofherr Meat Co. registers.',
    robots: { index: false, follow: false },
};

const LOG_ROWS = ['row-1', 'row-2', 'row-3', 'row-4', 'row-5', 'row-6'];

export default function PaperModePage() {
    return (
        <main className={styles.page}>
            <PrintPaperButton />

            <article className={styles.sheet}>
                <header className={styles.header}>
                    <div>
                        <h1 className={styles.title}>Hofherr Meat Co. — Paper Mode Sheet</h1>
                        <p className={styles.subtitle}>
                            The Butcher Shop (300 Happ Rd, Northfield) · The Depot (754 Elm St, Winnetka)
                        </p>
                    </div>
                    <span className={styles.laminateTag}>Keep 1 Laminated Behind Each Register</span>
                </header>

                <div className={styles.pciWarning}>
                    RULE #1: NEVER ask a customer to write down or read out their full credit card number on paper (PCI violation).
                </div>

                <div className={styles.gridTwo}>
                    <section className={styles.block} aria-labelledby="pm-wifi">
                        <h2 id="pm-wifi" className={styles.blockTitle}>
                            1. Wi-Fi / Internet Outage
                        </h2>
                        <ol className={styles.list}>
                            <li>Switch the counter iPad/tablet to the store cellular hotspot (LTE/5G) — /admin works immediately.</li>
                            <li>If cellular is also down: weigh every item on the Hobart/CAS scale and stick the printed label on the wrap.</li>
                            <li>Write the ticket on a numbered duplicate pad (customer gets the yellow copy) and log it below.</li>
                            <li>Take Cash or tap on the backup standalone reader.</li>
                        </ol>
                    </section>

                    <section className={styles.block} aria-labelledby="pm-stripe">
                        <h2 id="pm-stripe" className={styles.blockTitle}>
                            2. Stripe / Card-on-File Outage
                        </h2>
                        <ol className={styles.list}>
                            <li>Check status.stripe.com on a phone.</li>
                            <li>Accept Cash or tap on the backup counter card reader.</li>
                            <li>When Stripe is back: open /admin → Pickup &amp; Pay → mark order Paid at Counter (Cash or Card) so holds void cleanly.</li>
                            <li>Do NOT click Charge Card on File if the customer already paid cash or on a backup terminal.</li>
                        </ol>
                    </section>

                    <section className={styles.block} aria-labelledby="pm-scale">
                        <h2 id="pm-scale" className={styles.blockTitle}>
                            3. Scanner / Camera Failure
                        </h2>
                        <ol className={styles.list}>
                            <li>In Pickup &amp; Pay or Walk-In POS, tap the weight box or open the inline 🔢 Pad.</li>
                            <li>Type the exact net weight from the scale display (e.g. 2.45 lb).</li>
                            <li>Confirm the line total matches the scale sticker before taking payment.</li>
                        </ol>
                    </section>

                    <section className={styles.block} aria-labelledby="pm-reconcile">
                        <h2 id="pm-reconcile" className={styles.blockTitle}>
                            4. Same-Day Reconciliation (Before Close-Out)
                        </h2>
                        <ol className={styles.list}>
                            <li>Open /admin → Walk-In → click &ldquo;Enter a paper ticket (system was down)&rdquo; for every paper sale.</li>
                            <li>Open Close-Out &amp; Schedule and confirm Cash + Card totals match the drawer.</li>
                            <li>Owner clicks 💾 Download All Data in Admin Tools to save a backup snapshot.</li>
                        </ol>
                    </section>
                </div>

                <section aria-labelledby="pm-log">
                    <h2 id="pm-log" className={styles.blockTitle}>
                        Paper Outage Ticket Log (Enter into Admin when back online)
                    </h2>
                    <table className={styles.logTable}>
                        <thead>
                            <tr>
                                <th scope="col">Ticket # / Order #</th>
                                <th scope="col">Customer Name &amp; Phone</th>
                                <th scope="col">Items &amp; Exact Scale Weights</th>
                                <th scope="col">Total $</th>
                                <th scope="col">Paid By (Cash / Backup)</th>
                                <th scope="col">Entered ✓</th>
                            </tr>
                        </thead>
                        <tbody>
                            {LOG_ROWS.map(id => (
                                <tr key={id}>
                                    <td />
                                    <td />
                                    <td />
                                    <td />
                                    <td />
                                    <td />
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </section>

                <footer className={styles.contacts}>
                    <span>
                        <strong>Owner / Manager:</strong> Sean Hofherr · (847) 441-6328
                    </span>
                    <span>
                        <strong>Status:</strong> status.stripe.com · status.sanity.io · netlifystatus.com
                    </span>
                </footer>
            </article>
        </main>
    );
}
