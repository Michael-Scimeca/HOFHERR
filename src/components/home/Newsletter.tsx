'use client';

import { useState } from 'react';
import ActionButton from '@/components/ActionButton';
import { EMAIL_MARKETING_CONSENT_TEXT } from '@/lib/smsConsent';
import styles from './Newsletter.module.css';

export default function Newsletter() {
    const [emailName, setEmailName] = useState('');
    const [email, setEmail] = useState('');
    const [consent, setConsent] = useState(false);
    const [emailStatus, setEmailStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
    const [emailError, setEmailError] = useState('');

    const handleEmail = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim()) return;
        if (!consent) {
            setEmailError('Please check the box to agree to receive promotional emails.');
            setEmailStatus('error');
            return;
        }
        setEmailStatus('loading');
        setEmailError('');
        try {
            const res = await fetch('/api/newsletter-signup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: email.trim(),
                    name: emailName.trim(),
                    consent: true,
                    source: 'homepage-newsletter-banner',
                }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setEmailError(errData.error || 'Something went wrong.');
                setEmailStatus('error');
                return;
            }
            const data: { success?: boolean; error?: string } = await res.json().catch(() => ({}));
            if (!data.success) {
                setEmailError(data.error || 'Something went wrong.');
                setEmailStatus('error');
            } else {
                setEmailStatus('success');
            }
        } catch {
            setEmailError('Network error — please try again.');
            setEmailStatus('error');
        }
    };

    return (
        <section
            id="newsletter"
            aria-labelledby="newsletter-heading"
            className={`section ${styles.section}`}
        >
            <div className={`container ${styles.inner}`}>
                <div className={styles.header}>
                    <h2 id="newsletter-heading" className={styles.title}>
                        Get Specials <em>Before</em> Anyone Else
                    </h2>
                    <p className={styles.sub}>
                        Weekly picks, limited-time deals, holiday pre-order alerts, and seasonal specials
                        — delivered straight to your inbox.
                    </p>
                </div>

                {emailStatus === 'success' ? (
                    <div className={styles.success} role="status">
                        <h3 className={styles.successTitle}>You&apos;re in!</h3>
                        <p className={styles.successCopy}>
                            Check your inbox for a welcome email from Sean. First picks go out this Friday.
                        </p>
                    </div>
                ) : (
                    <form onSubmit={handleEmail} className={styles.form}>
                        <div className={styles.formRow}>
                            <input
                                type="text"
                                placeholder="Your first name"
                                aria-label="First name"
                                value={emailName}
                                onChange={(e) => setEmailName(e.target.value)}
                                className={`${styles.input} ${styles.inputName}`}
                                autoComplete="given-name"
                            />
                            <input
                                type="email"
                                placeholder="Your email address"
                                aria-label="Email address"
                                value={email}
                                onChange={(e) => {
                                    setEmail(e.target.value);
                                    if (emailStatus === 'error') {
                                        setEmailStatus('idle');
                                        setEmailError('');
                                    }
                                }}
                                required
                                className={`${styles.input} ${styles.inputEmail}`}
                                autoComplete="email"
                            />
                            <ActionButton
                                type="submit"
                                variant="primary"
                                fire
                                className={styles.submitHit}
                                innerClassName={styles.submitBtn}
                                disabled={emailStatus === 'loading'}
                            >
                                <span>
                                    {emailStatus === 'loading' ? 'Subscribing…' : 'Get Weekly Specials'}
                                </span>
                            </ActionButton>
                        </div>

                        <label className={styles.consentLabel}>
                            <input
                                type="checkbox"
                                checked={consent}
                                onChange={(e) => {
                                    setConsent(e.target.checked);
                                    if (emailStatus === 'error') {
                                        setEmailStatus('idle');
                                        setEmailError('');
                                    }
                                }}
                                className={styles.consentBox}
                            />
                            <span>{EMAIL_MARKETING_CONSENT_TEXT}</span>
                        </label>

                        {emailStatus === 'error' && (
                            <p className={styles.errorMsg} role="alert">
                                {emailError}
                            </p>
                        )}

                        <p className={styles.note}>
                            Join your North Shore neighbors · No spam · Unsubscribe anytime · Sent every Friday.
                        </p>
                    </form>
                )}
            </div>
        </section>
    );
}
