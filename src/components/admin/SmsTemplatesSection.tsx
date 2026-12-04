'use client';

import { useEffect, useState } from 'react';
import styles from './SmsTemplatesSection.module.css';

const DEFAULT_CONFIRMED =
    "Hofherr Meat Co.: Thanks, {name}! Order {orderNumber} is confirmed for {storeName} ({storeAddress}). Pickup: {pickupTime}. Est. {total} · {paymentNote}. Final total set by exact scale weight. We'll text you when it's weighed & ready! (847) 441-6328";

const DEFAULT_READY =
    'Hofherr Meat Co.: Hey {name}, your order {orderNumber} is weighed, wrapped & READY for pickup at {storeName} ({storeAddress})! {paymentNote} Questions? (847) 441-6328';

const CONFIRMED_TOKENS = ['{name}', '{orderNumber}', '{storeName}', '{storeAddress}', '{pickupTime}', '{total}', '{deposit}', '{paymentNote}'];
const READY_TOKENS = ['{name}', '{orderNumber}', '{storeName}', '{storeAddress}', '{deposit}', '{paymentNote}'];

function renderPreview(template: string, type: 'confirmed' | 'ready'): string {
    const vars: Record<string, string> =
        type === 'confirmed'
            ? {
                  name: 'Michael',
                  orderNumber: '#4F9A2B',
                  storeName: 'The Butcher Shop',
                  storeAddress: '300 Happ Rd, Northfield',
                  pickupTime: 'Today · 2:30 PM',
                  total: '$156.92',
                  deposit: '$40.00',
                  paymentNote: '$40.00 deposit paid (refundable until cutting); balance after weighing',
              }
            : {
                  name: 'Michael',
                  orderNumber: '#4F9A2B',
                  storeName: 'The Butcher Shop',
                  storeAddress: '300 Happ Rd, Northfield',
                  deposit: '$40.00',
                  paymentNote: '$40.00 deposit credited — settle the remaining scale-weighted balance at pickup.',
              };

    return template
        .replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

export default function SmsTemplatesSection() {
    const [orderConfirmed, setOrderConfirmed] = useState(DEFAULT_CONFIRMED);
    const [orderReady, setOrderReady] = useState(DEFAULT_READY);
    const [birdConfigured, setBirdConfigured] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const [testPhone, setTestPhone] = useState('');
    const [testingType, setTestingType] = useState<'confirmed' | 'ready' | null>(null);

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const res = await fetch('/api/admin/sms-templates');
                if (!res.ok) return;
                const data = (await res.json()) as {
                    orderConfirmed?: string;
                    orderReady?: string;
                    birdConfigured?: boolean;
                };
                if (!cancelled) {
                    if (data.orderConfirmed) setOrderConfirmed(data.orderConfirmed);
                    if (data.orderReady) setOrderReady(data.orderReady);
                    setBirdConfigured(Boolean(data.birdConfigured));
                }
            } catch {
                // Keep defaults on fetch failure
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleSave = async () => {
        setSaving(true);
        setStatusMsg(null);
        try {
            const res = await fetch('/api/admin/sms-templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'save',
                    orderConfirmed,
                    orderReady,
                }),
            });
            const data = (await res.json()) as { error?: string };
            if (!res.ok) {
                throw new Error(data.error || 'Failed to save templates');
            }
            setStatusMsg({
                type: 'ok',
                text: 'Saved! All future Order Confirmed and Order Ready texts will use your updated copy.',
            });
        } catch (err) {
            setStatusMsg({
                type: 'err',
                text: err instanceof Error ? err.message : 'Failed to save SMS templates',
            });
        } finally {
            setSaving(false);
        }
    };

    const handleReset = () => {
        setOrderConfirmed(DEFAULT_CONFIRMED);
        setOrderReady(DEFAULT_READY);
        setStatusMsg({ type: 'ok', text: 'Restored default text — click Save Changes to apply.' });
    };

    const handleSendTest = async (testType: 'confirmed' | 'ready') => {
        if (!testPhone.trim()) {
            setStatusMsg({ type: 'err', text: 'Enter a phone number first to test.' });
            return;
        }
        setTestingType(testType);
        setStatusMsg(null);
        try {
            const res = await fetch('/api/admin/sms-templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'test',
                    testType,
                    testPhone,
                    template: testType === 'confirmed' ? orderConfirmed : orderReady,
                }),
            });
            const data = (await res.json()) as { error?: string; provider?: string };
            if (!res.ok) {
                throw new Error(data.error || 'Test text failed');
            }
            setStatusMsg({
                type: 'ok',
                text:
                    data.provider === 'bird'
                        ? `Live test ${testType === 'confirmed' ? 'Order Confirmed' : 'Order Ready'} SMS sent via Bird to ${testPhone}!`
                        : `Dry-run test logged for ${testPhone} (add BIRD_API_KEY, BIRD_WORKSPACE_ID & BIRD_CHANNEL_ID to send live texts).`,
            });
        } catch (err) {
            setStatusMsg({
                type: 'err',
                text: err instanceof Error ? err.message : 'Test text failed',
            });
        } finally {
            setTestingType(null);
        }
    };

    const confirmedPreview = renderPreview(orderConfirmed, 'confirmed');
    const readyPreview = renderPreview(orderReady, 'ready');
    const confirmedSegments = Math.max(1, Math.ceil(confirmedPreview.length / 160));
    const readySegments = Math.max(1, Math.ceil(readyPreview.length / 160));

    return (
        <section className={styles.wrap} aria-labelledby="sms-templates-heading">
            <div className={styles.header}>
                <div className={styles.headerText}>
                    <h2 id="sms-templates-heading" className={styles.title}>
                        Automated Order Text Messages (SMS)
                    </h2>
                    <p className={styles.sub}>
                        Edit the exact Bird SMS messages sent automatically when an order is confirmed and when staff
                        mark it Ready for Pickup.
                    </p>
                </div>
                <div className={styles.headerActions}>
                    <span className={birdConfigured ? styles.badgeLive : styles.badgeDry}>
                        {birdConfigured ? '● Bird Live' : '○ Bird Dry-Run (No Keys Yet)'}
                    </span>
                    <button type="button" onClick={handleReset} className={styles.btnGhost} disabled={saving}>
                        Reset Defaults
                    </button>
                    <button type="button" onClick={() => void handleSave()} className={styles.btnPrimary} disabled={saving || loading}>
                        {saving ? 'Saving…' : 'Save Changes'}
                    </button>
                </div>
            </div>

            {statusMsg && (
                <div className={statusMsg.type === 'ok' ? styles.bannerOk : styles.bannerErr} role="status">
                    {statusMsg.text}
                </div>
            )}

            <div className={styles.grid}>
                {/* 1. Order Confirmed */}
                <article className={styles.card}>
                    <div className={styles.cardHead}>
                        <div>
                            <span className={styles.stepTag}>1 · Sent Instantly on Checkout</span>
                            <h3 className={styles.cardTitle}>Order Confirmed Text</h3>
                        </div>
                        <span className={styles.charCount}>
                            {confirmedPreview.length} chars · {confirmedSegments} SMS
                        </span>
                    </div>

                    <label htmlFor="sms-confirmed-input" className={styles.label}>
                        Message Template
                    </label>
                    <textarea
                        id="sms-confirmed-input"
                        className={styles.textarea}
                        rows={4}
                        value={orderConfirmed}
                        onChange={(e) => setOrderConfirmed(e.target.value)}
                    />

                    <div className={styles.tokenRow} aria-label="Insert placeholder">
                        {CONFIRMED_TOKENS.map((tok) => (
                            <button
                                key={tok}
                                type="button"
                                className={styles.tokenChip}
                                onClick={() => setOrderConfirmed((prev) => `${prev}${prev.endsWith(' ') ? '' : ' '}${tok}`)}
                            >
                                + {tok}
                            </button>
                        ))}
                    </div>

                    <div className={styles.previewBox}>
                        <span className={styles.previewLabel}>Live Customer Preview</span>
                        <p className={styles.smsBubble}>{confirmedPreview}</p>
                    </div>
                </article>

                {/* 2. Order Ready */}
                <article className={styles.card}>
                    <div className={styles.cardHead}>
                        <div>
                            <span className={styles.stepTagReady}>2 · Sent When Staff Tap Ready</span>
                            <h3 className={styles.cardTitle}>Order Ready for Pickup Text</h3>
                        </div>
                        <span className={styles.charCount}>
                            {readyPreview.length} chars · {readySegments} SMS
                        </span>
                    </div>

                    <label htmlFor="sms-ready-input" className={styles.label}>
                        Message Template
                    </label>
                    <textarea
                        id="sms-ready-input"
                        className={styles.textarea}
                        rows={4}
                        value={orderReady}
                        onChange={(e) => setOrderReady(e.target.value)}
                    />

                    <div className={styles.tokenRow} aria-label="Insert placeholder">
                        {READY_TOKENS.map((tok) => (
                            <button
                                key={tok}
                                type="button"
                                className={styles.tokenChip}
                                onClick={() => setOrderReady((prev) => `${prev}${prev.endsWith(' ') ? '' : ' '}${tok}`)}
                            >
                                + {tok}
                            </button>
                        ))}
                    </div>

                    <div className={styles.previewBox}>
                        <span className={styles.previewLabel}>Live Customer Preview</span>
                        <p className={styles.smsBubble}>{readyPreview}</p>
                    </div>
                </article>
            </div>

            {/* Test Sender Bar */}
            <div className={styles.testBar}>
                <div className={styles.testInfo}>
                    <strong className={styles.testTitle}>Test Your Text Messages</strong>
                    <span className={styles.testSub}>
                        Enter a US mobile number to preview/fire either message via Bird.
                    </span>
                </div>
                <div className={styles.testControls}>
                    <input
                        type="tel"
                        className={styles.phoneInput}
                        placeholder="(847) 555-0199"
                        value={testPhone}
                        onChange={(e) => setTestPhone(e.target.value)}
                        aria-label="Test phone number"
                    />
                    <button
                        type="button"
                        className={styles.btnGhost}
                        disabled={testingType !== null}
                        onClick={() => void handleSendTest('confirmed')}
                    >
                        {testingType === 'confirmed' ? 'Sending…' : 'Test Confirmed SMS'}
                    </button>
                    <button
                        type="button"
                        className={styles.btnGhost}
                        disabled={testingType !== null}
                        onClick={() => void handleSendTest('ready')}
                    >
                        {testingType === 'ready' ? 'Sending…' : 'Test Ready SMS'}
                    </button>
                </div>
            </div>
        </section>
    );
}

