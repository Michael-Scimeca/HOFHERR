'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { getProviders, signIn, useSession } from 'next-auth/react';
import { usePageTransition } from '@/components/PageTransition';
import BurnModalShell from '@/components/BurnModalShell';
import { lockScroll } from '@/lib/scrollLock';
import { formatPhoneDashes } from '@/lib/phone';
import styles from './AuthModal.module.css';

/* ─────────────────────────────────────────────────────────────────────────
   Site-wide sign in / sign up modal.

   Opens over whatever page you are on (no navigation, no page transition) when
   something calls openAuthModal('login' | 'register'), e.g. the navbar's
   Sign In / Sign Up links.
   ───────────────────────────────────────────────────────────────────────── */

export type AuthMode = 'login' | 'register' | 'forgot';
const OPEN_EVENT = 'hofherr-open-auth-modal';

/** Open the modal from anywhere on the client. Pass force=true in DevNav to preview even while signed in. */
export function openAuthModal(mode: AuthMode = 'login', force = false) {
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { mode, force } }));
}

const PROVIDERS: { id: string; label: string; icon: ReactNode }[] = [
    {
        id: 'google',
        label: 'Continue with Google',
        icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06 0.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c0.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
        ),
    },
    {
        id: 'facebook',
        label: 'Continue with Facebook',
        icon: (
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.32l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07z" fill="#1877F2" />
            </svg>
        ),
    },
];

/* In production only show buttons for providers that have keys set (see auth-config.ts),
   so a shopper never clicks into an error page. In dev every button shows for preview. */
const SHOW_ALL_PROVIDERS = process.env.NODE_ENV !== 'production';
let configuredProvidersCache: Promise<string[]> | null = null;
function loadConfiguredProviders(): Promise<string[]> {
    configuredProvidersCache ??= getProviders()
        .then((list) => Object.keys(list ?? {}))
        .catch(() => PROVIDERS.map((p) => p.id));
    return configuredProvidersCache;
}

const EMPTY_LOGIN = { email: '', password: '' };
const EMPTY_REGISTER = { name: '', email: '', phone: '', address: '', password: '' };

export interface AuthModalProps {
    initialRequest?: { mode?: AuthMode; force?: boolean } | null;
}

