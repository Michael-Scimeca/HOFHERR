'use client';

import { useState } from 'react';
import WeighAtPickupPanel from '@/app/admin/WeighAtPickupPanel';
import {
    WEIGHT_TOLERANCE,
    capOrderMaxTotal,
    estimateStandardLb,
    getDepositSummary,
    isWeightedPrice,
    round2,
} from '@/app/online-orders/storefrontData';
import styles from './test-run-modal.module.css';

interface CartLine {
    name: string;
    price: string;
    qty: number;
    note: string;
}

interface TestRunCheckoutModalProps {
    store: 'butcher' | 'depot';
    items: CartLine[];
    onClose: () => void;
}

function parsePriceNumber(price: string): number {
    const m = String(price ?? '').match(/(\d+(?:\.\d+)?)/);
    return m ? Number.parseFloat(m[1]) : 0;
}

export default function TestRunCheckoutModal({
    store,
    items,
    onClose,
}: TestRunCheckoutModalProps) {
    const [mode, setMode] = useState<'quick' | 'signup'>('quick');
    const [step, setStep] = useState<'info' | 'staff'>('info');
    const [orderStatus, setOrderStatus] = useState<'processing' | 'ready_paid' | 'completed'>('processing');

    // Quick Buy fields (Name + Phone required, Email optional)
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [email, setEmail] = useState('');

    // Extra Sign Up fields
    const [password, setPassword] = useState('');
    const [preferredStore, setPreferredStore] = useState<'butcher' | 'depot'>(store);
    const [butcherPrefs, setButcherPrefs] = useState('');

    const storeLabel = store === 'butcher' ? 'The Butcher Shop, Northfield' : 'The Depot, Winnetka';

    const rawTotals = items.reduce(
        (acc, item) => {
            const unit = parsePriceNumber(item.price);
            const weighted = isWeightedPrice(item.price);
            const stdLb = weighted ? estimateStandardLb(item.name) : 0;
            const orderedLb = weighted ? round2(item.qty * stdLb) : 0;
            const maxLb = weighted ? round2(orderedLb * (1 + WEIGHT_TOLERANCE)) : 0;
            const est = weighted ? round2(orderedLb * unit) : round2(item.qty * unit);
            const max = weighted ? round2(maxLb * unit) : est;
            return { est: round2(acc.est + est), max: round2(acc.max + max) };
        },
        { est: 0, max: 0 }
    );
    const totals = {
        est: rawTotals.est,
        max: capOrderMaxTotal(rawTotals.est, rawTotals.max),
    };
    const depositInfo = getDepositSummary(totals.est);

    const canSubmit =
        name.trim().length > 0 &&
        phone.trim().length >= 7 &&
        (mode === 'quick' || (email.trim().includes('@') && password.trim().length >= 6));

    const handlePlaceDemoOrder = (e: React.FormEvent) => {
        e.preventDefault();
        if (!canSubmit) return;
        setOrderStatus('processing');
        setStep('staff');
    };

    const smsPreview =
        orderStatus === 'completed'
            ? `Thanks ${name.trim()}! Your Hofherr order is weighed, paid, and picked up.${email.trim() ? ` Digital receipt sent to ${email.trim()}.` : ''}`
            : orderStatus === 'ready_paid'
              ? `Hi ${name.trim()}, your order is ready at ${storeLabel}! We'll weigh it at the counter when you arrive and charge the remaining balance (est. $${depositInfo.estBalance.toFixed(2)}).`
              : `Thanks ${name.trim()}! ${depositInfo.hasDeposit ? `Your $${depositInfo.deposit.toFixed(2)} deposit is paid.` : 'Your card is saved with $0 charged yet.'} We'll text ${phone.trim()} when your order is ready at ${storeLabel}.`;

    return (
        <dialog
            open
            className={styles.overlay}
            aria-labelledby="test-run-title"
            data-lenis-prevent
            onClick={onClose}
        >
            <div className={styles.modal} onClick={e => e.stopPropagation()}>
                <p className={styles.banner}>
                    Test Run · Demo only. No real card is charged and no live order is sent.
                </p>

                <div className={styles.head}>
                    <div>
                        <h2 id="test-run-title" className={styles.title}>
                            {step === 'info' ? 'Test Run Checkout' : 'Live Order & Staff Weigh-In'}
                        </h2>
                        <p className={styles.sub}>
                            {step === 'info'
                                ? 'Try Quick Buy (name + phone, email optional) or full account sign-up.'
                                : `Order #1042 · ${name.trim()} (${phone.trim()})${mode === 'signup' ? ' · Account created' : ' · Quick Buy guest'}`}
                        </p>
                    </div>
                    <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close test run">
                        ✕
                    </button>
                </div>

                {step === 'info' ? (
                    <form onSubmit={handlePlaceDemoOrder} className={styles.modalForm}>
                        <div className={styles.modeTabs} role="tablist" aria-label="Checkout mode">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={mode === 'quick'}
                                className={`${styles.modeTab} ${mode === 'quick' ? styles.modeTabActive : ''}`}
                                onClick={() => setMode('quick')}
                            >
                                ⚡ Quick Buy
                                <span>Name + phone (email optional)</span>
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={mode === 'signup'}
                                className={`${styles.modeTab} ${mode === 'signup' ? styles.modeTabActive : ''}`}
                                onClick={() => setMode('signup')}
                            >
                                👤 Sign Up &amp; Save Info
                                <span>Full account + 1-tap reorders</span>
                            </button>
                        </div>

                        <div className={styles.formGrid}>
                            <div className={styles.field}>
                                <label className={styles.label} htmlFor="tr-name">
                                    Full Name *
                                </label>
                                <input
                                    id="tr-name"
                                    type="text"
                                    required
                                    className={styles.input}
                                    placeholder="e.g. Jordan Miller"
                                    value={name}
                                    onChange={e => setName(e.target.value)}
                                />
                            </div>

                            <div className={styles.field}>
                                <label className={styles.label} htmlFor="tr-phone">
                                    Phone Number *
                                </label>
                                <input
                                    id="tr-phone"
                                    type="tel"
                                    required
                                    className={styles.input}
                                    placeholder="(847) 555-0192"
                                    value={phone}
                                    onChange={e => setPhone(e.target.value)}
                                />
                            </div>

                            <div className={`${styles.field} ${mode === 'quick' ? styles.fieldFull : ''}`}>
                                <label className={styles.label} htmlFor="tr-email">
                                    Email Address
                                    {mode === 'quick' ? (
                                        <span className={styles.optTag}>(optional — for email receipt)</span>
                                    ) : (
                                        ' *'
                                    )}
                                </label>
                                <input
                                    id="tr-email"
                                    type="email"
                                    required={mode === 'signup'}
                                    className={styles.input}
                                    placeholder={mode === 'quick' ? 'Optional (e.g. jordan@email.com)' : 'jordan@email.com'}
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                />
                            </div>

                            {mode === 'signup' && (
                                <>
                                    <div className={styles.field}>
                                        <label className={styles.label} htmlFor="tr-pass">
                                            Password *
                                        </label>
                                        <input
                                            id="tr-pass"
                                            type="password"
                                            required
                                            minLength={6}
                                            className={styles.input}
                                            placeholder="Min 6 characters"
                                            value={password}
                                            onChange={e => setPassword(e.target.value)}
                                        />
                                    </div>
                                    <div className={styles.field}>
                                        <label className={styles.label} htmlFor="tr-store">
                                            Preferred Pickup Store
                                        </label>
                                        <select
                                            id="tr-store"
                                            className={styles.input}
                                            value={preferredStore}
                                            onChange={e => setPreferredStore(e.target.value as 'butcher' | 'depot')}
                                        >
                                            <option value="butcher">The Butcher Shop · Northfield</option>
                                            <option value="depot">The Depot · Winnetka</option>
                                        </select>
                                    </div>
                                    <div className={styles.field}>
                                        <label className={styles.label} htmlFor="tr-prefs">
                                            Default Butcher Preferences
                                            <span className={styles.optTag}>(optional)</span>
                                        </label>
                                        <input
                                            id="tr-prefs"
                                            type="text"
                                            className={styles.input}
                                            placeholder='e.g. 1.5" thick ribeyes, vacuum sealed'
                                            value={butcherPrefs}
                                            onChange={e => setButcherPrefs(e.target.value)}
                                        />
                                    </div>
                                </>
                            )}
                        </div>

                        <div className={styles.summaryBox}>
                            <div className={styles.summaryRow}>
                                <span>Estimated total ({items.reduce((s, i) => s + i.qty, 0)} items)</span>
                                <span>${totals.est.toFixed(2)}</span>
                            </div>
                            <div className={styles.summaryRow}>
                                <span>Most you could pay (+5%, max +$15)</span>
                                <span>${totals.max.toFixed(2)}</span>
                            </div>
                            <div className={styles.summaryRow}>
                                <strong>Deposit due today</strong>
                                <span className={styles.summaryBig}>${depositInfo.deposit.toFixed(2)}</span>
                            </div>
                            <div className={styles.summaryRow}>
                                <span className={styles.muted}>Est. balance after weighing at pickup</span>
                                <span className={styles.muted}>${depositInfo.estBalance.toFixed(2)}</span>
                            </div>
                        </div>

                        <div className={styles.cardBox}>
                            <span>Visa ending 4242</span>
                            <span className={styles.muted}>Sample card · nothing charged</span>
                        </div>

                        <button type="submit" className={styles.primaryBtn} disabled={!canSubmit}>
                            {depositInfo.hasDeposit
                                ? `Run Test · Pay $${depositInfo.deposit} Deposit →`
                                : 'Run Test · Place Order ($0 Due Today) →'}
                        </button>
                    </form>
                ) : (
                    <>
                        <WeighAtPickupPanel
                            orderNumber="1042"
                            storeName={storeLabel}
                            status={orderStatus}
                            items={items}
                            onMarkReady={() => setOrderStatus('ready_paid')}
                            onCompleteOrder={() => setOrderStatus('completed')}
                        />

                        <div className={styles.smsBox}>
                            <div className={styles.label}>
                                📱 Live SMS Preview → {phone.trim()}
                                {email.trim() ? ` · ✉️ Email → ${email.trim()}` : ' · No email provided (SMS only)'}
                            </div>
                            <p className={styles.smsBubble}>{smsPreview}</p>
                        </div>

                        <div className={styles.footActions}>
                            <button
                                type="button"
                                className={styles.ghostBtn}
                                onClick={() => setStep('info')}
                            >
                                ← Edit customer info
                            </button>
                            <button type="button" className={styles.ghostBtn} onClick={onClose}>
                                Back to shop page
                            </button>
                        </div>
                    </>
                )}
            </div>
        </dialog>
    );
}

