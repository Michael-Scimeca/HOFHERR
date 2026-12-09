'use client';

import { useMemo, useState } from 'react';
import { computeIllinoisRteDateMark, parseNumericPrice } from '@/lib/stockInventory';
import styles from './InventoryOperationsPanels.module.css';

export interface InventoryOpProduct {
    _id: string;
    name: string;
    price: string;
    store?: string;
    categoryName?: string;
    stockQuantity?: number;
    stockUnit?: 'each' | 'lb';
    stockLbs?: number;
    avgWeightLb?: number;
    butcherStock?: number;
    depotStock?: number;
    incomingDepotStock?: number;
    unitCost?: number;
    madeOnDate?: string;
    isRteTcs?: boolean;
}

export interface StockLedgerEntry {
    _id: string;
    productName: string;
    store?: string;
    reason: string;
    deltaQty: number;
    deltaLbs?: number;
    previousQty: number;
    newQty: number;
    actor: string;
    note?: string;
    createdAt: string;
}

export interface StockTransferEntry {
    _id: string;
    productName: string;
    fromStore: string;
    toStore: string;
    qty: number;
    status: string;
    createdBy?: string;
    receivedBy?: string;
    note?: string;
    createdAt: string;
    receivedAt?: string;
}

export interface GrindLogEntry {
    _id: string;
    batchCode: string;
    sourceMaterials: string;
    supplierEstNumbers: string;
    supplierLotNumbers: string;
    supplierPackDates?: string;
    carryoverLot?: string;
    grindStartTime: string;
    equipmentCleanTime?: string;
    operator: string;
    notes?: string;
    createdAt: string;
}

export interface ReceivedLotEntry {
    _id: string;
    productName: string;
    supplier: string;
    establishmentNumber?: string;
    lotNumber?: string;
    packDate?: string;
    qty: number;
    lbs?: number;
    unitCost?: number;
    store?: string;
    receivedBy?: string;
    createdAt: string;
}

export interface CoolerTempLogEntry {
    _id: string;
    unitName: string;
    unitType: 'cooler' | 'dry_age' | 'freezer' | 'hot_case';
    store: 'butcher' | 'depot';
    tempF: number;
    inRange: boolean;
    operator: string;
    notes?: string;
    createdAt: string;
}

interface InventoryOperationsPanelsProps {
    mode: 'ledger' | 'counts' | 'compliance';
    products: InventoryOpProduct[];
    stockLedger: StockLedgerEntry[];
    transferOrders: StockTransferEntry[];
    grindLogs: GrindLogEntry[];
    receivedLots: ReceivedLotEntry[];
    coolerTempLogs?: CoolerTempLogEntry[];
    onRefresh: () => Promise<void>;
}

