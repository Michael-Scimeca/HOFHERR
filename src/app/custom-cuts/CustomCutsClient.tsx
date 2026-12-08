'use client';

import { useState, type FormEvent } from 'react';
import styles from './custom-cuts.module.css';

export default function CustomCutsClient() {
    const [tab, setTab] = useState<'custom_cut' | 'wholesale'>('custom_cut');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    // Shared contact
    const [contactName, setContactName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');

    // Custom cut fields
    const [cutName, setCutName] = useState('Prime Rib Roast (Standing)');
    const [thickness, setThickness] = useState('1.5" Steak Cut');
    const [trimStyle, setTrimStyle] = useState('Bone-In · Frenched');
    const [dryAge, setDryAge] = useState('28-Day Dry-Aged');
    const [targetWeight, setTargetWeight] = useState('');
    const [targetDate, setTargetDate] = useState('');
    const [storeId, setStoreId] = useState<'butcher' | 'depot'>('butcher');
    const [notes, setNotes] = useState('');

    // Wholesale fields
    const [businessName, setBusinessName] = useState('');
    const [businessType, setBusinessType] = useState('Restaurant');
    const [taxExemptId, setTaxExemptId] = useState('');
    const [weeklyVolume, setWeeklyVolume] = useState('$500 – $1,500 / week');
    const [paymentTerms, setPaymentTerms] = useState('Net 15 (Stripe Invoice / ACH)');
    const [cutsNeeded, setCutsNeeded] = useState('');

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccess('');
        setSubmitting(true);
        try {
            const payload =
                tab === 'wholesale'
                    ? {
                          kind: 'wholesale',
                          contactName,
                          email,
                          phone,
                          businessName,
                          businessType,
                          taxExemptId,
                          weeklyVolume,
                          paymentTerms,
                          cutsNeeded,
                      }
                    : {
                          kind: 'custom_cut',
                          contactName,
                          email,
                          phone,
                          cutName,
                          thickness,
                          trimStyle,
                          dryAge,
                          targetWeight,
                          targetDate,
                          storeId,
                          notes,
                      };

            const res = await fetch('/api/custom-cuts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            if (!res.ok) {
                const errData = (await res.json().catch(() => ({}))) as { error?: string };
                setError(errData.error || 'Unable to submit request.');
                return;
            }
            setSuccess(
                tab === 'wholesale'
                    ? '✓ Wholesale house account inquiry received! Our team will follow up within 1 business day.'
                    : '✓ Custom cut request received! A butcher will confirm availability and pricing shortly.'
            );
        } catch {
            setError('Connection error — please try again or call (847) 441-MEAT.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <main className={`section ${styles.page}`}>
            <div className="container">
                <header className={styles.heroHeader}>
                    <h1 className={styles.h1}>Custom Cuts &amp; Wholesale Accounts</h1>
                    <p className={styles.lead}>
                        Reserve custom-thickness steaks, dry-aged primals, and tied holiday roasts — or open a
                        restaurant, caterer, or private chef house account with Stripe Net-15 / Net-30 invoicing.
                    </p>
                </header>

                <section aria-labelledby="custom-cuts-form-heading" className="section-sm">
                    <div className={styles.tabRow} role="tablist" aria-label="Request type">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === 'custom_cut'}
                            className={`${styles.tabBtn} ${tab === 'custom_cut' ? styles.tabBtnActive : ''}`}
                            onClick={() => {
                                setTab('custom_cut');
                                setError('');
                                setSuccess('');
                            }}
                        >
                            🔪 Custom Cut / Dry-Age Request
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === 'wholesale'}
                            className={`${styles.tabBtn} ${tab === 'wholesale' ? styles.tabBtnActive : ''}`}
                            onClick={() => {
                                setTab('wholesale');
                                setError('');
                                setSuccess('');
                            }}
                        >
                            🏢 Wholesale &amp; House Accounts
                        </button>
                    </div>

                    <form onSubmit={handleSubmit} className={styles.formCard}>
                        <h2 id="custom-cuts-form-heading" className={styles.sectionHeading}>
                            {tab === 'wholesale'
                                ? 'Open a Wholesale / House Account'
                                : 'Specify Your Custom Cut'}
                        </h2>

                        <div className={styles.grid}>
                            <label className={styles.field}>
                                <span className={styles.label}>Your Name *</span>
                                <input
                                    type="text"
                                    required
                                    className={styles.input}
                                    value={contactName}
                                    onChange={e => setContactName(e.target.value)}
                                />
                            </label>
                            <label className={styles.field}>
                                <span className={styles.label}>Email *</span>
                                <input
                                    type="email"
                                    required
                                    className={styles.input}
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                />
                            </label>
                            <label className={styles.field}>
                                <span className={styles.label}>Phone</span>
                                <input
                                    type="tel"
                                    className={styles.input}
                                    placeholder="(847) 555-0199"
                                    value={phone}
                                    onChange={e => setPhone(e.target.value)}
                                />
                            </label>

                            {tab === 'custom_cut' ? (
                                <>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Cut / Primal *</span>
                                        <input
                                            type="text"
                                            required
                                            className={styles.input}
                                            value={cutName}
                                            onChange={e => setCutName(e.target.value)}
                                        />
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Thickness / Style</span>
                                        <select
                                            className={styles.select}
                                            value={thickness}
                                            onChange={e => setThickness(e.target.value)}
                                        >
                                            <option value='1" Steak Cut'>1&quot; Steak Cut</option>
                                            <option value='1.25" Steak Cut'>1.25&quot; Steak Cut</option>
                                            <option value='1.5" Steak Cut'>1.5&quot; Steak Cut</option>
                                            <option value='2" Thick-Cut'>2&quot; Thick-Cut</option>
                                            <option value="Whole Roast / Primal">Whole Roast / Primal</option>
                                        </select>
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Bone &amp; Trim</span>
                                        <select
                                            className={styles.select}
                                            value={trimStyle}
                                            onChange={e => setTrimStyle(e.target.value)}
                                        >
                                            <option value="Bone-In · Frenched">Bone-In · Frenched</option>
                                            <option value="Bone-In · Standard Trim">Bone-In · Standard Trim</option>
                                            <option value="Boneless · Center-Cut">Boneless · Center-Cut</option>
                                            <option value="Tied &amp; Seasoned">Tied &amp; Seasoned</option>
                                            <option value="Cap-On / Untrimmed">Cap-On / Untrimmed</option>
                                        </select>
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Dry-Aging</span>
                                        <select
                                            className={styles.select}
                                            value={dryAge}
                                            onChange={e => setDryAge(e.target.value)}
                                        >
                                            <option value="Fresh">Fresh (Standard)</option>
                                            <option value="28-Day Dry-Aged">28-Day Dry-Aged</option>
                                            <option value="45-Day Dry-Aged">45-Day Dry-Aged</option>
                                            <option value="60-Day Custom Reserve">60-Day Custom Reserve</option>
                                        </select>
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Target Weight / Pieces</span>
                                        <input
                                            type="text"
                                            className={styles.input}
                                            placeholder="e.g. 4 steaks or 8 lb roast"
                                            value={targetWeight}
                                            onChange={e => setTargetWeight(e.target.value)}
                                        />
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Target Pickup Date</span>
                                        <input
                                            type="date"
                                            className={styles.input}
                                            value={targetDate}
                                            onChange={e => setTargetDate(e.target.value)}
                                        />
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Pickup Location</span>
                                        <select
                                            className={styles.select}
                                            value={storeId}
                                            onChange={e => setStoreId(e.target.value as 'butcher' | 'depot')}
                                        >
                                            <option value="butcher">The Butcher Shop (Northfield)</option>
                                            <option value="depot">The Depot (Winnetka)</option>
                                        </select>
                                    </label>
                                    <label className={`${styles.field} ${styles.fullSpan}`}>
                                        <span className={styles.label}>Butcher Notes</span>
                                        <textarea
                                            rows={3}
                                            className={styles.textarea}
                                            placeholder="Marbling preference, vacuum-sealing, special seasoning, etc."
                                            value={notes}
                                            onChange={e => setNotes(e.target.value)}
                                        />
                                    </label>
                                </>
                            ) : (
                                <>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Business Name *</span>
                                        <input
                                            type="text"
                                            required
                                            className={styles.input}
                                            placeholder="Restaurant, Club, or Catering Co."
                                            value={businessName}
                                            onChange={e => setBusinessName(e.target.value)}
                                        />
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Business Type</span>
                                        <select
                                            className={styles.select}
                                            value={businessType}
                                            onChange={e => setBusinessType(e.target.value)}
                                        >
                                            <option value="Restaurant">Restaurant</option>
                                            <option value="Caterer">Caterer</option>
                                            <option value="Country Club">Country Club</option>
                                            <option value="Private Chef">Private Chef</option>
                                            <option value="Corporate / Event">Corporate / Event</option>
                                        </select>
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>IL Resale / Tax-Exempt # (Optional)</span>
                                        <input
                                            type="text"
                                            className={styles.input}
                                            placeholder="CRT-61 / IBT #"
                                            value={taxExemptId}
                                            onChange={e => setTaxExemptId(e.target.value)}
                                        />
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Est. Weekly Volume</span>
                                        <select
                                            className={styles.select}
                                            value={weeklyVolume}
                                            onChange={e => setWeeklyVolume(e.target.value)}
                                        >
                                            <option value="Under $500 / week">Under $500 / week</option>
                                            <option value="$500 – $1,500 / week">$500 – $1,500 / week</option>
                                            <option value="$1,500 – $5,000 / week">$1,500 – $5,000 / week</option>
                                            <option value="$5,000+ / week">$5,000+ / week</option>
                                        </select>
                                    </label>
                                    <label className={styles.field}>
                                        <span className={styles.label}>Preferred Billing Terms</span>
                                        <select
                                            className={styles.select}
                                            value={paymentTerms}
                                            onChange={e => setPaymentTerms(e.target.value)}
                                        >
                                            <option value="Net 15 (Stripe Invoice / ACH)">Net 15 (Stripe Invoice / ACH)</option>
                                            <option value="Net 30 (Stripe Invoice / ACH)">Net 30 (Stripe Invoice / ACH)</option>
                                            <option value="Card on File">Card on File</option>
                                        </select>
                                    </label>
                                    <label className={`${styles.field} ${styles.fullSpan}`}>
                                        <span className={styles.label}>Primary Cuts &amp; Delivery / Pickup Schedule</span>
                                        <textarea
                                            rows={3}
                                            className={styles.textarea}
                                            placeholder="Tell us the cuts, specs, and weekly schedule you need…"
                                            value={cutsNeeded}
                                            onChange={e => setCutsNeeded(e.target.value)}
                                        />
                                    </label>
                                </>
                            )}
                        </div>

                        {error && (
                            <div className={styles.errorBox} role="alert">
                                {error}
                            </div>
                        )}
                        {success && (
                            <div className={styles.successBox} role="status">
                                {success}
                            </div>
                        )}

                        <button type="submit" className={styles.submitBtn} disabled={submitting}>
                            {submitting
                                ? 'Submitting…'
                                : tab === 'wholesale'
                                  ? 'Submit Wholesale Application →'
                                  : 'Send Custom Cut Request →'}
                        </button>
                    </form>
                </section>
            </div>
        </main>
    );
}

