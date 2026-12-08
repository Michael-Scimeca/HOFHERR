'use client';

import { formatPounds } from '@/app/online-orders/storefrontData';
import styles from './weigh-layouts.module.css';

export interface WeighLayoutLine {
    key: string;
    itemIndex: number;
    name: string;
    qty: number;
    note?: string;
    pricePerLb: number;
    orderedLb: number;
    maxLb: number;
    actual: number | null;
    estimate: number;
    finalPrice: number;
    typoSuspected?: boolean;
    severeShort?: boolean;
    moderateShort?: boolean;
    shortPct?: number;
    over?: boolean;
}

export interface WeighFixedLine {
    key: string;
    itemIndex: number;
    name: string;
    qty: number;
    note?: string;
    finalPrice: number;
}

interface WeighItemsLayoutViewProps {
    weightedLines: WeighLayoutLine[];
    fixedLines: WeighFixedLine[];
    recentItemNames?: string[];
    totalItemsCount: number;
    weights: Record<string, string>;
    pkgWeights: Record<string, string[]>;
    activePadKey: string | null;
    completed: boolean;
    placed: boolean;
    canTypeWeights: boolean;
    canEditItems: boolean;
    liveScalePounds: number | null;
    lineTares: Record<string, number>;
    defaultTareLb: number;
    onLineTareChange: (key: string, tareLb: number) => void;
    onWeightChange: (key: string, val: string, source?: 'manual' | 'scale') => void;
    onNudgeWeight: (key: string, orderedLb: number, delta: number) => void;
    onTogglePad: (key: string) => void;
    onAddSplitPkg: (key: string, currentVal: string) => void;
    onUpdateSplitPkg: (key: string, pkgIdx: number, val: string) => void;
    onRemoveSplitPkg: (key: string, pkgIdx: number) => void;
    onChangeQty: (itemIndex: number, delta: number) => void;
    onRemoveItem: (itemIndex: number) => void;
}

const money = (n: number) => `$${n.toFixed(2)}`;

