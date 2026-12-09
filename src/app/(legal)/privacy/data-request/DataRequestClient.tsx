'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import styles from './page.module.css';

interface VerifySummary {
    orderCount: number;
    hasProfile: boolean;
    smsConsentCount: number;
    newsletterCount: number;
}

function formatPhoneInput(raw: string): string {
    const d = raw.replace(/\D/g, '').slice(0, 10);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
    return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

export default function DataRequestClient() {
    const [step, setStep] = useState<'phone' | 'code' | 'verified' | 'deleted'>('phone');
    const [phone, setPhone] = useState('');
    const [code, setCode] = useState('');
    const [devCode, setDevCode] = useState<string | null>(null);
    const [summary, setSummary] = useState<VerifySummary | null>(null);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleteResult, setDeleteResult] = useState<{
        ordersAnonymized: number;
        profilesAnonymized: number;
        consentsRemoved: number;
    } | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    const handleSendCode = async (e: FormEvent) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await fetch('/api/privacy/data-request', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'start', phone }),
            });
            if (!res.ok) {
                const errBody: { error?: string } = await res.json().catch(() => ({}));
                setError(errBody.error || 'Could not send verification text.');
                return;
            }
            const data: { phoneDisplay?: string; devCode?: string } = await res.json();
            setDevCode(data.devCode ?? null);
            setStep('code');
            setNotice(`We texted a 6-digit code to ${data.phoneDisplay || phone}. It expires in 10 minutes.`);
        } catch {
            setError('Network error — please try again.');
        } finally {
            setBusy(false);
        }
    };

    const handleVerifyCode = async (e: FormEvent) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await fetch('/api/privacy/data-request', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'verify', phone, code }),
            });
            if (!res.ok) {
                const errBody: { error?: string } = await res.json().catch(() => ({}));
                setError(errBody.error || 'Invalid verification code.');
                return;
            }
            const data: { summary?: VerifySummary } = await res.json();
            setSummary(data.summary ?? { orderCount: 0, hasProfile: false, smsConsentCount: 0, newsletterCount: 0 });
            setStep('verified');
        } catch {
            setError('Network error — please try again.');
        } finally {
            setBusy(false);
        }
    };

    const handleExport = async () => {
        if (busy) return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await fetch('/api/privacy/data-request', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'export', phone }),
            });
            if (!res.ok) {
                const errBody: { error?: string } = await res.json().catch(() => ({}));
                setError(errBody.error || 'Could not export your data.');
                return;
            }
            const payload = await res.json();
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `hofherr-my-data-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
            setNotice('Your data export (JSON) has been downloaded.');
        } catch {
            setError('Network error while downloading your data.');
        } finally {
            setBusy(false);
        }
    };

    const handleDelete = async () => {
        if (busy || !confirmDelete) return;
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const res = await fetch('/api/privacy/data-request', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'delete', phone, confirm: true }),
            });
            if (!res.ok) {
                const errBody: { error?: string } = await res.json().catch(() => ({}));
                setError(errBody.error || 'Could not delete your personal details.');
                return;
            }
            const data: {
                ordersAnonymized?: number;
                profilesAnonymized?: number;
                consentsRemoved?: number;
            } = await res.json();
            setDeleteResult({
                ordersAnonymized: data.ordersAnonymized ?? 0,
                profilesAnonymized: data.profilesAnonymized ?? 0,
                consentsRemoved: data.consentsRemoved ?? 0,
            });
            setStep('deleted');
        } catch {
            setError('Network error while removing your details.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <section id="data-request" aria-labelledby="data-request-heading" className="section">
            <div className="container">
                <div className={styles.shell}>
                    <div className={styles.card}>
                        <h2 id="data-request-heading" className={styles.heading}>
                            Self-Service Privacy Request
                        </h2>
                        <p className={styles.lead}>
                            We verify every request by texting a 6-digit code to your phone so nobody else can view
                            or delete your records.
                        </p>

                        {error && (
                            <div className={styles.alertError} role="alert">
                                {error}
                            </div>
                        )}
                        {notice && (
                            <div className={styles.alertOk} role="status">
                                {notice}
                            </div>
                        )}

                        {step === 'phone' && (
                            <form onSubmit={handleSendCode} className={styles.form}>
                                <label htmlFor="privacy-phone" className={styles.label}>
                                    Mobile Number Used at Checkout or Counter
                                </label>
                                <input
                                    id="privacy-phone"
                                    type="tel"
                                    inputMode="tel"
                                    autoComplete="tel"
                                    required
                                    value={phone}
                                    onChange={e => setPhone(formatPhoneInput(e.target.value))}
                                    placeholder="(847) 555-0100"
                                    className={styles.input}
                                />
                                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                                    {busy ? 'Sending Code…' : 'Text Me a 6-Digit Code'}
                                </button>
                            </form>
                        )}

                        {step === 'code' && (
                            <form onSubmit={handleVerifyCode} className={styles.form}>
                                <label htmlFor="privacy-code" className={styles.label}>
                                    Enter 6-Digit Code Sent to {phone}
                                </label>
                                <input
                                    id="privacy-code"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    required
                                    maxLength={6}
                                    value={code}
                                    onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                    placeholder="123456"
                                    className={styles.inputCode}
                                />
                                {devCode && (
                                    <p className={styles.devHint}>
                                        Local dev mode code: <strong>{devCode}</strong>
                                    </p>
                                )}
                                <div className={styles.btnRow}>
                                    <button type="submit" className={styles.primaryBtn} disabled={busy || code.length < 6}>
                                        {busy ? 'Verifying…' : 'Verify Code'}
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.secondaryBtn}
                                        onClick={() => {
                                            setStep('phone');
                                            setCode('');
                                            setError('');
                                            setNotice('');
                                        }}
                                    >
                                        Change Number
                                    </button>
                                </div>
                            </form>
                        )}

                        {step === 'verified' && summary && (
                            <div className={styles.verifiedWrap}>
                                <div className={styles.summaryGrid}>
                                    <div className={styles.summaryBox}>
                                        <span className={styles.summaryNum}>{summary.orderCount}</span>
                                        <span className={styles.summaryLabel}>Matched Orders</span>
                                    </div>
                                    <div className={styles.summaryBox}>
                                        <span className={styles.summaryNum}>{summary.hasProfile ? 'Yes' : 'None'}</span>
                                        <span className={styles.summaryLabel}>Account Profile</span>
                                    </div>
                                    <div className={styles.summaryBox}>
                                        <span className={styles.summaryNum}>
                                            {summary.smsConsentCount + summary.newsletterCount}
                                        </span>
                                        <span className={styles.summaryLabel}>Marketing Opt-Ins</span>
                                    </div>
                                </div>

                                <div className={styles.actionCard}>
                                    <h3 className={styles.actionTitle}>1. Download a Copy of Your Data</h3>
                                    <p className={styles.actionDesc}>
                                        Downloads a JSON file with your profile details, order history, and any
                                        recorded marketing opt-ins.
                                    </p>
                                    <button
                                        type="button"
                                        className={styles.primaryBtn}
                                        onClick={() => void handleExport()}
                                        disabled={busy}
                                    >
                                        {busy ? 'Preparing Download…' : 'Download My Data (JSON)'}
                                    </button>
                                </div>

                                <div className={styles.dangerCard}>
                                    <h3 className={styles.actionTitle}>2. Remove My Name, Phone &amp; Email</h3>
                                    <p className={styles.actionDesc}>
                                        Permanently removes your name, phone number, email, address, and marketing
                                        opt-ins from our database. Itemized sale amounts, weights, and Illinois sales
                                        tax figures stay anonymized as required for tax records.
                                    </p>
                                    <label className={styles.confirmRow}>
                                        <input
                                            type="checkbox"
                                            checked={confirmDelete}
                                            onChange={e => setConfirmDelete(e.target.checked)}
                                            className={styles.confirmBox}
                                        />
                                        <span>
                                            I understand this permanently removes my personal contact details and
                                            cannot be undone.
                                        </span>
                                    </label>
                                    <button
                                        type="button"
                                        className={styles.dangerBtn}
                                        onClick={() => void handleDelete()}
                                        disabled={busy || !confirmDelete}
                                    >
                                        {busy ? 'Removing Details…' : 'Delete My Personal Info'}
                                    </button>
                                </div>
                            </div>
                        )}

                        {step === 'deleted' && deleteResult && (
                            <div className={styles.doneBox} role="status">
                                <h3 className={styles.actionTitle}>Your Personal Information Has Been Removed</h3>
                                <p className={styles.actionDesc}>
                                    Anonymized <strong>{deleteResult.ordersAnonymized}</strong> order record(s) (sales
                                    tax figures preserved anonymously), cleared{' '}
                                    <strong>{deleteResult.profilesAnonymized}</strong> account profile(s), and removed{' '}
                                    <strong>{deleteResult.consentsRemoved}</strong> marketing opt-in(s).
                                </p>
                                <Link href="/privacy" className={styles.secondaryBtn}>
                                    Back to Privacy Policy
                                </Link>
                            </div>
                        )}

                        <p className={styles.footNote}>
                            Prefer help from a person? Email{' '}
                            <a href="mailto:info@hofherrmeatco.com?subject=Privacy%20Request">
                                info@hofherrmeatco.com
                            </a>{' '}
                            or call (847) 441-MEAT. See our <Link href="/privacy">Privacy Policy</Link>.
                        </p>
                    </div>
                </div>
            </div>
        </section>
    );
}
