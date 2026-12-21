'use client';

import { useState, type FormEvent } from 'react';
import DropAlertsSignup from '@/components/DropAlertsSignup';
import { DELIVERY_MINIMUM, checkDeliveryZip, type DeliveryZipResult } from '@/lib/deliveryZone';
import styles from './LocalDelivery.module.css';

/** ZIP check for planned North Shore delivery, plus a launch sign-up. */
export default function LocalDelivery() {
    const [zip, setZip] = useState('');
    const [result, setResult] = useState<DeliveryZipResult | null>(null);

    const onCheck = (e: FormEvent) => {
        e.preventDefault();
        setResult(checkDeliveryZip(zip));
    };

    return (
        <section id="local-delivery" aria-labelledby="local-delivery-heading" className="section-sm">
            <div className={`container ${styles.inner}`}>
                <header className={styles.head}>
                    <h2 id="local-delivery-heading" className={styles.title}>
                        Local Delivery Is Coming
                    </h2>
                    <p className={styles.sub}>
                        We plan to deliver to North Shore towns near the Northfield shop, Illinois only, with a $
                        {DELIVERY_MINIMUM} minimum. Check your ZIP and we will tell you when it starts.
                    </p>
                </header>
                <form onSubmit={onCheck} className={styles.check}>
                    <label htmlFor="delivery-zip" className={styles.label}>
                        Your ZIP code
                    </label>
                    <div className={styles.row}>
                        <input
                            id="delivery-zip"
                            className={styles.input}
                            inputMode="numeric"
                            autoComplete="postal-code"
                            maxLength={5}
                            value={zip}
                            onChange={(e) => setZip(e.target.value)}
                        />
                        <button type="submit" className={styles.btn}>
                            Check
                        </button>
                    </div>
                    {result && (
                        <p className={styles.result} role="status">
                            {result.ok
                                ? `Yes, ${result.area} (${result.zip}) is in the planned area.`
                                : result.reason === 'invalid'
                                  ? 'Enter a 5-digit ZIP code.'
                                  : `${result.zip} is outside the planned area for now. Pickup in Northfield or Winnetka still works.`}
                        </p>
                    )}
                </form>
                <DropAlertsSignup source="website-delivery-waitlist" defaultTopics={['delivery']} />
            </div>
        </section>
    );
}