export default function WeighItemsLayoutView(props: WeighItemsLayoutViewProps) {
    const {
        weightedLines,
        fixedLines,
        recentItemNames = [],
        totalItemsCount,
        weights,
        pkgWeights,
        activePadKey,
        completed,
        placed,
        canTypeWeights,
        canEditItems,
        liveScalePounds,
        lineTares,
        defaultTareLb,
        onLineTareChange,
        onWeightChange,
        onNudgeWeight,
        onTogglePad,
        onAddSplitPkg,
        onUpdateSplitPkg,
        onRemoveSplitPkg,
        onChangeQty,
        onRemoveItem,
    } = props;

    const latestRecent = recentItemNames[0] ?? null;

    type DisplayEntry =
        | { kind: 'weighted'; line: WeighLayoutLine; recentRank: number }
        | { kind: 'fixed'; line: WeighFixedLine; recentRank: number };

    const orderedEntries: DisplayEntry[] = [
        ...weightedLines.map(line => {
            const idx = recentItemNames.indexOf(line.name.toLowerCase());
            return { kind: 'weighted' as const, line, recentRank: idx >= 0 ? idx : Number.MAX_SAFE_INTEGER };
        }),
        ...fixedLines.map(line => {
            const idx = recentItemNames.indexOf(line.name.toLowerCase());
            return { kind: 'fixed' as const, line, recentRank: idx >= 0 ? idx : Number.MAX_SAFE_INTEGER };
        }),
    ].sort((a, b) => a.recentRank - b.recentRank);

    return (
        <div className={styles.stack}>
            {orderedEntries.map(entry => {
                if (entry.kind === 'fixed') {
                    const f = entry.line;
                    const isLatest = latestRecent !== null && f.name.toLowerCase() === latestRecent;
                    return (
                        <div key={f.key} className={`${styles.card} ${isLatest ? styles.cardRecent : ''}`}>
                            <div className={styles.rowBetween}>
                                <div>
                                    <div className={styles.itemNameRow}>
                                        <span className={styles.itemName}>
                                            {f.qty} × {f.name}
                                        </span>
                                        {isLatest && <span className={styles.recentBadge}>✓ Just Updated</span>}
                                    </div>
                                    <div className={styles.metaText}>Fixed price · no weighing required</div>
                                    {f.note && <div className={styles.metaNote}>Note: {f.note}</div>}
                                </div>
                                <div className={styles.rowWrap}>
                                    {!completed && canEditItems && (
                                        <div className={styles.rowWrap}>
                                            <button
                                                type="button"
                                                className={styles.btn}
                                                disabled={f.qty <= 1 && totalItemsCount <= 1}
                                                aria-label={`Decrease quantity of ${f.name}`}
                                                onClick={() => onChangeQty(f.itemIndex, -1)}
                                            >
                                                −
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.btn}
                                                aria-label={`Increase quantity of ${f.name}`}
                                                onClick={() => onChangeQty(f.itemIndex, 1)}
                                            >
                                                +
                                            </button>
                                            {totalItemsCount > 1 && (
                                                <button
                                                    type="button"
                                                    className={`${styles.btn} ${styles.btnDanger}`}
                                                    onClick={() => onRemoveItem(f.itemIndex)}
                                                >
                                                    Remove
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    <div className={styles.priceBox}>
                                        <span className={styles.priceFinal}>{money(f.finalPrice)}</span>
                                        <span className={styles.priceTag}>Fixed</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    );
                }
                const line = entry.line;
                const pkgs = pkgWeights[line.key];
                const isLatest = latestRecent !== null && line.name.toLowerCase() === latestRecent;
                const needsWeight = !placed && !completed && line.actual === null;
                const isWeighed = !placed && line.actual !== null;
                return (
                    <div
                        key={line.key}
                        className={`${styles.card} ${
                            needsWeight ? styles.cardNeedsWeight : isWeighed ? styles.cardWeighed : ''
                        } ${isLatest ? styles.cardRecent : ''}`}
                    >
                        {/* Top Hero Row: Big Weight Input + Cut Details + Live Price */}
                        <div className={styles.rowBetween}>
                            <div className={styles.rowWrap}>
                                {placed ? (
                                    <span className={styles.metaPill}>Start cutting to weigh</span>
                                ) : (
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        className={`${styles.weightInputHero} ${
                                            needsWeight
                                                ? styles.weightInputNeeded
                                                : isWeighed
                                                  ? styles.weightInputFilled
                                                  : ''
                                        }`}
                                        aria-label={`Actual weight in pounds for ${line.name}`}
                                        placeholder={`est. ${line.orderedLb.toFixed(2)} lb`}
                                        value={weights[line.key] ?? ''}
                                        disabled={completed || !canTypeWeights}
                                        onFocus={e => e.currentTarget.select()}
                                        onChange={e => onWeightChange(line.key, e.target.value, 'manual')}
                                    />
                                )}
                                <div>
                                    <div className={styles.itemNameRow}>
                                        <span className={styles.itemName}>
                                            {line.qty} × {line.name}
                                        </span>
                                        {needsWeight && <span className={styles.needsWeightBadge}>⚖ Needs Weight</span>}
                                        {isWeighed && !completed && <span className={styles.weighedBadge}>✓ Weighed</span>}
                                        {isLatest && <span className={styles.recentBadge}>✓ Just Updated</span>}
                                    </div>
                                    <div className={styles.metaText}>
                                        {money(line.pricePerLb)}/lb · ordered {formatPounds(line.orderedLb)} (max{' '}
                                        {formatPounds(line.maxLb)})
                                        {(lineTares[line.key] ?? defaultTareLb) > 0 && line.actual !== null && (
                                            <> · <strong>Net: {line.actual.toFixed(2)} lb</strong></>
                                        )}
                                    </div>
                                    {line.note && <div className={styles.metaNote}>Note: {line.note}</div>}
                                </div>
                            </div>

                            <div className={styles.priceBox}>
                                {line.actual !== null ? (
                                    <>
                                        <span className={styles.priceFinal}>{money(line.finalPrice)}</span>
                                        <span className={styles.priceTag}>Final</span>
                                    </>
                                ) : (
                                    <>
                                        <span className={styles.priceEst}>≈ {money(line.estimate)}</span>
                                        <span className={styles.priceTag}>Estimate</span>
                                    </>
                                )}
                            </div>
                        </div>

                        {/* Bottom Quiet Controls Strip */}
                        {!placed && !completed && (
                            <div className={`${styles.rowBetween} ${styles.dividerTop}`}>
                                <div className={styles.rowWrap}>
                                    {liveScalePounds !== null && liveScalePounds > 0 && (
                                        <button
                                            type="button"
                                            className={`${styles.btn} ${styles.btnScale}`}
                                            onClick={() =>
                                                onWeightChange(line.key, liveScalePounds.toFixed(2), 'scale')
                                            }
                                        >
                                            ⚖️ Scale {liveScalePounds.toFixed(2)} lb
                                        </button>
                                    )}
                                    {canTypeWeights && (
                                        <>
                                            <button
                                                type="button"
                                                className={styles.btn}
                                                onClick={() => onNudgeWeight(line.key, line.orderedLb, -0.1)}
                                            >
                                                −0.1
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.btn}
                                                onClick={() => onNudgeWeight(line.key, line.orderedLb, 0.1)}
                                            >
                                                +0.1
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.btn}
                                                onClick={() => onNudgeWeight(line.key, line.orderedLb, 0.25)}
                                            >
                                                +0.25
                                            </button>
                                            <button
                                                type="button"
                                                className={`${styles.btn} ${activePadKey === line.key ? styles.btnGold : ''}`}
                                                aria-label={`Open number pad for ${line.name}`}
                                                aria-expanded={activePadKey === line.key}
                                                onClick={() => onTogglePad(line.key)}
                                            >
                                                ⌨️ Pad
                                            </button>
                                            <button
                                                type="button"
                                                className={styles.btn}
                                                onClick={() => onAddSplitPkg(line.key, weights[line.key] ?? '')}
                                            >
                                                + Split Pkg
                                            </button>
                                            <select
                                                className={`${styles.tareSelect} ${(lineTares[line.key] ?? defaultTareLb) > 0 ? styles.tareSelectActive : ''}`}
                                                aria-label={`Packaging tare weight for ${line.name}`}
                                                value={String(lineTares[line.key] ?? defaultTareLb)}
                                                onChange={e =>
                                                    onLineTareChange(line.key, Number.parseFloat(e.target.value) || 0)
                                                }
                                            >
                                                <option value="0">📦 Tare: 0.00 lb</option>
                                                <option value="0.04">📦 Paper (−0.04 lb)</option>
                                                <option value="0.06">📦 Foam Tray (−0.06 lb)</option>
                                                <option value="0.08">📦 Deli Tub (−0.08 lb)</option>
                                            </select>
                                        </>
                                    )}
                                </div>

                                {canEditItems && (
                                    <div className={styles.rowWrap}>
                                        <button
                                            type="button"
                                            className={styles.btn}
                                            disabled={line.qty <= 1 && totalItemsCount <= 1}
                                            aria-label={`Decrease quantity of ${line.name}`}
                                            onClick={() => onChangeQty(line.itemIndex, -1)}
                                        >
                                            −
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.btn}
                                            aria-label={`Increase quantity of ${line.name}`}
                                            onClick={() => onChangeQty(line.itemIndex, 1)}
                                        >
                                            +
                                        </button>
                                        {totalItemsCount > 1 && (
                                            <button
                                                type="button"
                                                className={`${styles.btn} ${styles.btnDanger}`}
                                                onClick={() => onRemoveItem(line.itemIndex)}
                                            >
                                                Remove
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Split Packages */}
                        {!completed && canTypeWeights && pkgs && pkgs.length > 0 && (
                            <div className={styles.pkgBox}>
                                {pkgs.map((val, pIdx) => (
                                    <div key={`${line.key}-p-${pIdx}`} className={styles.pkgChip}>
                                        <span>Pkg {pIdx + 1}</span>
                                        <input
                                            type="text"
                                            inputMode="decimal"
                                            className={styles.pkgChipInput}
                                            aria-label={`Package ${pIdx + 1} weight for ${line.name}`}
                                            placeholder="0.00 lb"
                                            value={val}
                                            onChange={e => onUpdateSplitPkg(line.key, pIdx, e.target.value)}
                                        />
                                        <button
                                            type="button"
                                            className={`${styles.btn} ${styles.btnDanger}`}
                                            aria-label={`Remove package ${pIdx + 1} for ${line.name}`}
                                            onClick={() => onRemoveSplitPkg(line.key, pIdx)}
                                        >
                                            ✕
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Weight Guardrail Warnings */}
                        {line.typoSuspected ? (
                            <div className={styles.warnDanger}>
                                ⚠️ Typo check: {line.actual} lb is way over {formatPounds(line.orderedLb)} — double-check the decimal before charging!
                            </div>
                        ) : line.severeShort ? (
                            <div className={styles.warnDanger}>
                                ⚠️ Short-weight typo check: {line.actual?.toFixed(2)} lb is {line.shortPct}% under the{' '}
                                {formatPounds(line.orderedLb)} ordered — check for a missing digit!
                            </div>
                        ) : line.moderateShort ? (
                            <div className={styles.warnLine}>
                                ⚠️ Short weight ({line.shortPct}% under {formatPounds(line.orderedLb)}) — double-check scale or confirm below.
                            </div>
                        ) : line.over ? (
                            <div className={styles.warnLine}>
                                Over max — bills at {formatPounds(line.maxLb)}, extra is on us.
                            </div>
                        ) : null}
                    </div>
                );
            })}
        </div>
    );
}