function formatShortTimestamp(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function InventoryOperationsPanels({
    mode,
    products,
    stockLedger,
    transferOrders,
    grindLogs,
    receivedLots,
    coolerTempLogs = [],
    onRefresh,
}: InventoryOperationsPanelsProps) {
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState('');
    const [tempUnitName, setTempUnitName] = useState('Northfield Walk-In Cooler');
    const [tempUnitType, setTempUnitType] = useState<'cooler' | 'dry_age' | 'freezer' | 'hot_case'>('cooler');
    const [tempStore, setTempStore] = useState<'butcher' | 'depot'>('butcher');
    const [tempF, setTempF] = useState('36');
    const [tempNotes, setTempNotes] = useState('');

    // ── Ledger / Receive Lot / Transfer state ──
    const defaultProductId = products[0]?._id || '';
    const [adjProductId, setAdjProductId] = useState(defaultProductId);
    const [adjMode, setAdjMode] = useState<'set' | 'add' | 'remove'>('add');
    const [adjAmount, setAdjAmount] = useState('5');
    const [adjReason, setAdjReason] = useState('Received');
    const [adjNote, setAdjNote] = useState('');

    const [lotProductId, setLotProductId] = useState(defaultProductId);
    const [lotSupplier, setLotSupplier] = useState('');
    const [lotEstNum, setLotEstNum] = useState('');
    const [lotNumber, setLotNumber] = useState('');
    const [lotPackDate, setLotPackDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [lotQty, setLotQty] = useState('10');
    const [lotLbs, setLotLbs] = useState('');
    const [lotCost, setLotCost] = useState('');

    const [txProductId, setTxProductId] = useState(defaultProductId);
    const [txFromStore, setTxFromStore] = useState<'butcher' | 'depot'>('butcher');
    const [txQty, setTxQty] = useState('4');
    const [txNote, setTxNote] = useState('');

    // ── Count Sheet & Waste state ──
    const [countStoreFilter, setCountStoreFilter] = useState<'all' | 'butcher' | 'depot'>('all');
    const [countedValues, setCountedValues] = useState<Record<string, string>>({});
    const [wasteProductId, setWasteProductId] = useState(defaultProductId);
    const [wasteReason, setWasteReason] = useState('trim');
    const [wasteQty, setWasteQty] = useState('1');
    const [wasteLbs, setWasteLbs] = useState('');
    const [wasteNote, setWasteNote] = useState('');

    // ── FSIS Grinding Log state ──
    const [grindSources, setGrindSources] = useState('Chuck trim, Brisket trim');
    const [grindEstNums, setGrindEstNums] = useState('');
    const [grindLotNums, setGrindLotNums] = useState('');
    const [grindPackDates, setGrindPackDates] = useState(() => new Date().toISOString().slice(0, 10));
    const [grindCarryover, setGrindCarryover] = useState('');
    const [grindCleanTime, setGrindCleanTime] = useState('');
    const [grindNotes, setGrindNotes] = useState('');

    const postOp = async (payload: Record<string, unknown>, successMsg: string) => {
        setBusy(true);
        setFeedback('');
        try {
            const res = await fetch('/api/admin/inventory/operations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await res.json();
            if (!res.ok) {
                setFeedback(data.error || 'Operation failed');
                return;
            }
            setFeedback(successMsg);
            await onRefresh();
        } catch {
            setFeedback('Network error running inventory operation');
        } finally {
            setBusy(false);
        }
    };

    const countProducts = useMemo(
        () =>
            products
                .filter(p => (countStoreFilter === 'all' ? true : (p.store || 'butcher') === countStoreFilter))
                .slice(0, 40),
        [products, countStoreFilter]
    );

    const rteProducts = useMemo(
        () => products.filter(p => p.store === 'depot' || p.isRteTcs || Boolean(p.madeOnDate)),
        [products]
    );

    const exportGrindLogsCsv = () => {
        const headers = [
            'Batch Code',
            'Grind Start Time',
            'Source Materials',
            'Supplier Est #',
            'Supplier Lot #',
            'Pack Dates',
            'Carryover Lot',
            'Equipment Cleaned',
            'Operator',
            'Notes',
        ];
        const rows = grindLogs.map(g => [
            g.batchCode,
            g.grindStartTime,
            g.sourceMaterials,
            g.supplierEstNumbers,
            g.supplierLotNumbers,
            g.supplierPackDates || '',
            g.carryoverLot || 'None',
            g.equipmentCleanTime || '',
            g.operator,
            g.notes || '',
        ]);
        const csv = [headers, ...rows]
            .map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
            .join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hofherr-fsis-grind-log-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    if (mode === 'ledger') {
        const openTransfers = transferOrders.filter(t => t.status !== 'completed');
        return (
            <div className={styles.panelStack}>
                {feedback && <div className={styles.statusMsg}>{feedback}</div>}

                <div className={styles.twoCol}>
                    {/* Stock Adjustment with Mandatory Reason Code */}
                    <section className={styles.card} aria-labelledby="ledger-adj-heading">
                        <div className={styles.cardHeader}>
                            <h3 id="ledger-adj-heading" className={styles.cardTitle}>
                                📒 Stock Adjustment (Ledger)
                            </h3>
                            <p className={styles.cardSub}>Set / Add / Remove with mandatory reason &amp; audit trail</p>
                        </div>
                        <div className={styles.formGrid}>
                            <label className={styles.field}>
                                <span className={styles.label}>Product</span>
                                <select
                                    className={styles.select}
                                    value={adjProductId || defaultProductId}
                                    onChange={e => setAdjProductId(e.target.value)}
                                >
                                    {products.map(p => (
                                        <option key={p._id} value={p._id}>
                                            {p.name} ({p.stockQuantity ?? 0})
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className={styles.field}>
                                <span className={styles.label}>Action</span>
                                <select
                                    className={styles.select}
                                    value={adjMode}
                                    onChange={e => setAdjMode(e.target.value as 'set' | 'add' | 'remove')}
                                >
                                    <option value="add">Add (+)</option>
                                    <option value="remove">Remove (−)</option>
                                    <option value="set">Set To (=)</option>
                                </select>
                            </label>
                            <label className={styles.field}>
                                <span className={styles.label}>Quantity</span>
                                <input
                                    type="number"
                                    min="0"
                                    className={styles.input}
                                    value={adjAmount}
                                    onChange={e => setAdjAmount(e.target.value)}
                                />
                            </label>
                            <label className={styles.field}>
                                <span className={styles.label}>Reason Code</span>
                                <select
                                    className={styles.select}
                                    value={adjReason}
                                    onChange={e => setAdjReason(e.target.value)}
                                >
                                    <option value="Received">Received</option>
                                    <option value="Made Today">Made Today</option>
                                    <option value="Count">Count</option>
                                    <option value="Waste">Waste</option>
                                    <option value="Correction">Correction</option>
                                </select>
                            </label>
                            <label className={styles.field}>
                                <span className={styles.label}>Note</span>
                                <input
                                    type="text"
                                    className={styles.input}
                                    placeholder="Optional detail…"
                                    value={adjNote}
                                    onChange={e => setAdjNote(e.target.value)}
                                />
                            </label>
                        </div>
                        <div className={styles.actionRow}>
                            <button
                                type="button"
                                className={styles.btnPrimary}
                                disabled={busy}
                                onClick={() =>
                                    postOp(
                                        {
                                            action: 'ledger_adjust',
                                            productId: adjProductId || defaultProductId,
                                            mode: adjMode,
                                            amount: Number(adjAmount),
                                            reason: adjReason,
                                            note: adjNote,
                                        },
                                        `✓ Stock updated (${adjReason})`
                                    )
                                }
                            >
                                Record Adjustment
                            </button>
                        </div>
                    </section>

                    {/* Northfield ↔ Winnetka Store Transfers */}
                    <section className={styles.card} aria-labelledby="transfers-heading">
                        <div className={styles.cardHeader}>
                            <h3 id="transfers-heading" className={styles.cardTitle}>
                                🚚 Northfield ↔ Winnetka Transfer
                            </h3>
                            <p className={styles.cardSub}>Commits at origin · marks Incoming at destination</p>
                        </div>
                        <div className={styles.formGrid}>
                            <label className={styles.field}>
                                <span className={styles.label}>Product</span>
                                <select
                                    className={styles.select}
                                    value={txProductId || defaultProductId}
                                    onChange={e => setTxProductId(e.target.value)}
                                >
                                    {products.map(p => (
                                        <option key={p._id} value={p._id}>
                                            {p.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className={styles.field}>
                                <span className={styles.label}>Direction</span>
                                <select
                                    className={styles.select}
                                    value={txFromStore}
                                    onChange={e => setTxFromStore(e.target.value as 'butcher' | 'depot')}
                                >
                                    <option value="butcher">Northfield → Winnetka Depot</option>
                                    <option value="depot">Winnetka Depot → Northfield</option>
                                </select>
                            </label>
                            <label className={styles.field}>
                                <span className={styles.label}>Qty</span>
                                <input
                                    type="number"
                                    min="1"
                                    className={styles.input}
                                    value={txQty}
                                    onChange={e => setTxQty(e.target.value)}
                                />
                            </label>
                            <label className={styles.field}>
                                <span className={styles.label}>Driver / Note</span>
                                <input
                                    type="text"
                                    className={styles.input}
                                    placeholder="Morning van run…"
                                    value={txNote}
                                    onChange={e => setTxNote(e.target.value)}
                                />
                            </label>
                        </div>
                        <div className={styles.actionRow}>
                            <button
                                type="button"
                                className={styles.btnGold}
                                disabled={busy}
                                onClick={() =>
                                    postOp(
                                        {
                                            action: 'transfer_create',
                                            productId: txProductId || defaultProductId,
                                            fromStore: txFromStore,
                                            qty: Number(txQty),
                                            note: txNote,
                                        },
                                        '✓ Transfer created (in transit)'
                                    )
                                }
                            >
                                Create Transfer
                            </button>
                        </div>
                        {openTransfers.length > 0 && (
                            <div className={styles.tableWrap}>
                                <table className={styles.table}>
                                    <thead>
                                        <tr>
                                            <th>Item</th>
                                            <th>Route</th>
                                            <th>Qty</th>
                                            <th>Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {openTransfers.map(t => (
                                            <tr key={t._id}>
                                                <td>{t.productName}</td>
                                                <td>
                                                    {t.fromStore === 'butcher' ? 'Butcher → Depot' : 'Depot → Butcher'}
                                                </td>
                                                <td>{t.qty}</td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className={styles.btnGold}
                                                        disabled={busy}
                                                        onClick={() =>
                                                            postOp(
                                                                { action: 'transfer_receive', transferId: t._id },
                                                                `✓ Received ${t.qty}× ${t.productName}`
                                                            )
                                                        }
                                                    >
                                                        ✓ Receive
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </section>
                </div>

                {/* Receive Lot (Supplier, Est #, Lot #, Cost) */}
                <section className={styles.card} aria-labelledby="receive-lot-heading">
                    <div className={styles.cardHeader}>
                        <h3 id="receive-lot-heading" className={styles.cardTitle}>
                            📦 Receive Delivery &amp; Capture Lot (Feeds Grind Log &amp; Cost)
                        </h3>
                        <p className={styles.cardSub}>Records farm/supplier, USDA Est #, lot #, pack date &amp; unit cost</p>
                    </div>
                    <div className={styles.formGrid}>
                        <label className={styles.field}>
                            <span className={styles.label}>Product</span>
                            <select
                                className={styles.select}
                                value={lotProductId || defaultProductId}
                                onChange={e => setLotProductId(e.target.value)}
                            >
                                {products.map(p => (
                                    <option key={p._id} value={p._id}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Supplier / Farm</span>
                            <input
                                type="text"
                                className={styles.input}
                                placeholder="e.g. Slagel Family Farm"
                                value={lotSupplier}
                                onChange={e => setLotSupplier(e.target.value)}
                            />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>USDA Est. #</span>
                            <input
                                type="text"
                                className={styles.input}
                                placeholder="e.g. EST. 1234"
                                value={lotEstNum}
                                onChange={e => setLotEstNum(e.target.value)}
                            />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Supplier Lot #</span>
                            <input
                                type="text"
                                className={styles.input}
                                placeholder="Lot code"
                                value={lotNumber}
                                onChange={e => setLotNumber(e.target.value)}
                            />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Pack Date</span>
                            <input
                                type="date"
                                className={styles.input}
                                value={lotPackDate}
                                onChange={e => setLotPackDate(e.target.value)}
                            />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Pieces</span>
                            <input
                                type="number"
                                min="0"
                                className={styles.input}
                                value={lotQty}
                                onChange={e => setLotQty(e.target.value)}
                            />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Pounds (lb)</span>
                            <input
                                type="number"
                                min="0"
                                step="0.1"
                                className={styles.input}
                                placeholder="Optional"
                                value={lotLbs}
                                onChange={e => setLotLbs(e.target.value)}
                            />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Unit Cost ($)</span>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                className={styles.input}
                                placeholder="e.g. 9.50"
                                value={lotCost}
                                onChange={e => setLotCost(e.target.value)}
                            />
                        </label>
                    </div>
                    <div className={styles.actionRow}>
                        <button
                            type="button"
                            className={styles.btnPrimary}
                            disabled={busy || !lotSupplier.trim()}
                            onClick={() =>
                                postOp(
                                    {
                                        action: 'receive_lot',
                                        productId: lotProductId || defaultProductId,
                                        supplier: lotSupplier,
                                        establishmentNumber: lotEstNum,
                                        lotNumber,
                                        packDate: lotPackDate,
                                        qty: Number(lotQty) || 0,
                                        lbs: Number(lotLbs) || 0,
                                        unitCost: Number(lotCost) || 0,
                                    },
                                    '✓ Lot received & stock updated'
                                )
                            }
                        >
                            Receive Lot into Stock
                        </button>
                    </div>
                </section>

                {/* Stock-Movement Audit Ledger */}
                <section className={styles.card} aria-labelledby="ledger-history-heading">
                    <div className={styles.cardHeader}>
                        <h3 id="ledger-history-heading" className={styles.cardTitle}>
                            📜 Stock-Movement Ledger ({stockLedger.length})
                        </h3>
                        <p className={styles.cardSub}>Every sale, receipt, count, waste, transfer &amp; weight true-up</p>
                    </div>
                    {stockLedger.length === 0 ? (
                        <div className={styles.emptyNote}>No stock movements logged yet.</div>
                    ) : (
                        <div className={styles.tableWrap}>
                            <table className={styles.table}>
                                <thead>
                                    <tr>
                                        <th>When</th>
                                        <th>Product</th>
                                        <th>Reason</th>
                                        <th>Change</th>
                                        <th>New Stock</th>
                                        <th>Who</th>
                                        <th>Note</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {stockLedger.map(row => (
                                        <tr key={row._id}>
                                            <td>{formatShortTimestamp(row.createdAt)}</td>
                                            <td>{row.productName}</td>
                                            <td>{row.reason}</td>
                                            <td className={row.deltaQty >= 0 ? styles.deltaPos : styles.deltaNeg}>
                                                {row.deltaQty > 0 ? `+${row.deltaQty}` : row.deltaQty}
                                                {typeof row.deltaLbs === 'number' && row.deltaLbs !== 0
                                                    ? ` (${row.deltaLbs > 0 ? '+' : ''}${row.deltaLbs.toFixed(2)} lb)`
                                                    : ''}
                                            </td>
                                            <td>{row.newQty}</td>
                                            <td>{row.actor}</td>
                                            <td>{row.note || '—'}</td>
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

    if (mode === 'counts') {
        const commitEntries = Object.entries(countedValues)
            .filter(([, val]) => val !== '' && Number.isFinite(Number(val)))
            .map(([productId, val]) => ({ productId, countedQty: Number(val) }));

        return (
            <div className={styles.panelStack}>
                {feedback && <div className={styles.statusMsg}>{feedback}</div>}

                {/* Waste / Shrink Entry */}
                <section className={styles.card} aria-labelledby="waste-log-heading">
                    <div className={styles.cardHeader}>
                        <h3 id="waste-log-heading" className={styles.cardTitle}>
                            🗑️ Waste &amp; Shrink Log
                        </h3>
                        <p className={styles.cardSub}>Deducts stock &amp; logs estimated cost loss by reason code</p>
                    </div>
                    <div className={styles.formGrid}>
                        <label className={styles.field}>
                            <span className={styles.label}>Product</span>
                            <select
                                className={styles.select}
                                value={wasteProductId || defaultProductId}
                                onChange={e => setWasteProductId(e.target.value)}
                            >
                                {products.map(p => (
                                    <option key={p._id} value={p._id}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Reason</span>
                            <select
                                className={styles.select}
                                value={wasteReason}
                                onChange={e => setWasteReason(e.target.value)}
                            >
                                <option value="trim">Trim / Fat Loss</option>
                                <option value="spoilage">Spoilage</option>
                                <option value="expired">Expired / Past Day 7</option>
                                <option value="dropped">Dropped / Damaged</option>
                                <option value="staff_meal">Staff Meal / Sampling</option>
                            </select>
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Qty</span>
                            <input
                                type="number"
                                min="0"
                                className={styles.input}
                                value={wasteQty}
                                onChange={e => setWasteQty(e.target.value)}
                            />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Pounds (lb)</span>
                            <input
                                type="number"
                                min="0"
                                step="0.1"
                                className={styles.input}
                                placeholder="Optional"
                                value={wasteLbs}
                                onChange={e => setWasteLbs(e.target.value)}
                            />
                        </label>
                        <label className={styles.field}>
                            <span className={styles.label}>Note</span>
                            <input
                                type="text"
                                className={styles.input}
                                placeholder="Optional detail…"
                                value={wasteNote}
                                onChange={e => setWasteNote(e.target.value)}
                            />
                        </label>
                    </div>
                    <div className={styles.actionRow}>
                        <button
                            type="button"
                            className={styles.btnPrimary}
                            disabled={busy}
                            onClick={() =>
                                postOp(
                                    {
                                        action: 'waste_log',
                                        productId: wasteProductId || defaultProductId,
                                        wasteReason,
                                        qty: Number(wasteQty) || 0,
                                        lbs: Number(wasteLbs) || 0,
                                        note: wasteNote,
                                    },
                                    '✓ Waste logged & stock adjusted'
                                )
                            }
                        >
                            Log Waste
                        </button>
                    </div>
                </section>

                {/* Mobile Cycle Count Sheet + Variance */}
                <section className={styles.card} aria-labelledby="count-sheet-heading">
                    <div className={styles.cardHeader}>
                        <div>
                            <h3 id="count-sheet-heading" className={styles.cardTitle}>
                                📋 Cycle Count Sheet &amp; Variance Report
                            </h3>
                            <p className={styles.cardSub}>
                                Enter physical counts — live Expected vs. Counted variance in units &amp; dollars
                            </p>
                        </div>
                        <div className={styles.actionRow}>
                            <select
                                aria-label="Filter count sheet by store"
                                className={styles.select}
                                value={countStoreFilter}
                                onChange={e => setCountStoreFilter(e.target.value as 'all' | 'butcher' | 'depot')}
                            >
                                <option value="all">All Locations</option>
                                <option value="butcher">Butcher Shop</option>
                                <option value="depot">The Depot</option>
                            </select>
                            <button
                                type="button"
                                className={styles.btnPrimary}
                                disabled={busy || commitEntries.length === 0}
                                onClick={async () => {
                                    await postOp(
                                        {
                                            action: 'count_sheet_commit',
                                            store: countStoreFilter === 'depot' ? 'depot' : 'butcher',
                                            entries: commitEntries,
                                        },
                                        `✓ Committed ${commitEntries.length} cycle counts to ledger`
                                    );
                                    setCountedValues({});
                                }}
                            >
                                Commit Count ({commitEntries.length})
                            </button>
                        </div>
                    </div>
                    <div className={styles.tableWrap}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th>Product</th>
                                    <th>Store</th>
                                    <th>Expected</th>
                                    <th>Counted</th>
                                    <th>Variance</th>
                                    <th>Est. $ Impact</th>
                                </tr>
                            </thead>
                            <tbody>
                                {countProducts.map(p => {
                                    const expected = p.stockQuantity ?? 0;
                                    const raw = countedValues[p._id] ?? '';
                                    const hasVal = raw !== '' && Number.isFinite(Number(raw));
                                    const diff = hasVal ? Number(raw) - expected : 0;
                                    const unitCost =
                                        p.unitCost && p.unitCost > 0 ? p.unitCost : parseNumericPrice(p.price) * 0.55;
                                    const dollarImpact = diff * unitCost;
                                    return (
                                        <tr key={p._id}>
                                            <td>{p.name}</td>
                                            <td>{p.store === 'depot' ? 'Depot' : 'Butcher'}</td>
                                            <td>{expected}</td>
                                            <td>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    aria-label={`Counted quantity for ${p.name}`}
                                                    className={styles.countInput}
                                                    placeholder={String(expected)}
                                                    value={raw}
                                                    onChange={e =>
                                                        setCountedValues(prev => ({
                                                            ...prev,
                                                            [p._id]: e.target.value,
                                                        }))
                                                    }
                                                />
                                            </td>
                                            <td className={diff > 0 ? styles.deltaPos : diff < 0 ? styles.deltaNeg : ''}>
                                                {hasVal ? (diff > 0 ? `+${diff}` : String(diff)) : '—'}
                                            </td>
                                            <td className={dollarImpact > 0 ? styles.deltaPos : dollarImpact < 0 ? styles.deltaNeg : ''}>
                                                {hasVal
                                                    ? `${dollarImpact >= 0 ? '+' : ''}$${dollarImpact.toFixed(2)}`
                                                    : '—'}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>
        );
    }

    // ── mode === 'compliance': FSIS 9 CFR 320.1(b)(4) Grinding Log + IL 7-Day RTE ──
    return (
        <div className={styles.panelStack}>
            {feedback && <div className={styles.statusMsg}>{feedback}</div>}

            {/* FSIS Raw Beef Grinding Log */}
            <section className={styles.card} aria-labelledby="fsis-grind-heading">
                <div className={styles.cardHeader}>
                    <div>
                        <h3 id="fsis-grind-heading" className={styles.cardTitle}>
                            🥩 FSIS Raw Beef Grinding Log — 9 CFR 320.1(b)(4)
                        </h3>
                        <p className={styles.cardSub}>
                            Federal 1-year retention record: supplying Est. #, supplier lot # &amp; pack dates, source
                            materials, carryover &amp; cleaning time
                        </p>
                    </div>
                    <button type="button" className={styles.btnGold} onClick={exportGrindLogsCsv}>
                        ⬇ Export 1-Year FSIS CSV
                    </button>
                </div>

                {receivedLots.length > 0 && (
                    <div className={styles.actionRow}>
                        <span className={styles.label}>Quick-Fill from Received Lot:</span>
                        {receivedLots.slice(0, 4).map(lot => (
                            <button
                                key={lot._id}
                                type="button"
                                className={styles.btnGhost}
                                onClick={() => {
                                    setGrindEstNums(lot.establishmentNumber || '');
                                    setGrindLotNums(lot.lotNumber || '');
                                    setGrindPackDates(lot.packDate || new Date().toISOString().slice(0, 10));
                                    setGrindSources(lot.productName);
                                }}
                            >
                                {lot.supplier} · {lot.lotNumber || lot.productName}
                            </button>
                        ))}
                    </div>
                )}

                <div className={styles.formGrid}>
                    <label className={styles.field}>
                        <span className={styles.label}>Source Materials *</span>
                        <input
                            type="text"
                            className={styles.input}
                            value={grindSources}
                            onChange={e => setGrindSources(e.target.value)}
                        />
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Supplying Est. #(s) *</span>
                        <input
                            type="text"
                            className={styles.input}
                            placeholder="e.g. EST. 1234, EST. 5678"
                            value={grindEstNums}
                            onChange={e => setGrindEstNums(e.target.value)}
                        />
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Supplier Lot #(s) *</span>
                        <input
                            type="text"
                            className={styles.input}
                            placeholder="e.g. L261207-A"
                            value={grindLotNums}
                            onChange={e => setGrindLotNums(e.target.value)}
                        />
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Supplier Pack Date(s)</span>
                        <input
                            type="text"
                            className={styles.input}
                            value={grindPackDates}
                            onChange={e => setGrindPackDates(e.target.value)}
                        />
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Carryover Lot</span>
                        <input
                            type="text"
                            className={styles.input}
                            placeholder="None or prior batch code"
                            value={grindCarryover}
                            onChange={e => setGrindCarryover(e.target.value)}
                        />
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Grinder Cleaned Time</span>
                        <input
                            type="text"
                            className={styles.input}
                            placeholder="e.g. 2:30 PM full tear-down"
                            value={grindCleanTime}
                            onChange={e => setGrindCleanTime(e.target.value)}
                        />
                    </label>
                    <label className={styles.field}>
                        <span className={styles.label}>Notes</span>
                        <input
                            type="text"
                            className={styles.input}
                            value={grindNotes}
                            onChange={e => setGrindNotes(e.target.value)}
                        />
                    </label>
                </div>
                <div className={styles.actionRow}>
                    <button
                        type="button"
                        className={styles.btnPrimary}
                        disabled={busy || !grindSources.trim() || !grindEstNums.trim() || !grindLotNums.trim()}
                        onClick={() =>
                            postOp(
                                {
                                    action: 'grind_batch',
                                    sourceMaterials: grindSources,
                                    supplierEstNumbers: grindEstNums,
                                    supplierLotNumbers: grindLotNums,
                                    supplierPackDates: grindPackDates,
                                    carryoverLot: grindCarryover,
                                    equipmentCleanTime: grindCleanTime,
                                    notes: grindNotes,
                                },
                                '✓ FSIS Grind Batch recorded (retained 1+ year)'
                            )
                        }
                    >
                        Record Grind Batch
                    </button>
                </div>

                {grindLogs.length > 0 && (
                    <div className={styles.tableWrap}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th>Batch</th>
                                    <th>Start</th>
                                    <th>Source Materials</th>
                                    <th>Est. #</th>
                                    <th>Lot #</th>
                                    <th>Cleaned</th>
                                    <th>Operator</th>
                                </tr>
                            </thead>
                            <tbody>
                                {grindLogs.map(g => (
                                    <tr key={g._id}>
                                        <td>{g.batchCode}</td>
                                        <td>{formatShortTimestamp(g.grindStartTime)}</td>
                                        <td>{g.sourceMaterials}</td>
                                        <td>{g.supplierEstNumbers}</td>
                                        <td>{g.supplierLotNumbers}</td>
                                        <td>{g.equipmentCleanTime || '—'}</td>
                                        <td>{g.operator}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {/* Illinois 7-Day Ready-to-Eat Date Marking */}
            <section className={styles.card} aria-labelledby="il-rte-heading">
                <div className={styles.cardHeader}>
                    <div>
                        <h3 id="il-rte-heading" className={styles.cardTitle}>
                            📅 Illinois 7-Day RTE Date Marking — 77 Ill. Adm. Code 750.151
                        </h3>
                        <p className={styles.cardSub}>
                            Depot refrigerated ready-to-eat TCS foods (≤41°F): Prep day = Day 1 · Discard on Day 7
                        </p>
                    </div>
                </div>
                <div className={styles.tableWrap}>
                    <table className={styles.table}>
                        <thead>
                            <tr>
                                <th>Prepared Item</th>
                                <th>Made On (Day 1)</th>
                                <th>Discard By (Day 7)</th>
                                <th>Status</th>
                                <th>Quick Stamp</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rteProducts.map(p => {
                                const mark = computeIllinoisRteDateMark(p.madeOnDate);
                                return (
                                    <tr key={p._id}>
                                        <td>{p.name}</td>
                                        <td>{mark ? mark.madeOnDate : 'Not stamped'}</td>
                                        <td>{mark ? mark.discardByDate : '—'}</td>
                                        <td>
                                            {!mark ? (
                                                <span className={styles.cardSub}>Unmarked</span>
                                            ) : mark.severity === 'expired' ? (
                                                <span className={styles.badgeDanger}>
                                                    DISCARD NOW (Day {mark.dayNumber})
                                                </span>
                                            ) : mark.severity === 'warning' ? (
                                                <span className={styles.badgeWarn}>
                                                    Day {mark.dayNumber} of 7 · Use/Mark Down
                                                </span>
                                            ) : (
                                                <span className={styles.badgeOk}>Day {mark.dayNumber} of 7 · OK</span>
                                            )}
                                        </td>
                                        <td>
                                            <button
                                                type="button"
                                                className={styles.btnGold}
                                                disabled={busy}
                                                onClick={() =>
                                                    postOp(
                                                        {
                                                            action: 'rte_date_mark',
                                                            productId: p._id,
                                                            madeOnDate: new Date().toISOString().slice(0, 10),
                                                        },
                                                        `✓ Stamped ${p.name} Made Today (Day 1 → Day 7)`
                                                    )
                                                }
                                            >
                                                Made Today (Day 1)
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* Cooler, Dry-Aging Room, Freezer & Hot Case Temperature Log */}
            <section className={styles.card} aria-labelledby="cooler-temp-heading">
                <div className={styles.cardHeader}>
                    <div>
                        <h3 id="cooler-temp-heading" className={styles.cardTitle}>
                            🌡️ Cooler, Dry-Age &amp; Hot Case Temperature Log (PIN-Signed)
                        </h3>
                        <p className={styles.cardSub}>
                            Safe targets: Walk-In / Display Cooler ≤41°F · Dry-Age Room 33–39°F · Freezer ≤0°F · Hot Case ≥135°F.
                            Every entry is stamped with the clocked-in staff member.
                        </p>
                    </div>
                </div>
                <div className={styles.formGrid}>
                    <div className={styles.field}>
                        <label htmlFor="temp-store">Store</label>
                        <select
                            id="temp-store"
                            value={tempStore}
                            onChange={e => setTempStore(e.target.value === 'depot' ? 'depot' : 'butcher')}
                        >
                            <option value="butcher">The Butcher Shop (Northfield)</option>
                            <option value="depot">The Depot (Winnetka)</option>
                        </select>
                    </div>
                    <div className={styles.field}>
                        <label htmlFor="temp-unit-name">Unit / Case Name</label>
                        <input
                            id="temp-unit-name"
                            type="text"
                            value={tempUnitName}
                            onChange={e => setTempUnitName(e.target.value)}
                            placeholder="e.g. Northfield Meat Case"
                        />
                    </div>
                    <div className={styles.field}>
                        <label htmlFor="temp-unit-type">Unit Type</label>
                        <select
                            id="temp-unit-type"
                            value={tempUnitType}
                            onChange={e =>
                                setTempUnitType(e.target.value as 'cooler' | 'dry_age' | 'freezer' | 'hot_case')
                            }
                        >
                            <option value="cooler">Cooler / Cold Case (≤41°F)</option>
                            <option value="dry_age">Dry-Aging Room (33–39°F)</option>
                            <option value="freezer">Freezer (≤0°F)</option>
                            <option value="hot_case">Hot Holding Case (≥135°F)</option>
                        </select>
                    </div>
                    <div className={styles.field}>
                        <label htmlFor="temp-reading">Temperature (°F)</label>
                        <input
                            id="temp-reading"
                            type="number"
                            step="0.5"
                            value={tempF}
                            onChange={e => setTempF(e.target.value)}
                        />
                    </div>
                    <div className={styles.field}>
                        <label htmlFor="temp-notes">Notes / Corrective Action</label>
                        <input
                            id="temp-notes"
                            type="text"
                            value={tempNotes}
                            onChange={e => setTempNotes(e.target.value)}
                            placeholder="Optional (e.g. AM check, door gasket ok)"
                        />
                    </div>
                </div>
                <div className={styles.btnRow}>
                    <button
                        type="button"
                        className={styles.btnGold}
                        disabled={busy || !tempUnitName.trim() || !tempF.trim()}
                        onClick={() =>
                            postOp(
                                {
                                    action: 'cooler_temp_log',
                                    unitName: tempUnitName.trim(),
                                    unitType: tempUnitType,
                                    store: tempStore,
                                    tempF: Number(tempF),
                                    notes: tempNotes.trim(),
                                },
                                `✓ Logged ${tempUnitName.trim()} at ${tempF}°F`
                            )
                        }
                    >
                        {busy ? 'Saving…' : '🌡️ Log Signed Temperature Check'}
                    </button>
                </div>
                {coolerTempLogs.length > 0 && (
                    <div className={styles.tableWrap}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th>Time</th>
                                    <th>Store</th>
                                    <th>Unit</th>
                                    <th>Temp</th>
                                    <th>Status</th>
                                    <th>Signed By</th>
                                    <th>Notes</th>
                                </tr>
                            </thead>
                            <tbody>
                                {coolerTempLogs.slice(0, 20).map(log => (
                                    <tr key={log._id}>
                                        <td>{formatShortTimestamp(log.createdAt)}</td>
                                        <td>{log.store === 'depot' ? 'Depot' : 'Butcher'}</td>
                                        <td>{log.unitName}</td>
                                        <td><strong>{log.tempF}°F</strong></td>
                                        <td>
                                            <span className={log.inRange ? styles.badgeOk : styles.badgeDanger}>
                                                {log.inRange ? 'IN RANGE ✓' : '⚠️ OUT OF RANGE'}
                                            </span>
                                        </td>
                                        <td>{log.operator}</td>
                                        <td>{log.notes || '—'}</td>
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
