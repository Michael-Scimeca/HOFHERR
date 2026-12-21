'use client';

import { useState } from 'react';
import {
    ALERT_TOPICS,
    EMAIL_MARKETING_CONSENT_TEXT,
    SMS_MARKETING_CONSENT_TEXT,
    type AlertTopicId,
} from '@/lib/smsConsent';
import styles from './DropAlertsSignup.module.css';

/**
 * Owned "drop list": Italian beef drops and holiday alerts by text and/or email.
 * Each channel has its own UNCHECKED consent box (TCPA / CAN-SPAM); only consented channels are sent.
 */
export default function DropAlertsSignup({
    source = 'website-drop-alerts',
    defaultTopics = [],
}: {
    source?: string;
    defaultTopics?: AlertTopicId[];
}) {
    const [topics, setTopics] = useState<AlertTopicId[]>(defaultTopics);
    const [phone, setPhone] = useState('');
    const [smsConsent, setSmsConsent] = useState(false);
    const [email, setEmail] = useState('');
    const [emailConsent, setEmailConsent] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [done, setDone] = useState<string[] | null>(null);

    const toggleTopic = (id: AlertTopicId) =>
        setTopics((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));

    async function post(url: string, body: Record<string, unknown>): Promise<string | null> {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        if (!res.ok) {
            const errData: { error?: string } = await res.json().catch(() => ({}));
            return errData.error || 'Something went wrong. Please try again.';
        }
        const data: { success?: boolean; error?: string } = await res.json().catch(() => ({}));
        if (!data.success) return data.error || 'Something went wrong. Please try again.';
        return null;
    }

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        if (topics.length === 0) {
            setError('Pick at least one alert.');
            return;
        }
        const wantsSms = phone.trim() !== '' && smsConsent;
        const wantsEmail = email.trim() !== '' && emailConsent;
        if (phone.trim() && !smsConsent) {
            setError('Check the text-message box to get texts, or clear the phone number.');
            return;
        }
        if (email.trim() && !emailConsent) {
            setError('Check the email box to get emails, or clear the email address.');
            return;
        }
        if (!wantsSms && !wantsEmail) {
            setError('Add a mobile number or an email address.');
            return;
        }
        setError('');
        setLoading(true);
        try {
            const joined: string[] = [];
            if (wantsSms) {
                const err = await post('/api/sms-signup', { phone: phone.trim(), consent: true, topics, source });
                if (err) {
                    setError(err);
                    return;
                }
                joined.push('text');
            }
            if (wantsEmail) {
                const err = await post('/api/newsletter-signup', { email: email.trim(), consent: true, topics, source });
                if (err) {
                    setError(err);
                    return;
                }
                joined.push('email');
            }
            setDone(joined);
        } catch {
            setError('Network error. Please try again.');
        } finally {
            setLoading(false);
        }
    }

    if (done) {
        return (
            <p className={styles.success} role="status">
                You&apos;re on the list. We&apos;ll {done.join(' and ')} you when{' '}
                {topics.includes('italian-beef') ? 'the Italian beef is up' : 'something you picked is ready'}.
            </p>
        );
    }

    return (
        <form onSubmit={handleSubmit} className={styles.form} noValidate>
            <fieldset className={styles.topics}>
                <legend className={styles.legend}>Tell me about</legend>
                {ALERT_TOPICS.map((t) => (
                    <label key={t.id} className={styles.topic}>
                        <input
                            type="checkbox"
                            checked={topics.includes(t.id)}
                            onChange={() => toggleTopic(t.id)}
                            className={styles.box}
                        />
                        <span>{t.label}</span>
                    </label>
                ))}
            </fieldset>

            <div className={styles.channel}>
                <input
                    type="tel"
                    inputMode="tel"
                    placeholder="Mobile number"
                    aria-label="Mobile number"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={styles.input}
                />
                <label className={styles.consent}>
                    <input
                        type="checkbox"
                        checked={smsConsent}
                        onChange={(e) => setSmsConsent(e.target.checked)}
                        className={styles.box}
                    />
                    <span>{SMS_MARKETING_CONSENT_TEXT}</span>
                </label>
            </div>

            <div className={styles.channel}>
                <input
                    type="email"
                    placeholder="Email address"
                    aria-label="Email address"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={styles.input}
                />
                <label className={styles.consent}>
                    <input
                        type="checkbox"
                        checked={emailConsent}
                        onChange={(e) => setEmailConsent(e.target.checked)}
                        className={styles.box}
                    />
                    <span>{EMAIL_MARKETING_CONSENT_TEXT}</span>
                </label>
            </div>

            {error && (
                <p className={styles.error} role="alert">
                    {error}
                </p>
            )}
            <button type="submit" className={`btn btn-primary ${styles.submit}`} disabled={loading}>
                {loading ? 'Signing you up…' : 'Get drop alerts'}
            </button>
        </form>
    );
}
