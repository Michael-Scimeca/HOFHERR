'use client';

import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import styles from './signup.module.css';

type Step = 'details' | 'verify' | 'done';

export default function StaffSignupClient() {
    const searchParams = useSearchParams();
    const inviteToken = searchParams.get('invite') || '';

    const [step, setStep] = useState<Step>('details');
    const [name, setName] = useState('');
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [role, setRole] = useState<'butcher' | 'cashier'>('butcher');
    const [store, setStore] = useState<'all' | 'butcher' | 'depot'>('all');
    const [managerPin, setManagerPin] = useState('');

    const [verificationId, setVerificationId] = useState('');
    const [maskedEmail, setMaskedEmail] = useState('');
    const [maskedPhone, setMaskedPhone] = useState('');
    const [emailCode, setEmailCode] = useState('');
    const [smsCode, setSmsCode] = useState('');

    const [createdAccount, setCreatedAccount] = useState<{
        username: string;
        email: string;
        role: string;
        pinEmailed: boolean;
        smsConfirmed: boolean;
    } | null>(null);

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleNameChange = (val: string) => {
        setName(val);
        if (!username) {
            const suggested = (val.trim().split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z0-9._-]/g, '');
            if (suggested.length >= 2) {
                setUsername(suggested);
            }
        }
    };

    const handleStartSignup = async (e: FormEvent) => {
        e.preventDefault();
        if (busy) return;
        setError(null);
        setBusy(true);
        try {
            const res = await fetch('/api/admin/staff-signup/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: name.trim(),
                    username: username.trim(),
                    email: email.trim(),
                    phone: phone.trim(),
                    role,
                    store,
                    ...(inviteToken ? { inviteToken } : { managerPin: managerPin.trim() }),
                }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setError(errData.error || 'Could not start verification. Please check your entries.');
                return;
            }
            const data: {
                verificationId?: string;
                maskedEmail?: string;
                maskedPhone?: string;
            } = await res.json().catch(() => ({}));
            if (!data.verificationId) {
                setError('Verification session could not be created.');
                return;
            }
            setVerificationId(data.verificationId);
            setMaskedEmail(data.maskedEmail || email);
            setMaskedPhone(data.maskedPhone || phone);
            setStep('verify');
        } catch {
            setError('Could not reach the server. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    const handleVerifyCodes = async (e: FormEvent) => {
        e.preventDefault();
        if (busy) return;
        setError(null);
        setBusy(true);
        try {
            const res = await fetch('/api/admin/staff-signup/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    verificationId,
                    emailCode: emailCode.replace(/\D/g, ''),
                    smsCode: smsCode.replace(/\D/g, ''),
                }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setError(errData.error || 'Verification failed. Double-check both 6-digit codes.');
                return;
            }
            const data: {
                username?: string;
                email?: string;
                role?: string;
                pinEmailed?: boolean;
                smsConfirmed?: boolean;
            } = await res.json().catch(() => ({}));
            setCreatedAccount({
                username: data.username || username,
                email: data.email || email,
                role: data.role || role,
                pinEmailed: Boolean(data.pinEmailed),
                smsConfirmed: Boolean(data.smsConfirmed),
            });
            setStep('done');
        } catch {
            setError('Could not reach the server. Please try again.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <main className={styles.pageWrap}>
            <div className={styles.backdropLayer} aria-hidden="true">
                <Image
                    src="/assets/identity/hofherr-wrapping-paper-print-hd.jpg"
                    alt=""
                    fill
                    sizes="100vw"
                    className={styles.backdropImg}
                    priority
                />
                <div className={styles.backdropVignette} />
            </div>

            <div className={styles.card}>
                <div className={styles.topBar} aria-hidden="true" />
                <div className={styles.cardBody}>
                    <header className={styles.header}>
                        <img src="/assets/logo.svg" alt="Hofherr Meat Co." className={styles.logo} />
                        <h1 className={styles.title}>Employee Sign-Up</h1>
                        <p className={styles.subtitle}>
                            Verify your email and mobile number to create your Hofherr staff profile and receive your private counter PIN by email.
                        </p>
                    </header>

                    <div className={styles.stepBar} aria-label="Sign-up progress">
                        <div
                            className={`${styles.stepItem} ${
                                step === 'details' ? styles.stepItemActive : styles.stepItemDone
                            }`}
                        >
                            1. Staff Info
                        </div>
                        <div
                            className={`${styles.stepItem} ${
                                step === 'verify'
                                    ? styles.stepItemActive
                                    : step === 'done'
                                      ? styles.stepItemDone
                                      : ''
                            }`}
                        >
                            2. Email &amp; SMS
                        </div>
                        <div
                            className={`${styles.stepItem} ${
                                step === 'done' ? styles.stepItemDone : ''
                            }`}
                        >
                            3. PIN Emailed
                        </div>
                    </div>

                    {error && (
                        <div className={styles.errorBox} role="alert">
                            {error}
                        </div>
                    )}

                    {step === 'details' && (
                        <form className={styles.form} onSubmit={handleStartSignup}>
                            {inviteToken && (
                                <div className={styles.inviteNotice}>
                                    ✓ Manager invite link detected — no manager PIN needed.
                                </div>
                            )}

                            <div className={styles.twoCol}>
                                <div className={styles.field}>
                                    <label htmlFor="emp-name" className={styles.label}>
                                        Full Name
                                    </label>
                                    <input
                                        id="emp-name"
                                        type="text"
                                        className={styles.input}
                                        placeholder="Marcus Bell"
                                        value={name}
                                        onChange={e => handleNameChange(e.target.value)}
                                        required
                                    />
                                </div>
                                <div className={styles.field}>
                                    <label htmlFor="emp-username" className={styles.label}>
                                        Staff Username
                                    </label>
                                    <input
                                        id="emp-username"
                                        type="text"
                                        className={styles.input}
                                        placeholder="marcus"
                                        value={username}
                                        onChange={e =>
                                            setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
                                        }
                                        required
                                    />
                                </div>
                            </div>

                            <div className={styles.field}>
                                <label htmlFor="emp-email" className={styles.label}>
                                    Email Address
                                </label>
                                <input
                                    id="emp-email"
                                    type="email"
                                    className={styles.input}
                                    placeholder="marcus@hofherrmeats.com"
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    required
                                />
                                <span className={styles.hint}>
                                    We&apos;ll send your verification code here and email your private counter PIN once confirmed.
                                </span>
                            </div>

                            <div className={styles.field}>
                                <label htmlFor="emp-phone" className={styles.label}>
                                    Mobile Phone Number
                                </label>
                                <input
                                    id="emp-phone"
                                    type="tel"
                                    className={styles.input}
                                    placeholder="(847) 555-0199"
                                    value={phone}
                                    onChange={e => setPhone(e.target.value)}
                                    required
                                />
                                <span className={styles.hint}>
                                    Used to send your 6-digit SMS confirmation code.
                                </span>
                            </div>

                            <div className={styles.twoCol}>
                                <div className={styles.field}>
                                    <label htmlFor="emp-role" className={styles.label}>
                                        Counter Role
                                    </label>
                                    <select
                                        id="emp-role"
                                        className={styles.select}
                                        value={role}
                                        onChange={e => setRole(e.target.value === 'cashier' ? 'cashier' : 'butcher')}
                                    >
                                        <option value="butcher">Butcher</option>
                                        <option value="cashier">Cashier</option>
                                    </select>
                                </div>
                                <div className={styles.field}>
                                    <label htmlFor="emp-store" className={styles.label}>
                                        Primary Location
                                    </label>
                                    <select
                                        id="emp-store"
                                        className={styles.select}
                                        value={store}
                                        onChange={e =>
                                            setStore(
                                                e.target.value === 'butcher' || e.target.value === 'depot'
                                                    ? e.target.value
                                                    : 'all'
                                            )
                                        }
                                    >
                                        <option value="all">Both Locations</option>
                                        <option value="butcher">The Butcher Shop (Northfield)</option>
                                        <option value="depot">The Depot (Winnetka)</option>
                                    </select>
                                </div>
                            </div>

                            {!inviteToken && (
                                <div className={styles.field}>
                                    <label htmlFor="emp-mgr-pin" className={styles.label}>
                                        Owner / Manager Approval PIN
                                    </label>
                                    <input
                                        id="emp-mgr-pin"
                                        type="password"
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        maxLength={6}
                                        className={styles.input}
                                        placeholder="Ask Sean or your shift manager"
                                        value={managerPin}
                                        onChange={e => setManagerPin(e.target.value.replace(/\D/g, ''))}
                                        required
                                    />
                                </div>
                            )}

                            <button type="submit" className={styles.primaryBtn} disabled={busy}>
                                {busy ? 'Sending Email & SMS Codes…' : 'Send Email & Text Verification Codes'}
                            </button>
                        </form>
                    )}

                    {step === 'verify' && (
                        <form className={styles.form} onSubmit={handleVerifyCodes}>
                            <div className={styles.infoBox}>
                                We sent a 6-digit code to <strong>{maskedEmail}</strong> and a separate 6-digit text message code to <strong>{maskedPhone}</strong>. Enter both below to activate your staff account and receive your counter PIN.
                            </div>

                            <div className={styles.field}>
                                <label htmlFor="verify-email-code" className={styles.label}>
                                    6-Digit Email Code
                                </label>
                                <input
                                    id="verify-email-code"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    maxLength={6}
                                    className={`${styles.input} ${styles.codeInput}`}
                                    placeholder="000000"
                                    value={emailCode}
                                    onChange={e => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                    required
                                />
                            </div>

                            <div className={styles.field}>
                                <label htmlFor="verify-sms-code" className={styles.label}>
                                    6-Digit Text Message (SMS) Code
                                </label>
                                <input
                                    id="verify-sms-code"
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    maxLength={6}
                                    className={`${styles.input} ${styles.codeInput}`}
                                    placeholder="000000"
                                    value={smsCode}
                                    onChange={e => setSmsCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                    required
                                />
                            </div>

                            <button
                                type="submit"
                                className={styles.primaryBtn}
                                disabled={busy || emailCode.length !== 6 || smsCode.length !== 6}
                            >
                                {busy ? 'Creating Account & Emailing PIN…' : 'Confirm & Email My Staff PIN'}
                            </button>

                            <button
                                type="button"
                                className={styles.secondaryBtn}
                                disabled={busy}
                                onClick={() => {
                                    setError(null);
                                    setEmailCode('');
                                    setSmsCode('');
                                    setStep('details');
                                }}
                            >
                                ← Edit Email / Phone or Resend Codes
                            </button>
                        </form>
                    )}

                    {step === 'done' && createdAccount && (
                        <div className={styles.doneBox} role="status">
                            <h2 className={styles.doneTitle}>✓ Staff Account Created!</h2>
                            <p className={styles.doneText}>
                                Your username is <strong>@{createdAccount.username}</strong> ({createdAccount.role}).
                                <br />
                                We&apos;ve emailed your private 4-digit counter PIN to <strong>{createdAccount.email}</strong>
                                {createdAccount.smsConfirmed ? ' and sent a confirmation text to your phone.' : '.'}
                            </p>
                            <Link href="/admin/login" className={styles.primaryBtn}>
                                Go to Admin Counter Login →
                            </Link>
                        </div>
                    )}

                    <footer className={styles.footer}>
                        <Link href="/admin/login" className={styles.link}>
                            ← Staff Login
                        </Link>
                        <Link href="/" className={styles.link}>
                            Back to Website
                        </Link>
                    </footer>
                </div>
            </div>
        </main>
    );
}
