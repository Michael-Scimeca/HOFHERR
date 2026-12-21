'use client';

import { useState, type FormEvent } from 'react';
import { CANCELLATION_DAYS, CUT_SHEET_OPTIONS, FREEZER_SHARES, type FreezerShare } from '@/lib/freezerBeef';
import styles from './page.module.css';

/** Cut sheet request: no charge; the shop replies with a written quote. */
export default function FreezerBeefRequest() {
    const [shareId, setShareId] = useState<FreezerShare['id']>('quarter');
    const [thickness, setThickness] = useState<string>(CUT_SHEET_OPTIONS.steakThickness[0]);
    const [roasts, setRoasts] = useState<string>(CUT_SHEET_OPTIONS.roasts[0]);
    const [ground, setGround] = useState<string>(CUT_SHEET_OPTIONS.ground[0]);
    const [extras, setExtras] = useState<string[]>([]);
    const [contactName, setContactName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [notes, setNotes] = useState('');
    const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
    const [error, setError] = useState('');

    const toggleExtra = (extra: string) =>
        setExtras((prev) => (prev.includes(extra) ? prev.filter((x) => x !== extra) : [...prev, extra]));

    const extraSet = new Set(extras);

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setStatus('sending');
        setError('');
        const share = FREEZER_SHARES.find((s) => s.id === shareId) ?? FREEZER_SHARES[0];
        const cutSheet = [
            `Steaks: ${thickness}`,
            `Roasts: ${roasts}`,
            `Ground: ${ground}`,
            `Extras: ${extras.length ? extras.join(', ') : 'none'}`,
            notes ? `Notes: ${notes}` : '',
        ]
            .filter(Boolean)
            .join(' | ');
        try {
            const res = await fetch('/api/custom-cuts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    kind: 'custom_cut',
                    contactName,
                    email,
                    phone,
                    cutName: `${share.name} (freezer beef)`,
                    targetWeight: `${share.hangingLb[0]}-${share.hangingLb[1]} lb hanging`,
                    storeId: 'butcher',
                    notes: cutSheet,
                }),
            });
            if (!res.ok) {
                const data = (await res.json().catch(() => ({}))) as { error?: string };
                setError(data.error || 'Could not send the cut sheet.');
                setStatus('error');
                return;
            }
            setStatus('sent');
        } catch {
            setError('Connection error. Please try again or call the shop.');
            setStatus('error');
        }
    };

    return (
        <section id="cut-sheet" aria-labelledby="cut-sheet-heading" className="section-sm">
            <div className="container">
                <h2 id="cut-sheet-heading" className={styles.h2}>
                    Your cut sheet
                </h2>
                {status === 'sent' ? (
                    <p className={styles.success} role="status">
                        Got it. We will email a written quote with the hanging weight, cutting loss and price per
                        pound. Nothing has been charged.
                    </p>
                ) : (
                    <form onSubmit={handleSubmit} className={styles.form}>
                        <fieldset className={styles.fieldset}>
                            <legend className={styles.legend}>Share</legend>
                            {FREEZER_SHARES.map((s) => (
                                <label key={s.id} className={styles.choice}>
                                    <input
                                        type="radio"
                                        name="share"
                                        value={s.id}
                                        checked={shareId === s.id}
                                        onChange={() => setShareId(s.id)}
                                    />
                                    {s.name}
                                </label>
                            ))}
                        </fieldset>

                        <label className={styles.field}>
                            <span className={styles.label}>Steak thickness</span>
                            <select className={styles.input} value={thickness} onChange={(e) => setThickness(e.target.value)}>
                                {CUT_SHEET_OPTIONS.steakThickness.map((o) => (
                                    <option key={o}>{o}</option>
                                ))}
                            </select>
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Roasts</span>
                            <select className={styles.input} value={roasts} onChange={(e) => setRoasts(e.target.value)}>
                                {CUT_SHEET_OPTIONS.roasts.map((o) => (
                                    <option key={o}>{o}</option>
                                ))}
                            </select>
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Ground beef</span>
                            <select className={styles.input} value={ground} onChange={(e) => setGround(e.target.value)}>
                                {CUT_SHEET_OPTIONS.ground.map((o) => (
                                    <option key={o}>{o}</option>
                                ))}
                            </select>
                        </label>

                        <fieldset className={styles.fieldset}>
                            <legend className={styles.legend}>Also keep</legend>
                            {CUT_SHEET_OPTIONS.extras.map((x) => (
                                <label key={x} className={styles.choice}>
                                    <input type="checkbox" checked={extraSet.has(x)} onChange={() => toggleExtra(x)} />
                                    {x}
                                </label>
                            ))}
                        </fieldset>

                        <label className={styles.field}>
                            <span className={styles.label}>Name</span>
                            <input className={styles.input} required value={contactName} onChange={(e) => setContactName(e.target.value)} autoComplete="name" />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Email</span>
                            <input className={styles.input} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Phone</span>
                            <input className={styles.input} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Anything else</span>
                            <textarea className={styles.input} rows={3} maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} />
                        </label>

                        <p className={styles.note}>
                            This is a request, not a purchase. Before any deposit you get the hanging weight, the
                            estimated cutting loss and the price per pound in writing, and you can cancel within{' '}
                            {CANCELLATION_DAYS} business days for a full refund.
                        </p>
                        {error && (
                            <p className={styles.error} role="alert">
                                {error}
                            </p>
                        )}
                        <button type="submit" className={styles.submit} disabled={status === 'sending'}>
                            {status === 'sending' ? 'Sending…' : 'Send cut sheet'}
                        </button>
                    </form>
                )}
            </div>
        </section>
    );
}
