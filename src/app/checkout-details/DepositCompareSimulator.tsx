'use client';

import { useState } from 'react';
import { getDepositSummary, round2 } from '@/app/online-orders/storefrontData';
import styles from './page.module.css';

const ORDER_PRESETS = [
    { label: '$42.50', value: 42.5 },
    { label: '$84.30', value: 84.3 },
    { label: '$123.96', value: 123.96 },
    { label: '$267.45', value: 267.45 },
    { label: '$489.80', value: 489.8 },
];

const PCT_PRESETS = [15, 20, 25, 30, 50];

const fmt = (n: number) => `$${n.toFixed(2)}`;

export default function DepositCompareSimulator() {
    const [orderTotal, setOrderTotal] = useState<number>(123.96);
    const [percent, setPercent] = useState<number>(25);
    const [scaleDelta, setScaleDelta] = useState<number>(2.44);

    const flatInfo = getDepositSummary(orderTotal);
    const weighedTotal = round2(Math.max(5, orderTotal + scaleDelta));

    const flatCredit = flatInfo.deposit;
    const flatBalance = round2(weighedTotal - flatCredit);

    const pctDeposit = round2((orderTotal * percent) / 100);
    const pctBalance = round2(weighedTotal - pctDeposit);

    const pctHasOddCents = Math.round(pctDeposit * 100) % 100 !== 0;

    return (
        <div className={styles.simCard}>
            <div className={styles.simHead}>
                <div>
                    <h3 className={styles.cardTitle}>Interactive Scale: Test Any Order Price &amp; Percentage</h3>
                    <p className={styles.body}>
                        Drag the order total or percentage slider to compare Flat Butcher Counter Credit against a
                        percentage deposit at the pickup counter.
                    </p>
                </div>
            </div>

            <div className={styles.simControls}>
                <div className={styles.simControlGroup}>
                    <div className={styles.simLabelRow}>
                        <label htmlFor="sim-order-total" className={styles.simLabel}>
                            Estimated Order Total
                        </label>
                        <strong className={styles.simVal}>{fmt(orderTotal)}</strong>
                    </div>
                    <input
                        id="sim-order-total"
                        type="range"
                        min={20}
                        max={600}
                        step={0.5}
                        value={orderTotal}
                        onChange={(e) => setOrderTotal(Number.parseFloat(e.target.value))}
                        className={styles.simSlider}
                    />
                    <div className={styles.simPresets}>
                        {ORDER_PRESETS.map((p) => (
                            <button
                                key={p.label}
                                type="button"
                                className={`${styles.simPresetBtn} ${
                                    Math.abs(orderTotal - p.value) < 0.01 ? styles.simPresetBtnActive : ''
                                }`}
                                onClick={() => setOrderTotal(p.value)}
                            >
                                {p.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className={styles.simControlGroup}>
                    <div className={styles.simLabelRow}>
                        <label htmlFor="sim-percent" className={styles.simLabel}>
                            Percentage Deposit Rate
                        </label>
                        <strong className={styles.simValRed}>{percent}%</strong>
                    </div>
                    <input
                        id="sim-percent"
                        type="range"
                        min={5}
                        max={50}
                        step={1}
                        value={percent}
                        onChange={(e) => setPercent(Number.parseInt(e.target.value, 10))}
                        className={styles.simSlider}
                    />
                    <div className={styles.simPresets}>
                        {PCT_PRESETS.map((p) => (
                            <button
                                key={p}
                                type="button"
                                className={`${styles.simPresetBtn} ${
                                    percent === p ? styles.simPresetBtnActive : ''
                                }`}
                                onClick={() => setPercent(p)}
                            >
                                {p}%
                            </button>
                        ))}
                    </div>
                </div>

                <div className={styles.simControlGroup}>
                    <div className={styles.simLabelRow}>
                        <label htmlFor="sim-scale-delta" className={styles.simLabel}>
                            Actual Scale Weight Variance at Pickup
                        </label>
                        <strong className={styles.simVal}>
                            {scaleDelta >= 0 ? `+${fmt(scaleDelta)}` : `−${fmt(Math.abs(scaleDelta))}`} → {fmt(weighedTotal)}
                        </strong>
                    </div>
                    <input
                        id="sim-scale-delta"
                        type="range"
                        min={-10}
                        max={15}
                        step={0.1}
                        value={scaleDelta}
                        onChange={(e) => setScaleDelta(Number.parseFloat(e.target.value))}
                        className={styles.simSlider}
                    />
                </div>
            </div>

            <div className={styles.simResultGrid}>
                <div className={`${styles.simResultBox} ${styles.simResultBoxFlat}`}>
                    <div className={styles.compareHeader}>
                        <span className={styles.simResultTitle}>Option 1 · Flat Butcher Counter Credit</span>
                        <span className={styles.compareTagActive}>Clean Whole Dollars</span>
                    </div>
                    <dl className={styles.example}>
                        <div>
                            <dt>Credit loaded online</dt>
                            <dd className={styles.amount}>
                                {flatCredit > 0 ? fmt(flatCredit) : '$0.00 (card saved)'}
                            </dd>
                        </div>
                        <div>
                            <dt>Actual weighed total</dt>
                            <dd>{fmt(weighedTotal)}</dd>
                        </div>
                        <div>
                            <dt>Counter math at pickup</dt>
                            <dd className={styles.amount}>
                                {fmt(weighedTotal)} − {fmt(flatCredit)} = {fmt(flatBalance)}
                            </dd>
                        </div>
                    </dl>
                    {flatInfo.hasDeposit &&
                        (flatInfo.isTopTier || (flatInfo.tierHeadroom !== null && flatInfo.tierHeadroom >= 5)) && (
                            <p className={styles.simNudge}>
                                {flatInfo.isTopTier
                                    ? `✨ ${fmt(flatCredit)} max credit locked in — customer can add more with $0 extra due today.`
                                    : `✨ ${fmt(flatCredit)} credit locked in — customer can add up to $${flatInfo.tierHeadroom} more with $0 extra due today.`}
                            </p>
                        )}
                </div>

                <div className={styles.simResultBox}>
                    <div className={styles.compareHeader}>
                        <span className={styles.simResultTitle}>Option 2 · {percent}% Deposit</span>
                        <span className={styles.compareTagAlt}>
                            {pctHasOddCents ? 'Odd Cents at Counter' : 'Fluctuates Per Item'}
                        </span>
                    </div>
                    <dl className={styles.example}>
                        <div>
                            <dt>{percent}% charged online</dt>
                            <dd className={styles.comparePctVal}>{fmt(pctDeposit)}</dd>
                        </div>
                        <div>
                            <dt>Actual weighed total</dt>
                            <dd>{fmt(weighedTotal)}</dd>
                        </div>
                        <div>
                            <dt>Counter math at pickup</dt>
                            <dd className={styles.comparePctVal}>
                                {fmt(weighedTotal)} − {fmt(pctDeposit)} = {fmt(pctBalance)}
                            </dd>
                        </div>
                    </dl>
                    <p className={styles.simWarn}>
                        {pctHasOddCents
                            ? `Staff has to subtract ${fmt(pctDeposit)} from ${fmt(weighedTotal)} at the register and key odd cents into the POS.`
                            : `Every $6 rub or sausage added changes the ${percent}% charge, creating uneven cents on real mixed carts.`}
                    </p>
                </div>
            </div>
        </div>
    );
}