export default function AuthModal({ initialRequest = null }: AuthModalProps) {
    const { status } = useSession();
    const { navigateTo } = usePageTransition();
    const [mode, setMode] = useState<AuthMode | null>(() => {
        if (!initialRequest) return null;
        if (status === 'authenticated' && !initialRequest.force) return null;
        return initialRequest.mode === 'register'
            ? 'register'
            : initialRequest.mode === 'forgot'
                ? 'forgot'
                : 'login';
    });
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [activeRequestId, setActiveRequestId] = useState<number | null>(null);
    const loading = activeRequestId !== null;
    const [forgotSent, setForgotSent] = useState(false);
    const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
    const [showPassword, setShowPassword] = useState(false);
    const [loginData, setLoginData] = useState(EMPTY_LOGIN);
    const [registerData, setRegisterData] = useState(EMPTY_REGISTER);
    const [configuredProviders, setConfiguredProviders] = useState<string[] | null>(null);

    useEffect(() => {
        if (SHOW_ALL_PROVIDERS) return;
        let cancelled = false;
        loadConfiguredProviders().then((ids) => {
            if (!cancelled) setConfiguredProviders(ids);
        });
        return () => {
            cancelled = true;
        };
    }, []);
    const visibleProviders = SHOW_ALL_PROVIDERS
        ? PROVIDERS
        : PROVIDERS.filter((p) => configuredProviders?.includes(p.id));
    const [forgotEmail, setForgotEmail] = useState('');
    const [closing, setClosing] = useState(false);
    const panelRef = useRef<HTMLDialogElement>(null);
    const returnFocusRef = useRef<HTMLElement | null>(null);
    const requestIdRef = useRef(0);
    const open = mode !== null;

    const finalizeClose = useCallback(() => {
        setClosing(false);
        setMode(null);
        setError('');
        setNotice('');
        setActiveRequestId(null);
        setForgotSent(false);
        setRegisteredEmail(null);
        setShowPassword(false);
    }, []);

    const close = useCallback(() => {
        setClosing(true);
    }, []);

    const switchMode = (next: AuthMode) => {
        setMode(next);
        setError('');
        setNotice('');
        setForgotSent(false);
        setRegisteredEmail(null);
        setShowPassword(false);
    };

    // Listen for open requests (navbar links, anything calling openAuthModal).
    useEffect(() => {
        const onOpen = (e: Event) => {
            const detail = (e as CustomEvent<{ mode?: AuthMode; force?: boolean }>).detail;
            if (status === 'authenticated' && !detail?.force) return;
            const requested = detail?.mode;
            returnFocusRef.current = document.activeElement as HTMLElement | null;
            setClosing(false);
            setError('');
            setNotice('');
            setForgotSent(false);
            setRegisteredEmail(null);
            setShowPassword(false);
            setMode(requested === 'register' ? 'register' : requested === 'forgot' ? 'forgot' : 'login');
        };
        window.addEventListener(OPEN_EVENT, onOpen);
        return () => window.removeEventListener(OPEN_EVENT, onOpen);
    }, [status]);

    // Lock page scroll only while open and not in the middle of burning out.
    useEffect(() => {
        if (!open || closing) return;
        return lockScroll();
    }, [open, closing]);

    // While open: Escape to close, keep Tab inside.
    useEffect(() => {
        if (!open) return;

        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                close();
                return;
            }
            if (e.key !== 'Tab') return;
            const focusable = Array.from(panelRef.current?.querySelectorAll<HTMLElement>('button, input, a[href]') ?? []);
            if (focusable.length === 0) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first.focus();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener('keydown', onKey);
            returnFocusRef.current?.focus();
        };
    }, [open, close]);

    // Put the cursor in the first field whenever the modal opens or switches view.
    useEffect(() => {
        if (!mode) return;
        const id = requestAnimationFrame(() => panelRef.current?.querySelector<HTMLInputElement>('input')?.focus());
        return () => cancelAnimationFrame(id);
    }, [mode]);

    const finishSignedIn = () => {
        finalizeClose();
        navigateTo('/dashboard');
    };

    const handleLogin = async (e: FormEvent) => {
        e.preventDefault();
        setShowPassword(false);
        const reqId = ++requestIdRef.current;
        setError('');
        setActiveRequestId(reqId);
        try {
            const res = await signIn('credentials', { email: loginData.email, password: loginData.password, redirect: false });
            if (requestIdRef.current !== reqId) return;
            if (res?.error) throw new Error('Invalid email or password');
            finishSignedIn();
        } catch (err) {
            if (requestIdRef.current !== reqId) return;
            setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
        } finally {
            setActiveRequestId(prev => (prev === reqId ? null : prev));
        }
    };

    const handleRegister = async (e: FormEvent) => {
        e.preventDefault();
        setShowPassword(false);
        const reqId = ++requestIdRef.current;
        setError('');
        setActiveRequestId(reqId);
        try {
            const res = await fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(registerData),
            });
            const data = await res.json();
            if (requestIdRef.current !== reqId) return;
            if (!res.ok) throw new Error(data.error || 'Registration failed');

            if (data.requiresVerification) {
                setRegisteredEmail(registerData.email.trim());
                setRegisterData(EMPTY_REGISTER);
                return;
            }

            const signInRes = await signIn('credentials', { email: registerData.email, password: registerData.password, redirect: false });
            if (requestIdRef.current !== reqId) return;
            if (signInRes?.error) throw new Error('Could not automatically log in');
            finishSignedIn();
        } catch (err) {
            if (requestIdRef.current !== reqId) return;
            setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
        } finally {
            setActiveRequestId(prev => (prev === reqId ? null : prev));
        }
    };

    const handleForgot = async (e: FormEvent) => {
        e.preventDefault();
        const reqId = ++requestIdRef.current;
        setError('');
        setForgotSent(false);
        setActiveRequestId(reqId);
        try {
            const res = await fetch('/api/auth/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: forgotEmail }),
            });
            const data = await res.json();
            if (requestIdRef.current !== reqId) return;
            if (!res.ok) setError(data.error || 'Failed to send reset link.');
            else setForgotSent(true);
        } catch {
            if (requestIdRef.current !== reqId) return;
            setError('An unexpected error occurred. Please try again.');
        } finally {
            setActiveRequestId(prev => (prev === reqId ? null : prev));
        }
    };

    if (!open || typeof document === 'undefined') return null;

    const socialButtons = visibleProviders.length === 0 ? null : (
        <>
            <div className={styles.socialGrid}>
                {visibleProviders.map((p) => (
                    <button
                        key={p.id}
                        type="button"
                        className={styles.socialBtnDark}
                        onClick={() => signIn(p.id, { callbackUrl: '/dashboard' })}
                    >
                        {p.icon}
                        <span>{p.label}</span>
                    </button>
                ))}
            </div>
            <div className={styles.dividerOr}>
                <span>or with email</span>
            </div>
        </>
    );

    const dialogLabel =
        mode === 'forgot'
            ? 'Reset Password'
            : mode === 'register'
                ? 'Create Account'
                : 'Sign In';

    return createPortal(
        <div
            className={`${styles.overlay} ${closing ? styles.overlayClosing : ''}`}
            data-lenis-prevent={closing ? undefined : true}
            onMouseDown={(e) => {
                if (e.target === e.currentTarget && !loading) close();
            }}
        >
            <BurnModalShell
                className={styles.modal}
                maxWidth={432}
                closing={closing}
                onCloseComplete={finalizeClose}
            >
                <dialog
                    ref={panelRef}
                    open
                    aria-modal="true"
                    aria-label={dialogLabel}
                    className={styles.choiceView}
                >
                    {/* Segmented Top Tab Bar */}
                    <div className={styles.tabBar} role="tablist" aria-label="Account access">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === 'login' || mode === 'forgot'}
                            className={`${styles.tabBtn} ${mode === 'login' || mode === 'forgot' ? styles.tabBtnActive : ''}`}
                            onClick={() => switchMode('login')}
                        >
                            Sign In
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === 'register'}
                            className={`${styles.tabBtn} ${mode === 'register' ? styles.tabBtnActive : ''}`}
                            onClick={() => switchMode('register')}
                        >
                            Create Account
                        </button>
                        <button
                            type="button"
                            className={styles.closeBtn}
                            onClick={close}
                            aria-label="Close"
                        >
                            ×
                        </button>
                    </div>

                    <div className={styles.body}>
                        {mode === 'login' && (
                            <>
                                {notice && <p className={styles.notice} role="status">{notice}</p>}
                                {socialButtons}
                                <form className={styles.form} onSubmit={handleLogin}>
                                    <div className={styles.field}>
                                        <label htmlFor="am-login-email" className={styles.label}>
                                            Email Address
                                        </label>
                                        <input
                                            type="email"
                                            id="am-login-email"
                                            name="email"
                                            autoComplete="email"
                                            className={styles.input}
                                            placeholder="you@example.com"
                                            value={loginData.email}
                                            onChange={e => setLoginData(d => ({ ...d, email: e.target.value }))}
                                            required
                                        />
                                    </div>
                                    <div className={styles.field}>
                                        <div className={styles.labelRow}>
                                            <label htmlFor="am-login-password" className={styles.label}>
                                                Password
                                            </label>
                                            <button
                                                type="button"
                                                className={styles.forgotInlineBtn}
                                                onClick={() => switchMode('forgot')}
                                            >
                                                Forgot password?
                                            </button>
                                        </div>
                                        <div className={styles.passwordWrap}>
                                            <input
                                                type={showPassword ? 'text' : 'password'}
                                                id="am-login-password"
                                                name="password"
                                                autoComplete="current-password"
                                                className={`${styles.input} ${styles.passwordInput}`}
                                                placeholder="••••••••"
                                                value={loginData.password}
                                                onChange={e => setLoginData(d => ({ ...d, password: e.target.value }))}
                                                required
                                            />
                                            <button
                                                type="button"
                                                className={styles.passwordToggle}
                                                onClick={() => setShowPassword(prev => !prev)}
                                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                                aria-pressed={showPassword}
                                            >
                                                {showPassword ? 'Hide' : 'Show'}
                                            </button>
                                        </div>
                                    </div>

                                    {error && <p className={styles.authErrorLine} role="alert">⚠️ {error}</p>}

                                    <button type="submit" className={styles.submitBtn} disabled={loading}>
                                        {loading ? 'Logging in…' : 'Log In'}
                                    </button>
                                </form>
                            </>
                        )}

                        {mode === 'register' && (
                            registeredEmail ? (
                                <div className={styles.forgotSentWrap} role="status">
                                    <h3 className={styles.forgotSentTitle}>Check Your Email</h3>
                                    <p className={styles.forgotSentDesc}>
                                        Account created! We sent a verification link to{' '}
                                        <strong>{registeredEmail}</strong>. Click it to verify your account, then sign in.
                                    </p>
                                </div>
                            ) : (
                                <>
                                    {socialButtons}
                                    <form className={styles.form} onSubmit={handleRegister}>
                                        <div className={styles.fieldRow}>
                                            <div className={styles.field}>
                                                <label htmlFor="am-reg-name" className={styles.label}>Full Name</label>
                                                <input
                                                    required
                                                    type="text"
                                                    id="am-reg-name"
                                                    name="name"
                                                    autoComplete="name"
                                                    className={styles.input}
                                                    placeholder="John Doe"
                                                    value={registerData.name}
                                                    onChange={e => setRegisterData(d => ({ ...d, name: e.target.value }))}
                                                />
                                            </div>
                                            <div className={styles.field}>
                                                <label htmlFor="am-reg-phone" className={styles.label}>Mobile</label>
                                                <input
                                                    required
                                                    type="tel"
                                                    id="am-reg-phone"
                                                    name="tel"
                                                    autoComplete="tel"
                                                    inputMode="tel"
                                                    maxLength={12}
                                                    className={styles.input}
                                                    placeholder="847-555-0100"
                                                    value={registerData.phone}
                                                    onChange={e => setRegisterData(d => ({ ...d, phone: formatPhoneDashes(e.target.value) }))}
                                                    onBlur={e => setRegisterData(d => ({ ...d, phone: formatPhoneDashes(e.target.value) }))}
                                                />
                                            </div>
                                        </div>
                                        <div className={styles.field}>
                                            <label htmlFor="am-reg-email" className={styles.label}>Email Address</label>
                                            <input
                                                required
                                                type="email"
                                                id="am-reg-email"
                                                name="email"
                                                autoComplete="email"
                                                className={styles.input}
                                                placeholder="you@example.com"
                                                value={registerData.email}
                                                onChange={e => setRegisterData(d => ({ ...d, email: e.target.value }))}
                                            />
                                        </div>
                                        <div className={styles.field}>
                                            <label htmlFor="am-reg-password" className={styles.label}>Password</label>
                                            <div className={styles.passwordWrap}>
                                                <input
                                                    required
                                                    type={showPassword ? 'text' : 'password'}
                                                    id="am-reg-password"
                                                    name="new-password"
                                                    autoComplete="new-password"
                                                    aria-describedby="am-reg-password-hint"
                                                    className={`${styles.input} ${styles.passwordInput}`}
                                                    placeholder="••••••••"
                                                    value={registerData.password}
                                                    onChange={e => setRegisterData(d => ({ ...d, password: e.target.value }))}
                                                />
                                                <button
                                                    type="button"
                                                    className={styles.passwordToggle}
                                                    onClick={() => setShowPassword(prev => !prev)}
                                                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                                                    aria-pressed={showPassword}
                                                >
                                                    {showPassword ? 'Hide' : 'Show'}
                                                </button>
                                            </div>
                                            <ul id="am-reg-password-hint" className={styles.passwordRules} aria-live="polite">
                                                <li className={registerData.password.length >= 8 ? styles.passwordRuleMet : styles.passwordRule}>
                                                    {registerData.password.length >= 8 ? '✓' : '○'} 8+ chars
                                                </li>
                                                <li className={/[A-Z]/.test(registerData.password) ? styles.passwordRuleMet : styles.passwordRule}>
                                                    {/[A-Z]/.test(registerData.password) ? '✓' : '○'} Uppercase
                                                </li>
                                                <li className={/[a-z]/.test(registerData.password) ? styles.passwordRuleMet : styles.passwordRule}>
                                                    {/[a-z]/.test(registerData.password) ? '✓' : '○'} Lowercase
                                                </li>
                                                <li className={/[0-9]/.test(registerData.password) ? styles.passwordRuleMet : styles.passwordRule}>
                                                    {/[0-9]/.test(registerData.password) ? '✓' : '○'} Number
                                                </li>
                                            </ul>
                                        </div>

                                        {error && <p className={styles.authErrorLine} role="alert">⚠️ {error}</p>}

                                        <button type="submit" className={styles.submitBtn} disabled={loading}>
                                            {loading ? 'Creating…' : 'Create Account'}
                                        </button>
                                    </form>
                                </>
                            )
                        )}

                        {mode === 'forgot' && (
                            forgotSent ? (
                                <div className={styles.forgotSentWrap}>
                                    <h3 className={styles.forgotSentTitle}>Check Your Email</h3>
                                    <p className={styles.forgotSentDesc}>
                                        If an account exists for that email, we&apos;ve sent a password reset link.
                                    </p>
                                    <button
                                        type="button"
                                        className={styles.submitBtn}
                                        onClick={() => switchMode('login')}
                                    >
                                        Back to Sign In
                                    </button>
                                </div>
                            ) : (
                                <form className={styles.form} onSubmit={handleForgot}>
                                    <p className={styles.forgotHint}>
                                        Enter your account email and we&apos;ll send you a reset link.
                                    </p>
                                    <div className={styles.field}>
                                        <label htmlFor="am-forgot-email" className={styles.label}>Email Address</label>
                                        <input
                                            type="email"
                                            id="am-forgot-email"
                                            autoComplete="email"
                                            className={styles.input}
                                            placeholder="you@example.com"
                                            value={forgotEmail}
                                            onChange={e => setForgotEmail(e.target.value)}
                                            required
                                        />
                                    </div>
                                    {error && <p className={styles.authErrorLine} role="alert">⚠️ {error}</p>}
                                    <button type="submit" className={styles.submitBtn} disabled={loading}>
                                        {loading ? 'Sending…' : 'Send Reset Link'}
                                    </button>
                                    <button
                                        type="button"
                                        className={styles.backLinkBtn}
                                        onClick={() => switchMode('login')}
                                    >
                                        ← Back to Sign In
                                    </button>
                                </form>
                            )
                        )}
                    </div>
                </dialog>
            </BurnModalShell>
        </div>,
        document.body,
    );
}
