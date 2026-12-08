'use client';

import { useEffect, useState } from 'react';
import styles from './CloseOutPanel.module.css';

type KitchenLoadMode = 'normal' | 'busy' | 'paused';

interface BlackoutDateRule {
    date: string;
    label: string;
    repeatYearly: boolean;
}

interface HolidayPreOrderConfig {
    enabled: boolean;
    name: string;
    orderCutoffDate: string;
    pickupStartDate: string;
    pickupEndDate: string;
    depositDollars: number;
}

interface ItemPrepRule {
    keyword: string;
    prepMinutes: number;
}

function formatPrepDuration(mins: number): string {
    if (mins >= 1440) {
        const hrs = Math.round(mins / 60);
        return `${hrs} hrs (${Math.round(mins / 1440)}d)`;
    }
    if (mins >= 60) {
        const hrs = Math.floor(mins / 60);
        const rem = mins % 60;
        return rem > 0 ? `${hrs}h ${rem}m` : `${hrs} hr${hrs > 1 ? 's' : ''}`;
    }
    return `${mins} min`;
}

function formatPauseClock(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const period = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${m} ${period}`;
}

export default function PickupScheduleControl() {
    const [kitchenLoad, setKitchenLoad] = useState<KitchenLoadMode>('normal');
    const [pauseUntil, setPauseUntil] = useState<string | null>(null);
    const [leadTimeMinutes, setLeadTimeMinutes] = useState(30);
    const [dailyCutoffMinutesBeforeClose, setDailyCutoffMinutesBeforeClose] = useState(120);
    const [maxDaysAhead, setMaxDaysAhead] = useState(14);
    const [maxOrdersPerSlot, setMaxOrdersPerSlot] = useState(8);
    const [maxItemsPerSlot, setMaxItemsPerSlot] = useState(40);
    const [largeOrderItemThreshold, setLargeOrderItemThreshold] = useState(12);
    const [blackoutDates, setBlackoutDates] = useState<BlackoutDateRule[]>([]);
    const [holidayPreOrder, setHolidayPreOrder] = useState<HolidayPreOrderConfig>({
        enabled: false,
        name: 'Holiday Roasts & Birds',
        orderCutoffDate: '2026-12-20',
        pickupStartDate: '2026-12-22',
        pickupEndDate: '2026-12-24',
        depositDollars: 50,
    });
    const [newBlackoutDate, setNewBlackoutDate] = useState('');
    const [newBlackoutLabel, setNewBlackoutLabel] = useState('');
    const [newBlackoutYearly, setNewBlackoutYearly] = useState(true);
    const [itemPrepRules, setItemPrepRules] = useState<ItemPrepRule[]>([]);
    const [newPrepKeyword, setNewPrepKeyword] = useState('');
    const [newPrepMinutes, setNewPrepMinutes] = useState(120);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        fetch('/api/kitchen-status?store=butcher', { signal: controller.signal })
            .then(r => (r.ok ? r.json() : null))
            .then(data => {
                if (controller.signal.aborted || !data) return;
                if (data.kitchenLoad === 'busy' || data.kitchenLoad === 'paused' || data.kitchenLoad === 'normal') {
                    setKitchenLoad(data.kitchenLoad);
                }
                if (typeof data.leadTimeMinutes === 'number') setLeadTimeMinutes(data.leadTimeMinutes);
                if (typeof data.dailyCutoffMinutesBeforeClose === 'number') {
                    setDailyCutoffMinutesBeforeClose(data.dailyCutoffMinutesBeforeClose);
                }
                if (typeof data.maxDaysAhead === 'number') setMaxDaysAhead(data.maxDaysAhead);
                if (typeof data.maxOrdersPerSlot === 'number') setMaxOrdersPerSlot(data.maxOrdersPerSlot);
                if (typeof data.maxItemsPerSlot === 'number') setMaxItemsPerSlot(data.maxItemsPerSlot);
                if (typeof data.largeOrderItemThreshold === 'number') {
                    setLargeOrderItemThreshold(data.largeOrderItemThreshold);
                }
                if (typeof data.pauseUntil === 'string' || data.pauseUntil === null) {
                    setPauseUntil(data.pauseUntil);
                }
                if (Array.isArray(data.blackoutDates)) {
                    setBlackoutDates(data.blackoutDates);
                }
                if (data.holidayPreOrder && typeof data.holidayPreOrder === 'object') {
                    setHolidayPreOrder(prev => ({ ...prev, ...data.holidayPreOrder }));
                }
                if (Array.isArray(data.itemPrepRules)) {
                    setItemPrepRules(data.itemPrepRules);
                }
            })
            .catch(() => {
                // ignore abort or offline
            });
        return () => controller.abort();
    }, []);

    const handleSave = async (pauseDuration?: '20m' | '40m' | 'rest_of_day' | 'resume') => {
        if (saving) return;
        setSaving(true);
        setNotice(null);
        try {
            const res = await fetch('/api/kitchen-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    kitchenLoad,
                    ...(pauseDuration ? { pauseDuration } : {}),
                    leadTimeMinutes,
                    dailyCutoffMinutesBeforeClose,
                    maxDaysAhead,
                    maxOrdersPerSlot,
                    maxItemsPerSlot,
                    largeOrderItemThreshold,
                    blackoutDates,
                    holidayPreOrder,
                    itemPrepRules,
                }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setNotice({ ok: false, text: errData.error || 'Could not save pickup schedule.' });
                return;
            }
            const savedData = (await res.json().catch(() => ({}))) as {
                kitchenLoad?: KitchenLoadMode;
                pauseUntil?: string | null;
            };
            if (savedData.kitchenLoad) setKitchenLoad(savedData.kitchenLoad);
            if ('pauseUntil' in savedData) setPauseUntil(savedData.pauseUntil ?? null);
            setNotice({
                ok: true,
                text:
                    pauseDuration === '20m'
                        ? '⏸️ Online ordering snoozed for 20 minutes.'
                        : pauseDuration === '40m'
                          ? '⏸️ Online ordering snoozed for 40 minutes.'
                          : pauseDuration === 'rest_of_day'
                            ? '🛑 Online ordering paused for the rest of today.'
                            : pauseDuration === 'resume'
                              ? '▶️ Online ordering resumed.'
                              : `✓ Live on checkout: ${leadTimeMinutes}m lead time · ${dailyCutoffMinutesBeforeClose}m closing cutoff · ${maxDaysAhead}-day window · ${maxOrdersPerSlot}/slot.`,
            });
        } catch {
            setNotice({ ok: false, text: 'Could not reach server.' });
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className={styles.card} aria-labelledby="pickup-schedule-heading">
            <h2 id="pickup-schedule-heading" className={styles.cardTitle}>
                ⏱️ Pickup Lead Time, Daily Cutoff &amp; Booking Window
            </h2>
            <div className={styles.drawerForm}>
                <div className={styles.fieldRow}>
                    <span>Quick Snooze / Pause Online Ordering (Toast Style)</span>
                    <div className={styles.toolbar}>
                        <button
                            type="button"
                            className={styles.pill}
                            disabled={saving}
                            onClick={() => void handleSave('20m')}
                        >
                            ⏸️ Snooze 20 min
                        </button>
                        <button
                            type="button"
                            className={styles.pill}
                            disabled={saving}
                            onClick={() => void handleSave('40m')}
                        >
                            ⏸️ Snooze 40 min
                        </button>
                        <button
                            type="button"
                            className={styles.pill}
                            disabled={saving}
                            onClick={() => void handleSave('rest_of_day')}
                        >
                            🛑 Pause Rest of Day
                        </button>
                        {kitchenLoad === 'paused' && (
                            <button
                                type="button"
                                className={`${styles.pill} ${styles.pillActive}`}
                                disabled={saving}
                                onClick={() => void handleSave('resume')}
                            >
                                ▶️ Resume Now
                            </button>
                        )}
                    </div>
                    {kitchenLoad === 'paused' && pauseUntil && (
                        <span className={styles.varianceWarn}>
                            Paused until {formatPauseClock(pauseUntil)}
                        </span>
                    )}
                </div>

                <label className={styles.fieldRow}>
                    <span>Kitchen Load Mode</span>
                    <select
                        className={styles.input}
                        value={kitchenLoad}
                        onChange={e =>
                            setKitchenLoad(
                                e.target.value === 'busy' || e.target.value === 'paused' ? e.target.value : 'normal'
                            )
                        }
                    >
                        <option value="normal">🟢 Normal</option>
                        <option value="busy">🟡 Busy (+15 min buffer)</option>
                        <option value="paused">🔴 Paused (20 min hold)</option>
                    </select>
                </label>

                <label className={styles.fieldRow}>
                    <span>Minimum Pickup Lead Time</span>
                    <select
                        className={styles.input}
                        value={leadTimeMinutes}
                        onChange={e => setLeadTimeMinutes(Number(e.target.value))}
                    >
                        <option value={15}>15 minutes</option>
                        <option value={30}>30 minutes (default)</option>
                        <option value={45}>45 minutes</option>
                        <option value={60}>60 minutes (1 hr)</option>
                        <option value={90}>90 minutes (1.5 hrs)</option>
                        <option value={120}>120 minutes (2 hrs)</option>
                    </select>
                </label>

                <label className={styles.fieldRow}>
                    <span>Same-Day Ordering Cutoff (Before Close)</span>
                    <select
                        className={styles.input}
                        value={dailyCutoffMinutesBeforeClose}
                        onChange={e => setDailyCutoffMinutesBeforeClose(Number(e.target.value))}
                    >
                        <option value={30}>30 min before close</option>
                        <option value={60}>1 hour before close</option>
                        <option value={90}>1.5 hours before close</option>
                        <option value={120}>2 hours before close (default)</option>
                        <option value={180}>3 hours before close</option>
                    </select>
                </label>

                <label className={styles.fieldRow}>
                    <span>Days-Ahead Booking Window</span>
                    <select
                        className={styles.input}
                        value={maxDaysAhead}
                        onChange={e => setMaxDaysAhead(Number(e.target.value))}
                    >
                        <option value={7}>7 days ahead</option>
                        <option value={14}>14 days ahead (default)</option>
                        <option value={21}>21 days ahead</option>
                        <option value={30}>30 days ahead (Holiday Pre-Orders)</option>
                        <option value={45}>45 days ahead (Holiday Roasts)</option>
                    </select>
                </label>

                <label className={styles.fieldRow}>
                    <span>Max Orders per 15-Min Pickup Slot</span>
                    <input
                        type="number"
                        min={2}
                        max={30}
                        className={styles.input}
                        value={maxOrdersPerSlot}
                        onChange={e => setMaxOrdersPerSlot(Math.max(2, Math.min(30, Number(e.target.value) || 8)))}
                    />
                </label>

                <label className={styles.fieldRow}>
                    <span>Max Items per Pickup Slot (Item-Based Pacing)</span>
                    <input
                        type="number"
                        min={10}
                        max={250}
                        className={styles.input}
                        value={maxItemsPerSlot}
                        onChange={e => setMaxItemsPerSlot(Math.max(10, Math.min(250, Number(e.target.value) || 40)))}
                    />
                </label>

                <label className={styles.fieldRow}>
                    <span>Large-Order Extra Prep Threshold (+60 min buffer)</span>
                    <input
                        type="number"
                        min={4}
                        max={50}
                        className={styles.input}
                        value={largeOrderItemThreshold}
                        onChange={e =>
                            setLargeOrderItemThreshold(Math.max(4, Math.min(50, Number(e.target.value) || 12)))
                        }
                    />
                </label>

                <div className={styles.fieldRow}>
                    <span>Holiday Closures &amp; Blackout Dates ({blackoutDates.length})</span>
                    {blackoutDates.map((b, idx) => (
                        <div key={`${b.date}-${b.label}`} className={styles.lineRow}>
                            <span>
                                📅 {b.date} · {b.label} {b.repeatYearly ? '(Repeats Yearly)' : '(One-Time)'}
                            </span>
                            <button
                                type="button"
                                className={styles.pill}
                                onClick={() => setBlackoutDates(prev => prev.filter((_, i) => i !== idx))}
                            >
                                Remove
                            </button>
                        </div>
                    ))}
                    <div className={styles.toolbar}>
                        <input
                            type="date"
                            className={styles.input}
                            aria-label="Blackout date"
                            value={newBlackoutDate}
                            onChange={e => setNewBlackoutDate(e.target.value)}
                        />
                        <input
                            type="text"
                            className={styles.input}
                            aria-label="Holiday or closure name"
                            placeholder="e.g. Thanksgiving Day"
                            value={newBlackoutLabel}
                            onChange={e => setNewBlackoutLabel(e.target.value)}
                        />
                        <label className={styles.lineRow}>
                            <input
                                type="checkbox"
                                checked={newBlackoutYearly}
                                onChange={e => setNewBlackoutYearly(e.target.checked)}
                            />
                            <span>Repeat yearly</span>
                        </label>
                        <button
                            type="button"
                            className={styles.pill}
                            disabled={!newBlackoutDate}
                            onClick={() => {
                                if (!newBlackoutDate) return;
                                setBlackoutDates(prev => [
                                    ...prev,
                                    {
                                        date: newBlackoutDate,
                                        label: newBlackoutLabel.trim() || 'Shop Closed',
                                        repeatYearly: newBlackoutYearly,
                                    },
                                ]);
                                setNewBlackoutDate('');
                                setNewBlackoutLabel('');
                            }}
                        >
                            + Add Closure
                        </button>
                    </div>
                </div>

                <div className={styles.fieldRow}>
                    <span>⏱️ Per-Item Prep Time Rules ({itemPrepRules.length})</span>
                    {itemPrepRules.map((rule, idx) => (
                        <div key={`${rule.keyword}-${rule.prepMinutes}`} className={styles.lineRow}>
                            <span>
                                🥩 &ldquo;{rule.keyword}&rdquo; · {formatPrepDuration(rule.prepMinutes)} advance prep
                            </span>
                            <button
                                type="button"
                                className={styles.pill}
                                onClick={() => setItemPrepRules(prev => prev.filter((_, i) => i !== idx))}
                            >
                                Remove
                            </button>
                        </div>
                    ))}
                    <div className={styles.toolbar}>
                        <input
                            type="text"
                            className={styles.input}
                            aria-label="Item name or keyword"
                            placeholder="e.g. Prime Rib, Crown Roast, Stuffed"
                            value={newPrepKeyword}
                            onChange={e => setNewPrepKeyword(e.target.value)}
                        />
                        <select
                            className={styles.input}
                            aria-label="Required prep duration"
                            value={newPrepMinutes}
                            onChange={e => setNewPrepMinutes(Number(e.target.value))}
                        >
                            <option value={45}>45 minutes</option>
                            <option value={60}>1 hour</option>
                            <option value={90}>1.5 hours</option>
                            <option value={120}>2 hours</option>
                            <option value={240}>4 hours</option>
                            <option value={1440}>24 hours (1 day)</option>
                            <option value={2880}>48 hours (2 days)</option>
                        </select>
                        <button
                            type="button"
                            className={styles.pill}
                            disabled={!newPrepKeyword.trim()}
                            onClick={() => {
                                const kw = newPrepKeyword.trim();
                                if (!kw) return;
                                setItemPrepRules(prev => [
                                    ...prev.filter(r => r.keyword.toLowerCase() !== kw.toLowerCase()),
                                    { keyword: kw, prepMinutes: newPrepMinutes },
                                ]);
                                setNewPrepKeyword('');
                            }}
                        >
                            + Add Item Prep Rule
                        </button>
                    </div>
                </div>

                <div className={styles.fieldRow}>
                    <label className={styles.lineRow}>
                        <input
                            type="checkbox"
                            checked={holidayPreOrder.enabled}
                            onChange={e =>
                                setHolidayPreOrder(prev => ({ ...prev, enabled: e.target.checked }))
                            }
                        />
                        <strong>🦃 Enable Holiday Pre-Order Mode (Turkey, Prime Rib, Ham &amp; Crown Roast)</strong>
                    </label>
                    {holidayPreOrder.enabled && (
                        <div className={styles.drawerForm}>
                            <label className={styles.fieldRow}>
                                <span>Holiday Campaign Name</span>
                                <input
                                    type="text"
                                    className={styles.input}
                                    value={holidayPreOrder.name}
                                    onChange={e =>
                                        setHolidayPreOrder(prev => ({ ...prev, name: e.target.value }))
                                    }
                                />
                            </label>
                            <div className={styles.toolbar}>
                                <label className={styles.fieldRow}>
                                    <span>Order Cutoff Date</span>
                                    <input
                                        type="date"
                                        className={styles.input}
                                        value={holidayPreOrder.orderCutoffDate}
                                        onChange={e =>
                                            setHolidayPreOrder(prev => ({
                                                ...prev,
                                                orderCutoffDate: e.target.value,
                                            }))
                                        }
                                    />
                                </label>
                                <label className={styles.fieldRow}>
                                    <span>Pickup Window Start</span>
                                    <input
                                        type="date"
                                        className={styles.input}
                                        value={holidayPreOrder.pickupStartDate}
                                        onChange={e =>
                                            setHolidayPreOrder(prev => ({
                                                ...prev,
                                                pickupStartDate: e.target.value,
                                            }))
                                        }
                                    />
                                </label>
                                <label className={styles.fieldRow}>
                                    <span>Pickup Window End</span>
                                    <input
                                        type="date"
                                        className={styles.input}
                                        value={holidayPreOrder.pickupEndDate}
                                        onChange={e =>
                                            setHolidayPreOrder(prev => ({
                                                ...prev,
                                                pickupEndDate: e.target.value,
                                            }))
                                        }
                                    />
                                </label>
                                <label className={styles.fieldRow}>
                                    <span>Holiday Deposit ($)</span>
                                    <input
                                        type="number"
                                        min={0}
                                        max={500}
                                        className={styles.input}
                                        value={holidayPreOrder.depositDollars}
                                        onChange={e =>
                                            setHolidayPreOrder(prev => ({
                                                ...prev,
                                                depositDollars: Math.max(0, Math.min(500, Number(e.target.value) || 0)),
                                            }))
                                        }
                                    />
                                </label>
                            </div>
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    className={styles.saveBtn}
                    disabled={saving}
                    onClick={() => void handleSave()}
                >
                    {saving ? 'Saving Schedule…' : '💾 Save Pickup Schedule Rules'}
                </button>
                {notice && (
                    <span className={notice.ok ? styles.varianceOk : styles.varianceWarn}>{notice.text}</span>
                )}
            </div>
        </section>
    );
}
