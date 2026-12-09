'use client';

import { useEffect, useState, type FormEvent } from 'react';
import styles from './StaffAuditPanel.module.css';

type StaffRole = 'owner' | 'manager' | 'butcher' | 'cashier';

interface StaffItem {
    _id: string;
    name: string;
    username?: string;
    role: StaffRole;
    store?: string;
    photoUrl?: string;
}

interface CompletedOrderRow {
    _id: string;
    orderNumber?: string;
    total?: number;
    weighedData?: { finalTotal?: number };
    metadata?: {
        customer_name?: string;
        store_id?: string;
        completed_by?: string;
        completed_at?: string;
    };
    customer?: { name?: string };
}

interface AuditEntry {
    _id: string;
    actorName: string;
    actorRole: StaffRole;
    action: string;
    target: string;
    details?: string;
    createdAt: string;
}

const ROLE_PERMISSIONS: Record<StaffRole, string> = {
    owner: 'Full access · Weigh, charge, refunds, voids & staff PINs',
    manager: 'Weigh, charge, refunds & voids',
    butcher: 'Weigh orders & mark Ready for Pickup (no refunds/voids)',
    cashier: 'Pickup & Pay balance charges (no refunds/voids)',
};

const ACTION_LABELS: Record<string, string> = {
    charge_balance: '💳 Charged Card',
    charge_failed: '❌ Card Charge Failed',
    balance_refund: '↩️ Overpayment Refund',
    counter_payment: '🏪 Paid at Counter',
    pay_link_sent: '📱 Pay Link Sent',
    closeout_logged: '📊 End-of-Day Close-Out',
    pickup_schedule_updated: '⏱️ Pickup Schedule Updated',
    partial_refund: '↩️ Partial Refund',
    full_refund: '↩️ Full Refund',
    void: '🚫 Voided Order',
    weigh_and_ready: '⚖️ Weighed & Ready',
    manual_weight_override: '🔓 Manual Weight Override',
    order_items_updated: '🛒 Ticket Edited',
    order_status: '📦 Status Updated',
    staff_pin_switch: '🔐 Counter PIN Switch',
    staff_login: '🔑 Staff PIN Login',
    staff_created: '➕ Staff Added',
    staff_signup_completed: '🪪 Employee Signed Up',
    staff_removed: '🗑️ Staff Removed',
    sms_opt_out: '🔕 SMS Opt-Out (STOP)',
    sms_opt_in: '🔔 SMS Re-Subscribed (START)',
    backup_exported: '💾 Full Data Export',
    customer_list_exported: '📋 Customer CSV Export',
    customer_lookup: '🔎 Counter Customer Lookup',
    customer_data_exported: '📦 Customer Self-Export',
    customer_data_deleted: '🧹 Customer Self-Delete',
    guest_orders_anonymized: '🛡️ 24-Mo Guest Clean-Up',
    safety_test_alert: '🔔 Safety Test Alert',
};

const LOG_DATE_FMT = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
});

