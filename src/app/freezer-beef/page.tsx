import type { Metadata } from "next";
import {
  CANCELLATION_DAYS,
  FREEZER_SHARES,
  cuttingLossRange,
  takeHomeRange,
} from "@/lib/freezerBeef";
import { SITE_CONTACT } from "@/lib/siteContact";
import FreezerBeefRequest from "./FreezerBeefRequest";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Freezer Beef: Quarter, Half & Whole | Hofherr Meat Co.",
  description:
    "Buy a quarter, half or whole beef from Hofherr Meat Co. in Northfield, IL. Your cut sheet, hanging weight and price per pound in writing before you commit.",
  alternates: { canonical: "https://hofherrmeatco.com/freezer-beef" },
};

function priceLabel(price: number | null): string {
  return price == null
    ? "Call for this season's price"
    : `$${price.toFixed(2)} / lb hanging weight`;
}

export default function FreezerBeefPage() {
  return (
    <main className={styles.page}>
      <section
        id="freezer-beef"
        aria-labelledby="freezer-beef-heading"
        className="section"
      >
        <div className="container">
          <div className={styles.head}>
            <h1 id="freezer-beef-heading" className={styles.h1}>
              Freezer Beef
            </h1>
            <p className={styles.lead}>
              A quarter, half or whole beef, cut the way you want it, wrapped
              and labeled for the freezer. You pick the cuts on a cut sheet. We
              confirm the hanging weight and price in writing before you pay
              anything.
            </p>
          </div>
        </div>
      </section>

      <section
        id="shares"
        aria-labelledby="shares-heading"
        className="section-sm"
      >
        <div className="container">
          <h2 id="shares-heading" className={styles.h2}>
            Pick a share
          </h2>
          <ul className={styles.shares}>
            {FREEZER_SHARES.map((share) => {
              const [takeLo, takeHi] = takeHomeRange(share);
              const [lossLo, lossHi] = cuttingLossRange(share);
              return (
                <li key={share.id} className={styles.share}>
                  <h3 className={styles.shareName}>{share.name}</h3>
                  <p className={styles.sharePrice}>
                    {priceLabel(share.pricePerHangingLb)}
                  </p>
                  <dl className={styles.facts}>
                    <div>
                      <dt>Hanging weight</dt>
                      <dd>
                        About {share.hangingLb[0]} to {share.hangingLb[1]} lb
                      </dd>
                    </div>
                    <div>
                      <dt>Estimated cutting loss</dt>
                      <dd>
                        {lossLo} to {lossHi}%
                      </dd>
                    </div>
                    <div>
                      <dt>Take-home meat</dt>
                      <dd>
                        About {takeLo} to {takeHi} lb
                      </dd>
                    </div>
                    <div>
                      <dt>Freezer space</dt>
                      <dd>About {share.freezerCuFt} cu ft</dd>
                    </div>
                  </dl>
                  <p className={styles.feeds}>{share.feeds}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="section-sm"
      >
        <div className="container">
          <div className={styles.steps}>
            <h2 id="how-it-works-heading" className={styles.h2}>
              How it works
            </h2>
            <ol className={styles.stepList}>
              <li>Send the cut sheet below. Nothing is charged.</li>
              <li>
                We send a written quote with the hanging weight, the estimated
                cutting loss and the price per pound, and a pickup date.
              </li>
              <li>
                If you accept, we take a deposit. You can cancel for a full
                refund within {CANCELLATION_DAYS} business days of signing.
              </li>
              <li>
                Pick up at 300 Happ Rd, Northfield. The balance is the actual
                hanging weight times the quoted price, minus your deposit.
              </li>
            </ol>
            <p className={styles.note}>
              Questions first? Call{" "}
              <a href={SITE_CONTACT.phoneHref}>{SITE_CONTACT.phoneDisplay}</a>.
            </p>
          </div>
        </div>
      </section>

      <FreezerBeefRequest />
    </main>
  );
}
