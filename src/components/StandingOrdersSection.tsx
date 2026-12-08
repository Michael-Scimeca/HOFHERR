'use client';

import { useEffect, useState } from 'react';
import Toggle from '@/components/Toggle';
import { usePageTransition } from '@/components/PageTransition';
import styles from './StandingOrdersSection.module.css';

export interface StandingOrderItemLike {
    name: string;
    price?: string | number;
    qty?: number;
    note?: string;
}

export interface PastOrderOption {
    _id: string;
    orderNumber?: string;
    storeId?: string;
    items: StandingOrderItemLike[];
}

interface StandingOrderDoc {
    _id: string;
    label: string;
    cadence: 'weekly' | 'biweekly' | 'monthly';
    pickupDay: string;
    storeId: 'butcher' | 'depot';
    active: boolean;
    items: { name: string; price: string; qty: number; note?: string }[];
}

interface StandingOrdersSectionProps {
    pastOrders: PastOrderOption[];
}

const CADENCE_LABELS: Record<string, string> = {
    weekly: 'Weekly',
    biweekly: 'Every 2 Weeks',
    monthly: 'Monthly',
};

export default function StandingOrdersSection({ pastOrders }: StandingOrdersSectionProps) {
    const { navigateTo } = usePageTransition();
    const [standingOrders, setStandingOrders] = useState<StandingOrderDoc[]>([]);
    const [showBuilder, setShowBuilder] = useState(false);
    const [sourceOrderId, setSourceOrderId] = useState(pastOrders[0]?._id || '');
    const [label, setLabel] = useState('My Friday Usual');
    const [cadence, setCadence] = useState<'weekly' | 'biweekly' | 'monthly'>('weekly');
    const [pickupDay, setPickupDay] = useState('Friday');
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState('');

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const res = await fetch('/api/standing-orders');
                if (!res.ok) return;
                const data = (await res.json()) as { standingOrders?: StandingOrderDoc[] };
                if (!cancelled && Array.isArray(data.standingOrders)) {
                    setStandingOrders(data.standingOrders);
                }
            } catch {
                // ignore
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, []);

    const handleSaveStandingOrder = async () => {
        const picked = pastOrders.find(o => o._id === (sourceOrderId || pastOrders[0]?._id));
        if (!picked || !picked.items?.length) {
            setNotice('Place an order first to save it as a standing order.');
            return;
        }
        setSaving(true);
        setNotice('');
        try {
            const res = await fetch('/api/standing-orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    label: label.trim() || 'My Usual',
                    cadence,
                    pickupDay,
                    storeId: picked.storeId === 'depot' ? 'depot' : 'butcher',
                    items: picked.items.map(it => ({
                        name: it.name,
                        price: typeof it.price === 'number' ? `$${it.price.toFixed(2)}` : String(it.price || '$0.00'),
                        qty: it.qty || 1,
                        note: it.note,
                    })),
                }),
            });
            if (!res.ok) {
                const err = (await res.json().catch(() => ({}))) as { error?: string };
                setNotice(err.error || 'Could not save standing order.');
                return;
            }
            const data = (await res.json()) as { standingOrder?: StandingOrderDoc };
            if (data.standingOrder) {
                setStandingOrders(prev => [data.standingOrder!, ...prev]);
            }
            setShowBuilder(false);
            setNotice(`Saved "${label.trim() || 'My Usual'}" ✓`);
        } catch {
            setNotice('Network error saving standing order.');
        } finally {
            setSaving(false);
        }
    };

    const handleToggleActive = async (order: StandingOrderDoc) => {
        const nextActive = !order.active;
        setStandingOrders(prev => prev.map(o => (o._id === order._id ? { ...o, active: nextActive } : o)));
        try {
            const res = await fetch('/api/standing-orders', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: order._id, active: nextActive }),
            });
            if (!res.ok) {
                setStandingOrders(prev => prev.map(o => (o._id === order._id ? { ...o, active: order.active } : o)));
            }
        } catch {
            setStandingOrders(prev => prev.map(o => (o._id === order._id ? { ...o, active: order.active } : o)));
        }
    };

    const handleDelete = async (id: string) => {
        setStandingOrders(prev => prev.filter(o => o._id !== id));
        try {
            await fetch(`/api/standing-orders?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
        } catch {
            // ignore
        }
    };

    const handleOneTapOrderNow = (order: StandingOrderDoc) => {
        const store = order.storeId === 'depot' ? 'depot' : 'butcher';
        const cartKey = store === 'depot' ? 'hofherr_cart_depot' : 'hofherr_cart_butcher';
        const cartItems = order.items.map(it => ({
            name: it.name,
            price: it.price,
            qty: it.qty,
            note: it.note || '',
        }));
        try {
            localStorage.setItem(cartKey, JSON.stringify(cartItems));
            localStorage.setItem('hofherr_cart', JSON.stringify(cartItems));
            localStorage.setItem('hofherr_active_store', store);
        } catch {
            // ignore storage errors
        }
        navigateTo(`/checkout?store=${store}`);
    };

    return (
        <section className={styles.card} aria-labelledby="standing-orders-heading">
            <div className={styles.headerRow}>
                <div>
                    <span className={styles.kicker}>Repeat Butcher Favorites</span>
                    <h3 id="standing-orders-heading" className={styles.title}>
                        My Usual &amp; Standing Orders
                    </h3>
                    <p className={styles.sub}>
                        Save your weekly or monthly cuts for 1-tap checkout — pause or adjust anytime.
                    </p>
                </div>
                {pastOrders.length > 0 && (
                    <button
                        type="button"
                        className={styles.btnGold}
                        onClick={() => setShowBuilder(prev => !prev)}
                    >
                        {showBuilder ? '✕ Close' : '+ Save Past Order as Standing Order'}
                    </button>
                )}
            </div>

            {notice && <div className={styles.msg}>{notice}</div>}

            {showBuilder && pastOrders.length > 0 && (
                <div className={styles.createForm}>
                    <label className={styles.field}>
                        <span className={styles.label}>Nickname</span>
                        <input
                            type="text"
                            className={styles.input}
                            value={label}
                            onChange={e => setLabel(e.target.value)}
                            placeholder="e.g. Friday Steak Night"
                        />
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Copy From Order</span>
                        <select
                            className={styles.select}
                            value={sourceOrderId || pastOrders[0]?._id}
                            onChange={e => setSourceOrderId(e.target.value)}
                        >
                            {pastOrders.slice(0, 10).map(o => (
                                <option key={o._id} value={o._id}>
                                    #{o.orderNumber || o._id.slice(-6).toUpperCase()} ({o.items.length}{' '}
                                    {o.items.length === 1 ? 'item' : 'items'})
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Cadence</span>
                        <select
                            className={styles.select}
                            value={cadence}
                            onChange={e => setCadence(e.target.value as 'weekly' | 'biweekly' | 'monthly')}
                        >
                            <option value="weekly">Weekly</option>
                            <option value="biweekly">Every 2 Weeks</option>
                            <option value="monthly">Monthly</option>
                        </select>
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Preferred Day</span>
                        <select
                            className={styles.select}
                            value={pickupDay}
                            onChange={e => setPickupDay(e.target.value)}
                        >
                            <option value="Tuesday">Tuesday</option>
                            <option value="Wednesday">Wednesday</option>
                            <option value="Thursday">Thursday</option>
                            <option value="Friday">Friday</option>
                            <option value="Saturday">Saturday</option>
                            <option value="Sunday">Sunday</option>
                        </select>
                    </label>
                    <div className={styles.field}>
                        <span className={styles.label}>Save</span>
                        <button
                            type="button"
                            className={styles.btnPrimary}
                            disabled={saving}
                            onClick={handleSaveStandingOrder}
                        >
                            {saving ? 'Saving…' : 'Save Standing Order'}
                        </button>
                    </div>
                </div>
            )}

            {standingOrders.length > 0 && (
                <div className={styles.list}>
                    {standingOrders.map(so => (
                        <div
                            key={so._id}
                            className={`${styles.orderRow} ${!so.active ? styles.orderRowPaused : ''}`}
                        >
                            <div className={styles.orderInfo}>
                                <div className={styles.orderNameRow}>
                                    <span className={styles.orderName}>{so.label}</span>
                                    <span className={styles.cadenceBadge}>
                                        {CADENCE_LABELS[so.cadence] || so.cadence} · {so.pickupDay} ·{' '}
                                        {so.storeId === 'depot' ? 'Depot' : 'Butcher Shop'}
                                    </span>
                                </div>
                                <span className={styles.itemsPreview}>
                                    {so.items.map(i => `${i.qty}× ${i.name}`).join(', ')}
                                </span>
                            </div>
                            <div className={styles.actions}>
                                <Toggle
                                    size="sm"
                                    checked={so.active}
                                    onChange={() => handleToggleActive(so)}
                                    label={so.active ? 'Active' : 'Paused'}
                                />
                                <button
                                    type="button"
                                    className={styles.btnPrimary}
                                    onClick={() => handleOneTapOrderNow(so)}
                                >
                                    1-Tap Order Now →
                                </button>
                                <button
                                    type="button"
                                    className={styles.btnGhost}
                                    aria-label={`Remove standing order ${so.label}`}
                                    onClick={() => handleDelete(so._id)}
                                >
                                    ✕
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}

