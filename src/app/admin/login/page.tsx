'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { useSession, signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { usePageTransition } from '@/components/PageTransition';
import styles from './login.module.css';

const IS_DEV_BUILD = process.env.NODE_ENV !== 'production';
const noopSubscribe = () => () => {};

/** God Mode is offered on local dev and Netlify staging previews, never on hofherrmeatco.com. */
function readGodModeAvailable(): boolean {
    const host = window.location.hostname.toLowerCase();
    if (host.includes('hofherrmeatco.com')) return false;
    return IS_DEV_BUILD || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.netlify.app');
}

export default function AdminLoginPage() {
    const { status } = useSession();
    const godModeAvailable = useSyncExternalStore(noopSubscribe, readGodModeAvailable, () => IS_DEV_BUILD);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [forgotMode, setForgotMode] = useState(false);
    const [forgotSuccess, setForgotSuccess] = useState(false);

    const router = useRouter();
    const { navigateTo } = usePageTransition();
    const callbackUrl = '/admin-dashboard/admin';

    if (status === 'loading') {
        return <div className="route-loading" aria-busy="true" />;
    }

    const handleGodMode = async () => {
        setError('');
        setLoading(true);
        try {
            const params = new URLSearchParams(window.location.search);
            const rawTarget = params.get('callbackUrl');
            const targetUrl = rawTarget && rawTarget.startsWith('/') && !rawTarget.startsWith('//')
                ? rawTarget
                : callbackUrl;
            document.cookie = 'hofherr_god_mode=true; path=/; max-age=86400; SameSite=Lax';
            const result = await signIn('credentials', {
                email: 'godmode@hofherrmeats.com',
                password: 'hofherr-dev-god-mode',
                redirect: false,
                callbackUrl: targetUrl,
            });
            if (result?.error) {
                setError('Could not activate God Mode.');
            } else {
                router.refresh();
                navigateTo(targetUrl);
            }
        } catch {
            setError('Failed to activate God Mode.');
        } finally {
            setLoading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            const result = await signIn('credentials', { email, password, redirect: false, callbackUrl });
            if (result?.error) {
                setError('Invalid email or password. Please try again.');
            } else {
                router.refresh();
                navigateTo(callbackUrl);
            }
        } catch {
            setError('An unexpected error occurred. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleForgot = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setForgotSuccess(false);
        if (!email) {
            setError('Please enter your email address first.');
            return;
        }
        setLoading(true);
        try {
            const res = await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || 'Failed to send reset link.');
            } else {
                setForgotSuccess(true);
            }
        } catch {
            setError('An unexpected error occurred. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className={styles.loginContainer}>
            {/* ── Full-bleed Butcher Wrapping Paper Backdrop ── */}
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

            {/* ── Centered Floating Obsidian Vault Modal ── */}
            <div className={styles.formPanel}>
                <div className={styles.loginCard}>
                    <div className={styles.vaultTopBar} aria-hidden="true" />
                    <div className={styles.cardInner}>
                        <div className={styles.header}>
                            <div className={styles.wordmark}>
                                <img src="/assets/logo.svg" alt="Hofherr Meat Co." />
                            </div>
                            <h1 className={styles.subtitle}>Admin Console Access</h1>
                        </div>

                    {error && <div className={styles.error}>{error}</div>}

                    {forgotMode ? (
                        forgotSuccess ? (
                            <div className={styles.successWrap}>
                                <h3 className={styles.successTitle}>Check Your Email</h3>
                                <p className={styles.successText}>
                                    If an account exists for {email}, we&apos;ve sent a password reset link.
                                    <br />
                                    Please check your inbox and spam folder.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setForgotMode(false);
                                        setForgotSuccess(false);
                                    }}
                                    className={styles.forgotLink}
                                >
                                    Back to Login
                                </button>
                            </div>
                        ) : (
                            <form className={styles.form} onSubmit={handleForgot}>
                                <p className={styles.successText}>
                                    Enter your email and we&apos;ll send a secure reset link.
                                </p>
                                <div className={styles.inputGroup}>
                                    <label htmlFor="forgot-email" className={styles.label}>
                                        Email Address
                                    </label>
                                    <input
                                        id="forgot-email"
                                        type="email"
                                        name="email"
                                        autoComplete="email"
                                        className={styles.input}
                                        placeholder="admin@hofherrmeats.com"
                                        value={email}
                                        onChange={e => setEmail(e.target.value)}
                                        required
                                    />
                                </div>
                                <button type="submit" className={styles.button} disabled={loading}>
                                    {loading ? 'Sending…' : 'Send Reset Link'}
                                </button>
                                <div className={styles.centerRow}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setForgotMode(false);
                                            setError('');
                                        }}
                                        className={styles.forgotLink}
                                    >
                                        Back to Login
                                    </button>
                                </div>
                            </form>
                        )
                    ) : (
                        <form className={styles.form} onSubmit={handleSubmit}>
                            <div className={styles.inputGroup}>
                                <label htmlFor="login-email" className={styles.label}>
                                    Staff Username or Admin Email
                                </label>
                                <input
                                    id="login-email"
                                    type="text"
                                    name="email"
                                    autoComplete="username"
                                    className={styles.input}
                                    placeholder="e.g. butcher, sean, or admin@hofherrmeats.com"
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    required
                                />
                            </div>

                            <div className={styles.inputGroup}>
                                <div className={styles.labelRow}>
                                    <label htmlFor="login-password" className={styles.label}>
                                        Staff PIN (4–6 digits) or Password
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setForgotMode(true);
                                            setError('');
                                        }}
                                        className={styles.forgotLink}
                                    >
                                        Forgot password?
                                    </button>
                                </div>
                                <input
                                    id="login-password"
                                    type="password"
                                    name="password"
                                    autoComplete="current-password"
                                    className={styles.input}
                                    placeholder="4–6 digit PIN or password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    required
                                />
                            </div>

                            <button type="submit" className={styles.button} disabled={loading}>
                                {loading ? 'Authenticating…' : 'Sign In to Dashboard'}
                            </button>

                            {godModeAvailable && (
                                <button
                                    type="button"
                                    className={styles.godModeBtn}
                                    onClick={handleGodMode}
                                    disabled={loading}
                                >
                                    ⚡ Enter God Mode (No Login)
                                </button>
                            )}
                        </form>
                    )}

                    <div className={styles.footer}>
                        <Link href="/admin/signup" className={styles.backLink}>
                            New employee? Sign up →
                        </Link>
                        <Link href="/" className={styles.backLink}>
                            ← Back to Website
                        </Link>
                    </div>
                    </div>
                </div>
            </div>
        </main>
    );
}
