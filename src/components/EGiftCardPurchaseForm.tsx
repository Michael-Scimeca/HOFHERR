'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import styles from './EGiftCardPurchaseForm.module.css';

const PRESET_AMOUNTS = [
    { value: 50, label: 'Quick Gift' },
    { value: 100, label: 'Steak Night' },
    { value: 150, label: 'Most Popular' },
    { value: 250, label: 'Holiday Feast' },
] as const;

interface IssuedGiftCard {
    code: string;
    balanceFormatted: string;
    recipientName: string;
    recipientEmail: string;
}

export default function EGiftCardPurchaseForm() {
    const [amount, setAmount] = useState<number>(100);
    const [customAmount, setCustomAmount] = useState('');
    const [recipientName, setRecipientName] = useState('');
    const [recipientEmail, setRecipientEmail] = useState('');
    const [senderName, setSenderName] = useState('');
    const [senderEmail, setSenderEmail] = useState('');
    const [personalMessage, setPersonalMessage] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [issuedCard, setIssuedCard] = useState<IssuedGiftCard | null>(null);
    const [verifying, setVerifying] = useState(false);
    const [copied, setCopied] = useState(false);

    // On return from Stripe Checkout (?purchased=1&session_id=cs_...), verify & display issued code
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const sessionId = params.get('session_id');
        if (params.get('purchased') !== '1' || !sessionId || !sessionId.startsWith('cs_')) return;

        let cancelled = false;
        const verify = async () => {
            setVerifying(true);
            try {
                const res = await fetch(`/api/gift-cards/verify?session_id=${encodeURIComponent(sessionId)}`);
                if (!res.ok) {
                    const errData = (await res.json().catch(() => ({}))) as { error?: string };
                    if (!cancelled) setError(errData.error || 'Could not confirm your gift card payment.');
                    return;
                }
                const data = (await res.json()) as {
                    issued?: boolean;
                    code?: string;
                    balanceFormatted?: string;
                    recipientName?: string;
                    recipientEmail?: string;
                };
                if (!cancelled && data.issued && data.code) {
                    setIssuedCard({
                        code: data.code,
                        balanceFormatted: data.balanceFormatted || '',
                        recipientName: data.recipientName || 'Friend',
                        recipientEmail: data.recipientEmail || '',
                    });
                }
            } catch {
                if (!cancelled) setError('Network error confirming gift card.');
            } finally {
                if (!cancelled) setVerifying(false);
            }
        };
        void verify();
        return () => {
            cancelled = true;
        };
    }, []);

    const effectiveAmount = customAmount.trim() ? Number.parseFloat(customAmount) : amount;

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        setError('');

        if (!Number.isFinite(effectiveAmount) || effectiveAmount < 25 || effectiveAmount > 1000) {
            setError('Choose a gift card amount between $25 and $1,000.');
            return;
        }
        if (!recipientEmail.trim()) {
            setError('Please enter the recipient’s email address.');
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch('/api/gift-cards/checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    amountDollars: effectiveAmount,
                    recipientName: recipientName.trim(),
                    recipientEmail: recipientEmail.trim(),
                    senderName: senderName.trim(),
                    senderEmail: senderEmail.trim(),
                    personalMessage: personalMessage.trim(),
                }),
            });
            if (!res.ok) {
                const errData = (await res.json().catch(() => ({}))) as { error?: string };
                setError(errData.error || 'Unable to start gift card checkout.');
                return;
            }
            const data = (await res.json()) as { url?: string };
            if (data.url) {
                window.location.href = data.url;
            } else {
                setError('Stripe did not return a checkout link.');
            }
        } catch {
            setError('Connection error — please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleCopyCode = async () => {
        if (!issuedCard?.code) return;
        try {
            await navigator.clipboard.writeText(issuedCard.code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2500);
        } catch {
            // ignore clipboard errors
        }
    };

    if (verifying) {
        return (
            <div className={styles.issuedCard}>
                <span className={styles.issuedKicker}>Issuing Your Digital eGift Card…</span>
                <p className={styles.issuedMeta}>Confirming payment with Stripe and sending the gift card email.</p>
            </div>
        );
    }

    if (issuedCard) {
        return (
            <div className={styles.issuedCard} role="status">
                <span className={styles.issuedKicker}>✓ Digital eGift Card Issued &amp; Emailed</span>
                <div className={styles.issuedCodeBox}>
                    <span className={styles.issuedCode}>{issuedCard.code}</span>
                    <button type="button" className={styles.copyBtn} onClick={handleCopyCode}>
                        {copied ? 'Copied ✓' : 'Copy Code'}
                    </button>
                </div>
                <p className={styles.issuedMeta}>
                    <strong>{issuedCard.balanceFormatted}</strong> sent to <strong>{issuedCard.recipientName}</strong>{' '}
                    ({issuedCard.recipientEmail}). Redeemable immediately online at checkout or at both Hofherr counters
                    — never expires.
                </p>
                <Link href="/online-orders" className="btn btn-primary">
                    Redeem at Online Shop →
                </Link>
            </div>
        );
    }

    return (
        <form onSubmit={handleSubmit} className={styles.formWrap}>
            <div className={styles.denomGrid} role="group" aria-label="Choose gift card amount">
                {PRESET_AMOUNTS.map(preset => {
                    const active = !customAmount.trim() && amount === preset.value;
                    return (
                        <button
                            key={preset.value}
                            type="button"
                            className={`${styles.denomBtn} ${active ? styles.denomBtnActive : ''}`}
                            aria-pressed={active}
                            onClick={() => {
                                setAmount(preset.value);
                                setCustomAmount('');
                            }}
                        >
                            <span className={styles.denomAmount}>${preset.value}</span>
                            <span className={styles.denomSub}>{preset.label}</span>
                        </button>
                    );
                })}
            </div>

            <label className={styles.field}>
                <span className={styles.label}>Or Custom Amount ($25 – $1,000)</span>
                <input
                    type="number"
                    min="25"
                    max="1000"
                    step="1"
                    className={styles.input}
                    placeholder="Enter custom dollar amount…"
                    value={customAmount}
                    onChange={e => setCustomAmount(e.target.value)}
                />
            </label>

            <div className={styles.fieldGrid}>
                <label className={styles.field}>
                    <span className={styles.label}>Recipient Name</span>
                    <input
                        type="text"
                        className={styles.input}
                        placeholder="Who is this for?"
                        value={recipientName}
                        onChange={e => setRecipientName(e.target.value)}
                    />
                </label>
                <label className={styles.field}>
                    <span className={styles.label}>Recipient Email *</span>
                    <input
                        type="email"
                        required
                        className={styles.input}
                        placeholder="recipient@example.com"
                        value={recipientEmail}
                        onChange={e => setRecipientEmail(e.target.value)}
                    />
                </label>
                <label className={styles.field}>
                    <span className={styles.label}>Your Name</span>
                    <input
                        type="text"
                        className={styles.input}
                        placeholder="From…"
                        value={senderName}
                        onChange={e => setSenderName(e.target.value)}
                    />
                </label>
                <label className={styles.field}>
                    <span className={styles.label}>Your Email (for receipt)</span>
                    <input
                        type="email"
                        className={styles.input}
                        placeholder="you@example.com"
                        value={senderEmail}
                        onChange={e => setSenderEmail(e.target.value)}
                    />
                </label>
            </div>

            <label className={styles.field}>
                <span className={styles.label}>Personal Message (Optional)</span>
                <textarea
                    rows={2}
                    maxLength={260}
                    className={styles.textarea}
                    placeholder="Happy Holidays — steaks are on us!"
                    value={personalMessage}
                    onChange={e => setPersonalMessage(e.target.value)}
                />
            </label>

            {error && (
                <div className={styles.errorBox} role="alert">
                    {error}
                </div>
            )}

            <button type="submit" className={styles.submitBtn} disabled={submitting}>
                {submitting
                    ? 'Opening Stripe Checkout…'
                    : `Buy $${Number.isFinite(effectiveAmount) ? effectiveAmount.toFixed(0) : amount} Instant eGift Card →`}
            </button>

            <p className={styles.legalNote}>
                Zero fees · Never expires (IL 815 ILCS 505/2SS) · Redeemable immediately online &amp; in-store
            </p>
        </form>
    );
}

