'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import styles from './StaffPinLockScreen.module.css';

interface UnlockedActor {
    name: string;
    role: string;
    photoUrl?: string;
}

interface StaffPinLockScreenProps {
    onUnlocked: (actor: UnlockedActor) => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export default function StaffPinLockScreen({ onUnlocked }: StaffPinLockScreenProps) {
    const [pin, setPin] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const pinInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const frame = requestAnimationFrame(() => {
            pinInputRef.current?.focus();
        });
        // Pre-warm the PIN verification endpoint + staff cache while the user taps their 4 digits
        void fetch('/api/admin/staff-audit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'warmup' }),
        }).catch(() => undefined);
        return () => cancelAnimationFrame(frame);
    }, []);

    const submitPin = async (candidate: string) => {
        const cleaned = candidate.replace(/\D/g, '');
        if (cleaned.length < 4 || busy) return;
        setBusy(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/staff-audit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'verify_pin', pin: cleaned }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setError(errData.error || 'Invalid Staff PIN. Try again.');
                setPin('');
                return;
            }
            const data: { success?: boolean; activeActor?: UnlockedActor } = await res
                .json()
                .catch(() => ({}));
            if (data.success && data.activeActor) {
                onUnlocked(data.activeActor);
                return;
            }
            setError('Could not verify Staff PIN.');
            setPin('');
        } catch {
            setError('Could not reach server. Check your connection.');
        } finally {
            setBusy(false);
            requestAnimationFrame(() => {
                pinInputRef.current?.focus();
            });
        }
    };

    const handleFormSubmit = (e: FormEvent) => {
        e.preventDefault();
        void submitPin(pin);
    };

    const appendDigit = (digit: string) => {
        if (busy || pin.length >= 6) return;
        setError(null);
        const next = `${pin}${digit}`;
        setPin(next);
        if (next.length === 4) {
            void submitPin(next);
        }
    };

    const backspace = () => {
        if (busy) return;
        setError(null);
        setPin(prev => prev.slice(0, -1));
    };

    const clearPin = () => {
        if (busy) return;
        setError(null);
        setPin('');
    };

    const dotCount = Math.max(4, pin.length);

    return (
        <div className={styles.backdrop}>
            <form className={styles.panel} onSubmit={handleFormSubmit} autoComplete="off">
                <span className={styles.lockIcon} aria-hidden="true">
                    🔐
                </span>
                <h1 className={styles.heading}>Counter Staff PIN</h1>
                <p className={styles.subtext}>
                    Enter your personal 4–6 digit Staff PIN to open Pickup &amp; Pay and log all counter activity under your name.
                </p>

                <div className={styles.dotsRow} aria-hidden="true">
                    {Array.from({ length: dotCount }, (_, i) => (
                        <span
                            key={`dot-${i}`}
                            className={`${styles.dot} ${i < pin.length ? styles.dotFilled : ''}`}
                        />
                    ))}
                </div>

                <input
                    ref={pinInputRef}
                    type="password"
                    inputMode="numeric"
                    name="hofherr-counter-pin"
                    autoComplete="one-time-code"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    maxLength={6}
                    aria-label="Enter 4 to 6 digit Staff PIN"
                    placeholder="••••"
                    className={styles.pinInput}
                    value={pin}
                    disabled={busy}
                    onChange={e => {
                        setError(null);
                        const next = e.target.value.replace(/\D/g, '').slice(0, 6);
                        setPin(next);
                        if (next.length === 4) {
                            void submitPin(next);
                        }
                    }}
                />

                {error && (
                    <div className={styles.errorBox} role="alert">
                        {error}
                    </div>
                )}

                <div className={styles.keypad} role="group" aria-label="PIN keypad">
                    {KEYS.map(digit => (
                        <button
                            key={digit}
                            type="button"
                            className={styles.keyBtn}
                            disabled={busy}
                            onClick={() => appendDigit(digit)}
                        >
                            {digit}
                        </button>
                    ))}
                    <button
                        type="button"
                        className={`${styles.keyBtn} ${styles.keyBtnAction}`}
                        disabled={busy || pin.length === 0}
                        onClick={clearPin}
                    >
                        Clear
                    </button>
                    <button
                        type="button"
                        className={styles.keyBtn}
                        disabled={busy}
                        onClick={() => appendDigit('0')}
                    >
                        0
                    </button>
                    <button
                        type="button"
                        className={`${styles.keyBtn} ${styles.keyBtnAction}`}
                        disabled={busy || pin.length === 0}
                        onClick={backspace}
                    >
                        ⌫
                    </button>
                </div>

                <button
                    type="submit"
                    className={styles.unlockBtn}
                    disabled={busy || pin.length < 4}
                >
                    {busy ? 'Checking PIN…' : 'Unlock Counter'}
                </button>
            </form>
        </div>
    );
}