export default function StaffAuditPanel() {
    const [loading, setLoading] = useState(true);
    const [activeActor, setActiveActor] = useState<{ name: string; role: StaffRole }>({
        name: 'Admin',
        role: 'owner',
    });
    const [staff, setStaff] = useState<StaffItem[]>([]);
    const [logs, setLogs] = useState<AuditEntry[]>([]);
    const [completedOrders, setCompletedOrders] = useState<CompletedOrderRow[]>([]);

    // PIN switch form
    const [pinInput, setPinInput] = useState('');
    const [pinMsg, setPinMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [pinBusy, setPinBusy] = useState(false);

    // Add staff form
    const [newName, setNewName] = useState('');
    const [newUsername, setNewUsername] = useState('');
    const [newRole, setNewRole] = useState<StaffRole>('butcher');
    const [newPin, setNewPin] = useState('');
    const [addMsg, setAddMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [addBusy, setAddBusy] = useState(false);
    const [inviteMsg, setInviteMsg] = useState<string | null>(null);

    const refresh = async () => {
        try {
            const res = await fetch('/api/admin/staff-audit');
            if (!res.ok) return;
            const data: {
                activeActor?: { name: string; role: StaffRole };
                staff?: StaffItem[];
                logs?: AuditEntry[];
                completedOrders?: CompletedOrderRow[];
            } = await res.json();
            if (data.activeActor) setActiveActor(data.activeActor);
            if (Array.isArray(data.staff)) setStaff(data.staff);
            if (Array.isArray(data.logs)) setLogs(data.logs);
            if (Array.isArray(data.completedOrders)) setCompletedOrders(data.completedOrders);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        void refresh();
    }, []);

    const handleSwitchPin = async (e: FormEvent) => {
        e.preventDefault();
        if (pinBusy) return;
        setPinBusy(true);
        setPinMsg(null);
        try {
            const res = await fetch('/api/admin/staff-audit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'verify_pin', pin: pinInput }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setPinMsg({ ok: false, text: errData.error || 'Invalid staff PIN.' });
                return;
            }
            const data: { activeActor?: { name: string; role: StaffRole } } = await res.json();
            if (data.activeActor) setActiveActor(data.activeActor);
            setPinInput('');
            setPinMsg({
                ok: true,
                text: `Switched active counter operator to ${data.activeActor?.name} (${data.activeActor?.role}).`,
            });
            void refresh();
        } finally {
            setPinBusy(false);
        }
    };

    const handleCreateStaff = async (e: FormEvent) => {
        e.preventDefault();
        if (addBusy) return;
        setAddBusy(true);
        setAddMsg(null);
        try {
            const res = await fetch('/api/admin/staff-audit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'create_staff',
                    name: newName,
                    username: newUsername,
                    role: newRole,
                    pin: newPin,
                }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setAddMsg({ ok: false, text: errData.error || 'Could not add staff member.' });
                return;
            }
            setNewName('');
            setNewUsername('');
            setNewPin('');
            setAddMsg({ ok: true, text: 'Staff PIN created.' });
            void refresh();
        } finally {
            setAddBusy(false);
        }
    };

    const handleCopyInviteLink = async () => {
        setInviteMsg(null);
        try {
            const res = await fetch('/api/admin/staff-audit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'create_invite_link' }),
            });
            if (!res.ok) {
                const errData: { error?: string } = await res.json().catch(() => ({}));
                setInviteMsg(errData.error || 'Could not generate invite link.');
                return;
            }
            const data: { url?: string } = await res.json().catch(() => ({}));
            if (data.url && navigator.clipboard) {
                await navigator.clipboard.writeText(data.url);
                setInviteMsg('✓ Copied 7-day employee sign-up link to clipboard!');
            } else if (data.url) {
                setInviteMsg(data.url);
            }
        } catch {
            setInviteMsg('Could not reach server.');
        }
    };

    const handleDeleteStaff = async (staffId: string) => {
        const res = await fetch('/api/admin/staff-audit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'delete_staff', staffId }),
        });
        if (res.ok) {
            void refresh();
        }
    };

    if (loading) {
        return <div className={styles.empty}>Loading Staff PINs &amp; Audit Log…</div>;
    }

    return (
        <div className={styles.wrap}>
            <div className={styles.topGrid}>
                <section className={styles.card} aria-labelledby="counter-pin-heading">
                    <h2 id="counter-pin-heading" className={styles.cardTitle}>
                        🔐 Active Counter Operator (PIN Switch)
                    </h2>
                    <p className={styles.cardSub}>
                        Every scale weight, card charge, refund, and void is logged under the active operator. Only{' '}
                        <strong>Owner</strong> and <strong>Manager</strong> PINs can issue refunds or void orders.
                    </p>
                    <div className={styles.activeBadge}>
                        <span>🟢 Active: {activeActor.name}</span>
                        <span className={styles.rolePill}>{activeActor.role}</span>
                    </div>
                    <form onSubmit={handleSwitchPin} className={styles.formRow}>
                        <input
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            className={styles.input}
                            aria-label="Enter 4 to 6 digit staff PIN"
                            placeholder="Enter 4–6 digit PIN to switch operator…"
                            value={pinInput}
                            onChange={e => setPinInput(e.target.value.replace(/\D/g, ''))}
                        />
                        <button type="submit" className={styles.primaryBtn} disabled={pinBusy || pinInput.length < 4}>
                            {pinBusy ? 'Checking…' : 'Switch Operator'}
                        </button>
                    </form>
                    {pinMsg && <div className={pinMsg.ok ? styles.msgOk : styles.msgErr}>{pinMsg.text}</div>}
                    <div className={styles.formRow}>
                        <button type="button" className={styles.primaryBtn} onClick={() => void handleCopyInviteLink()}>
                            🔗 Copy New Employee Sign-Up Link (7-Day Invite)
                        </button>
                    </div>
                    {inviteMsg && <div className={styles.msgOk}>{inviteMsg}</div>}
                    <div className={styles.formRow}>
                        {activeActor.role === 'owner' && (
                            <a className={styles.primaryBtn} href="/api/admin/backup" download>
                                ⬇ Download All Data (Owner Only)
                            </a>
                        )}
                        {(activeActor.role === 'owner' || activeActor.role === 'manager') && (
                            <a className={styles.primaryBtn} href="/api/admin/customers?format=csv" download>
                                📋 Export Customer List CSV (Manager+)
                            </a>
                        )}
                    </div>
                    <p className={styles.msgOk} style={{ opacity: 0.75 }}>
                        Saves orders, customers, products, gift cards, staff (no PINs), stock history and the audit log as one file. Each download is recorded in the audit log.
                    </p>
                </section>

                <section className={styles.card} aria-labelledby="add-staff-heading">
                    <h2 id="add-staff-heading" className={styles.cardTitle}>
                        ➕ Add Staff Member &amp; PIN
                    </h2>
                    <p className={styles.cardSub}>
                        Assign each butcher, cashier, or manager a 4–6 digit PIN (stored securely hashed in Sanity).
                    </p>
                    <form onSubmit={handleCreateStaff} className={styles.formRow}>
                        <input
                            type="text"
                            className={styles.input}
                            aria-label="Staff member name"
                            placeholder="Name (e.g. Sean Hofherr)"
                            value={newName}
                            onChange={e => setNewName(e.target.value)}
                            required
                        />
                        <input
                            type="text"
                            className={styles.input}
                            aria-label="Staff login username"
                            placeholder="Username (e.g. butcher)"
                            value={newUsername}
                            onChange={e => setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                            required
                        />
                        <select
                            className={styles.select}
                            aria-label="Staff role"
                            value={newRole}
                            onChange={e => setNewRole(e.target.value as StaffRole)}
                        >
                            <option value="owner">Owner</option>
                            <option value="manager">Manager</option>
                            <option value="butcher">Butcher</option>
                            <option value="cashier">Cashier</option>
                        </select>
                        <input
                            type="password"
                            inputMode="numeric"
                            maxLength={6}
                            className={styles.input}
                            aria-label="Assign 4 to 6 digit PIN"
                            placeholder="4–6 digit PIN"
                            value={newPin}
                            onChange={e => setNewPin(e.target.value.replace(/\D/g, ''))}
                            required
                        />
                        <button type="submit" className={styles.primaryBtn} disabled={addBusy || !newName.trim() || newPin.length < 4}>
                            {addBusy ? 'Saving…' : 'Add PIN'}
                        </button>
                    </form>
                    {addMsg && <div className={addMsg.ok ? styles.msgOk : styles.msgErr}>{addMsg.text}</div>}
                </section>
            </div>

            <section className={styles.card} aria-labelledby="staff-roster-heading">
                <h2 id="staff-roster-heading" className={styles.cardTitle}>
                    👥 Staff Roster &amp; Role Permissions ({staff.length})
                </h2>
                {staff.length === 0 ? (
                    <div className={styles.empty}>No staff PINs created yet. Add your first staff member above.</div>
                ) : (
                    <div className={styles.staffList}>
                        {staff.map(member => (
                            <div key={member._id} className={styles.staffRow}>
                                <div className={styles.staffInfo}>
                                    {member.photoUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={member.photoUrl} alt="" width={36} height={36} style={{ borderRadius: '50%', objectFit: 'cover' }} />
                                    ) : null}
                                    <span className={styles.staffName}>{member.name}</span>
                                    {member.username && <span className={styles.rolePerms}>@{member.username}</span>}
                                    <span className={styles.rolePill}>{member.role}</span>
                                    <span className={styles.rolePerms}>{ROLE_PERMISSIONS[member.role]}</span>
                                </div>
                                <label className={styles.deleteBtn} style={{ cursor: 'pointer' }}>
                                    📷 {member.photoUrl ? 'Change photo' : 'Add face photo'}
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        style={{ display: 'none' }}
                                        onChange={async e => {
                                            const file = e.target.files?.[0];
                                            e.target.value = '';
                                            if (!file) return;
                                            const fd = new FormData();
                                            fd.append('staffId', member._id);
                                            fd.append('file', file);
                                            const res = await fetch('/api/admin/staff-photo', { method: 'POST', body: fd });
                                            if (!res.ok) {
                                                const errData = await res.json().catch(() => ({}));
                                                window.alert(errData.error || 'Could not save the photo.');
                                                return;
                                            }
                                            const data = await res.json().catch(() => ({}));
                                            setStaff(prev => prev.map(m => (m._id === member._id ? { ...m, photoUrl: data.photoUrl } : m)));
                                        }}
                                    />
                                </label>
                                <button
                                    type="button"
                                    className={styles.deleteBtn}
                                    onClick={() => void handleDeleteStaff(member._id)}
                                >
                                    Remove
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <section className={styles.card} aria-labelledby="completed-by-heading">
                <h2 id="completed-by-heading" className={styles.cardTitle}>
                    ✅ Orders Completed by Employee ({completedOrders.length})
                </h2>
                {completedOrders.length === 0 ? (
                    <div className={styles.empty}>
                        No completed orders yet. Every order finished behind the counter will log the employee PIN here.
                    </div>
                ) : (
                    <div className={styles.tableWrap}>
                        <table className={styles.auditTable}>
                            <thead>
                                <tr>
                                    <th scope="col">Order #</th>
                                    <th scope="col">Customer</th>
                                    <th scope="col">Completed By (PIN)</th>
                                    <th scope="col">Store</th>
                                    <th scope="col">Total</th>
                                    <th scope="col">Completed At</th>
                                </tr>
                            </thead>
                            <tbody>
                                {completedOrders.map(ord => {
                                    const num = ord.orderNumber || ord._id.slice(-6).toUpperCase();
                                    const custName = ord.metadata?.customer_name || ord.customer?.name || 'Guest';
                                    const totalDollars =
                                        typeof ord.weighedData?.finalTotal === 'number' && ord.weighedData.finalTotal > 0
                                            ? ord.weighedData.finalTotal
                                            : typeof ord.total === 'number'
                                              ? ord.total / 100
                                              : 0;
                                    return (
                                        <tr key={ord._id}>
                                            <td><strong>#{num}</strong></td>
                                            <td>{custName}</td>
                                            <td>
                                                <strong>{ord.metadata?.completed_by || 'Admin (Legacy)'}</strong>
                                            </td>
                                            <td>{ord.metadata?.store_id === 'depot' ? 'The Depot' : 'Butcher Shop'}</td>
                                            <td>${totalDollars.toFixed(2)}</td>
                                            <td>
                                                {ord.metadata?.completed_at
                                                    ? LOG_DATE_FMT.format(new Date(ord.metadata.completed_at))
                                                    : '—'}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <section className={styles.card} aria-labelledby="audit-log-heading">
                <h2 id="audit-log-heading" className={styles.cardTitle}>
                    📋 Live Counter &amp; Payment Audit Log ({logs.length})
                </h2>
                {logs.length === 0 ? (
                    <div className={styles.empty}>
                        No audit events yet. Scale weights, card charges, refunds, voids, and PIN switches will appear here automatically.
                    </div>
                ) : (
                    <div className={styles.tableWrap}>
                        <table className={styles.auditTable}>
                            <thead>
                                <tr>
                                    <th scope="col">Time</th>
                                    <th scope="col">Staff Member</th>
                                    <th scope="col">Action</th>
                                    <th scope="col">Target</th>
                                    <th scope="col">Details</th>
                                </tr>
                            </thead>
                            <tbody>
                                {logs.map(entry => (
                                    <tr key={entry._id}>
                                        <td>{LOG_DATE_FMT.format(new Date(entry.createdAt))}</td>
                                        <td>
                                            <strong>{entry.actorName}</strong>{' '}
                                            <span className={styles.rolePill}>{entry.actorRole}</span>
                                        </td>
                                        <td>
                                            <span className={styles.actionTag}>
                                                {ACTION_LABELS[entry.action] || entry.action}
                                            </span>
                                        </td>
                                        <td>{entry.target}</td>
                                        <td>{entry.details || '—'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
