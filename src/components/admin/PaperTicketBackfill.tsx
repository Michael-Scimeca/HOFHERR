'use client';

import { useState } from 'react';

interface Row {
    id: string;
    name: string;
    price: string;
    qty: string;
}

let rowSeq = 0;
const emptyRow = (): Row => ({ id: `pt-row-${++rowSeq}`, name: '', price: '', qty: '1' });
const box: React.CSSProperties = {
    marginTop: 16,
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 10,
    padding: 14,
    background: 'rgba(255,255,255,0.03)',
};
const input: React.CSSProperties = {
    background: '#0b0b0b',
    color: '#fff',
    border: '1px solid rgba(255,255,255,0.18)',
    borderRadius: 6,
    padding: '8px 10px',
    fontSize: 14,
    minWidth: 0,
};

/**
 * Enter a sale that was rung up on a numbered paper ticket while the system was down.
 * It is saved at the ticket's original time, tagged as a paper ticket, and never charges a card.
 */
export default function PaperTicketBackfill() {
    const [open, setOpen] = useState(false);
    const [ticket, setTicket] = useState('');
    const [when, setWhen] = useState('');
    const [store, setStore] = useState<'butcher' | 'depot'>('butcher');
    const [tender, setTender] = useState<'cash' | 'card'>('cash');
    const [piId, setPiId] = useState('');
    const [rows, setRows] = useState<Row[]>([emptyRow(), emptyRow(), emptyRow()]);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

    const setRow = (i: number, patch: Partial<Row>) => setRows(r => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

    async function submit() {
        setMsg(null);
        const items = rows
            .filter(r => r.name.trim() && r.price.trim())
            .map(r => ({ name: r.name.trim(), unitPrice: r.price.trim().startsWith('$') ? r.price.trim() : `$${r.price.trim()}`, qty: Number(r.qty) || 1 }));
        if (items.length === 0) return setMsg({ ok: false, text: 'Add at least one item with a price.' });
        setBusy(true);
        try {
            const res = await fetch('/api/admin/instore-order', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    backfill: true,
                    paperTicketNumber: ticket,
                    occurredAt: when ? new Date(when).toISOString() : '',
                    storeId: store,
                    tender,
                    stripePaymentId: tender === 'card' ? piId : '',
                    items,
                }),
            });
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                return setMsg({ ok: false, text: errData.error || 'Could not save the ticket.' });
            }
            const data = await res.json().catch(() => ({}));
            setMsg({ ok: true, text: `Saved ${data.orderNumber}: ${data.totalFormatted}` });
            setTicket('');
            setPiId('');
            setRows([emptyRow(), emptyRow(), emptyRow()]);
        } catch {
            setMsg({ ok: false, text: 'Could not reach the server. Try again.' });
        } finally {
            setBusy(false);
        }
    }

    return (
        <div style={box}>
            <button type="button" onClick={() => setOpen(o => !o)} style={{ ...input, cursor: 'pointer', fontWeight: 700 }}>
                {open ? '▾' : '▸'} Enter a paper ticket (system was down)
            </button>
            {open && (
                <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input style={input} placeholder="Ticket number (e.g. NF-0001)" value={ticket} onChange={e => setTicket(e.target.value)} />
                        <input style={input} type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} aria-label="Ticket date and time" />
                        <select style={input} value={store} onChange={e => setStore(e.target.value as 'butcher' | 'depot')} aria-label="Store">
                            <option value="butcher">The Butcher Shop</option>
                            <option value="depot">The Depot</option>
                        </select>
                        <select style={input} value={tender} onChange={e => setTender(e.target.value as 'cash' | 'card')} aria-label="Paid by">
                            <option value="cash">Cash</option>
                            <option value="card">Card (already charged)</option>
                        </select>
                    </div>
                    {tender === 'card' && (
                        <input style={input} placeholder="Stripe payment ID, starts with pi_ (optional)" value={piId} onChange={e => setPiId(e.target.value)} />
                    )}
                    {rows.map((r, i) => (
                        <div key={r.id} style={{ display: 'flex', gap: 8 }}>
                            <input style={{ ...input, flex: 3 }} placeholder="Item" value={r.name} onChange={e => setRow(i, { name: e.target.value })} />
                            <input style={{ ...input, flex: 1 }} placeholder="Price, e.g. 12.99/lb" value={r.price} onChange={e => setRow(i, { price: e.target.value })} />
                            <input style={{ ...input, width: 64 }} placeholder="Qty" inputMode="decimal" value={r.qty} onChange={e => setRow(i, { qty: e.target.value })} />
                        </div>
                    ))}
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <button type="button" style={{ ...input, cursor: 'pointer' }} onClick={() => setRows(r => [...r, emptyRow()])}>+ Add item</button>
                        <button type="button" style={{ ...input, cursor: 'pointer', background: '#8b1a1a', fontWeight: 700 }} onClick={submit} disabled={busy}>
                            {busy ? 'Saving…' : 'Save paper ticket'}
                        </button>
                        {msg && <span role="status" style={{ color: msg.ok ? '#7bd88f' : '#ff8a8a', fontSize: 13 }}>{msg.text}</span>}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.7 }}>
                        Saved at the ticket&apos;s time and marked as a paper ticket. It never charges a card. For weighed items, type the price already worked out from the scale label.
                    </div>
                </div>
            )}
        </div>
    );
}
