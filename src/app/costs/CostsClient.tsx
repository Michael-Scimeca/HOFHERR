'use client';

import { useState } from 'react';
import Toggle from '@/components/Toggle';
import styles from './page.module.css';

type HostingTier = 'starter' | 'pro';
type EmailTier = 'free' | 'pro' | 'scale';
type CmsTier = 'free' | 'growth';
type PaymentMode = 'pay-at-pickup' | 'stripe';
type SummaryLayout = 1 | 2 | 3 | 4 | 5;

const SUMMARY_LAYOUTS: { id: SummaryLayout; name: string }[] = [
    { id: 1, name: '#1 Editorial Hairline Bar' },
    { id: 2, name: '#2 Split Hero Spotlight' },
    { id: 3, name: '#3 Butcher Ledger Ribbon' },
    { id: 4, name: '#4 2×2 Accent Grid' },
    { id: 5, name: '#5 Executive Receipt Tape' },
];

const PAYMENT_MODES: Record<
    PaymentMode,
    { label: string; shortRate: string; note: string }
> = {
    'pay-at-pickup': {
        label: 'Pay at Store ($0 online)',
        shortRate: '$0 online fee · pay at counter on existing POS',
        note: 'Default on Order Online: customers reserve online for free and pay at pickup (ideal for weighted butcher cuts, cash = $0, lower in-store tap rates).',
    },
    stripe: {
        label: 'Stripe Online Cards (2.9% + 30¢)',
        shortRate: '2.9% + $0.30 per online card payment · $0/mo',
        note: 'Online card checkout through Stripe (the card is saved and the exact weighed total is charged at pickup): 2.9% + 30¢ per successful card payment, no monthly fee.',
    },
};

const HOSTING_COSTS: Record<HostingTier, { label: string; monthly: number; note: string }> = {
    starter: { label: 'Starter ($0)', monthly: 0, note: 'Free plan · 300 credits a month · great for launch & testing' },
    pro: { label: 'Pro ($20/mo)', monthly: 20, note: 'Unlimited members · 3,000+ credits a month · private repos · shared environment variables' },
};

const EMAIL_COSTS: Record<EmailTier, { label: string; monthly: number; note: string }> = {
    free: { label: 'Free ($0)', monthly: 0, note: '3,000 emails/mo · 100/day cap' },
    pro: { label: 'Pro ($20/mo)', monthly: 20, note: '50,000 emails/mo · no daily cap (recommended for newsletter)' },
    scale: { label: 'Scale ($90/mo)', monthly: 90, note: '100,000 emails/mo · dedicated IP available' },
};

const CMS_COSTS: Record<CmsTier, { label: string; monthly: number; note: string }> = {
    free: { label: 'Free ($0)', monthly: 0, note: 'Up to 10k docs · data is public, so fine for testing only' },
    growth: { label: 'Growth ($15/seat × 2)', monthly: 30, note: 'Private dataset (needed before taking real payments) · 2 seats for you and Sean' },
};

const fmtMoney = (n: number) =>
    n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n % 1 === 0 ? 0 : 2 });

export default function CostsClient() {
    // Core tiers (default to $0 free launch tiers)
    const [hostingTier, setHostingTier] = useState<HostingTier>('starter');
    const [emailTier, setEmailTier] = useState<EmailTier>('free');
    const [summaryLayout, setSummaryLayout] = useState<SummaryLayout>(1);
    const [cmsTier, setCmsTier] = useState<CmsTier>('free');

    // Online payment calculator (default: Stripe online card rate on $5,000/mo online sales; Pay at Store toggle available for $0)
    const [paymentMode, setPaymentMode] = useState<PaymentMode>('stripe');
    const [monthlyOrders, setMonthlyOrders] = useState(100);
    const [avgOrderValue, setAvgOrderValue] = useState(50);

    // Optional paid add-ons
    const [enableSms, setEnableSms] = useState(false);
    const [monthlyTexts, setMonthlyTexts] = useState(500);

    // Core fixed monthly
    const domainMonthly = 1.5; // ~$18/yr domain renewal
    const hostingCost = HOSTING_COSTS[hostingTier].monthly;
    const emailCost = EMAIL_COSTS[emailTier].monthly;
    const cmsCost = CMS_COSTS[cmsTier].monthly;

    // Optional add-on costs
    // Bird US SMS: $0.50 local number + $1.50/mo Low-Volume 10DLC + ~$0.0075/SMS (incl. US carrier fees)
    const smsCost = enableSms ? 0.5 + 1.5 + monthlyTexts * 0.0075 : 0;

    const fixedMonthly = hostingCost + emailCost + cmsCost + domainMonthly + smsCost;
    const fixedAnnual = fixedMonthly * 12;

    // Online payment processing fees based on selected strategy
    const grossMonthlySales = monthlyOrders * avgOrderValue;
    const paymentFeePerOrder = (() => {
        switch (paymentMode) {
            case 'pay-at-pickup':
                return 0;
            case 'stripe':
            default:
                return avgOrderValue * 0.029 + 0.3;
        }
    })();
    const paymentFeesMonthly = monthlyOrders > 0 ? monthlyOrders * paymentFeePerOrder : 0;
    const effectiveFeePct = grossMonthlySales > 0 ? (paymentFeesMonthly / grossMonthlySales) * 100 : 0;
    const netMonthlyRevenue = grossMonthlySales - paymentFeesMonthly;

    // Exact variable cost per single order: 2 emails (Confirmed + Ready) + 2 texts (Confirmed + Ready) + 1 online payment
    const emailPerOrder = emailTier === 'free' ? 0 : emailTier === 'pro' ? (20 / 50000) * 2 : (90 / 100000) * 2;
    const smsPerOrder = enableSms ? 2 * 0.0075 : 0; // 2 Bird SMS = $0.015/order
    const totalPerOrder = emailPerOrder + smsPerOrder + paymentFeePerOrder;
    const fmtPerOrder = (n: number) =>
        n === 0
            ? '$0'
            : n < 0.1
              ? `$${n.toFixed(3)}`
              : n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

    return (
        <main className={styles.page}>
            {/* Editorial Hero (no boxed-in card container) */}
            <header className={styles.hero}>
                <div className="container">
                    <div className={styles.heroInner}>
                        <h1 className={styles.title}>
                            Site Hosting &amp; <span className={styles.titleAccent}>Operating Costs</span>
                        </h1>
                        <p className={styles.lead}>
                            A transparent breakdown of what it costs to run Hofherr Meat Co. online — covering hosting,
                            transactional &amp; newsletter email with Resend, Pay at Store &amp; Stripe card paymentss,
                            optional SMS text alerts, and any future add-ons. Adjust the toggles and sliders below to model your exact monthly budget.
                        </p>
                    </div>

                    <div className={styles.layoutPicker} role="group" aria-label="Preview KPI summary layouts">
                        <span className={styles.layoutPickerLabel}>Summary Layout:</span>
                        {SUMMARY_LAYOUTS.map(opt => (
                            <button
                                key={opt.id}
                                type="button"
                                className={`${styles.layoutChip} ${summaryLayout === opt.id ? styles.layoutChipActive : ''}`}
                                onClick={() => setSummaryLayout(opt.id)}
                            >
                                {opt.name}
                            </button>
                        ))}
                    </div>

                    {summaryLayout === 1 && (
                        <div className={styles.kpiHairlineBar} aria-label="Estimated operating cost summary">
                            <div className={styles.kpiHairlineCell}>
                                <span className={styles.statLabel}>Fixed Cost · Monthly</span>
                                <span className={`${styles.statValueLg} ${styles.statValueGold}`}>{fmtMoney(fixedMonthly)}/mo</span>
                                <span className={styles.statSub}>Flat monthly bill · Hosting, email, CMS &amp; add-ons</span>
                            </div>
                            <div className={styles.kpiHairlineCell}>
                                <span className={styles.statLabel}>Fixed Cost · Yearly</span>
                                <span className={styles.statValueLg}>{fmtMoney(fixedAnnual)}/yr</span>
                                <span className={styles.statSub}>Predictable annual software cost (before order fees)</span>
                            </div>
                            <div className={styles.kpiHairlineCell}>
                                <span className={styles.statLabel}>Based on Orders ({fmtMoney(grossMonthlySales)}/mo)</span>
                                <span className={styles.statValueLg}>{fmtMoney(paymentFeesMonthly)}/mo</span>
                                <span className={styles.statSub}>Only charged on real online sales · {PAYMENT_MODES[paymentMode].shortRate}</span>
                            </div>
                            <div className={styles.kpiHairlineCell}>
                                <span className={styles.statLabel}>Cost Per Order ({fmtMoney(avgOrderValue)} avg)</span>
                                <span className={styles.statValueLg}>{fmtPerOrder(totalPerOrder)}</span>
                                <span className={styles.statSub}>
                                    2 emails ({fmtPerOrder(emailPerOrder)}) + 2 texts ({fmtPerOrder(smsPerOrder)}) + 1 payment ({fmtPerOrder(paymentFeePerOrder)})
                                </span>
                            </div>
                        </div>
                    )}

                    {summaryLayout === 2 && (
                        <div className={styles.kpiSplitHero} aria-label="Estimated operating cost summary">
                            <div className={styles.kpiSpotlightLeft}>
                                <span className={styles.statLabel}>Fixed Software Cost · Monthly</span>
                                <span className={`${styles.statValueHero} ${styles.statValueGold}`}>{fmtMoney(fixedMonthly)}/mo</span>
                                <span className={styles.statSub}>
                                    Flat monthly bill for hosting, email, CMS &amp; active add-ons — only <strong>{fmtMoney(fixedAnnual)}/yr</strong> predictable overhead.
                                </span>
                            </div>
                            <div className={styles.kpiSpotlightRight}>
                                <div className={styles.kpiLedgerRow}>
                                    <div>
                                        <span className={styles.statLabel}>Fixed Cost · Yearly</span>
                                        <p className={styles.statSub}>Predictable annual software cost (before order fees)</p>
                                    </div>
                                    <strong className={styles.kpiRowNum}>{fmtMoney(fixedAnnual)}/yr</strong>
                                </div>
                                <div className={styles.kpiLedgerRow}>
                                    <div>
                                        <span className={styles.statLabel}>Based on Orders ({fmtMoney(grossMonthlySales)}/mo)</span>
                                        <p className={styles.statSub}>{PAYMENT_MODES[paymentMode].shortRate}</p>
                                    </div>
                                    <strong className={styles.kpiRowNum}>{fmtMoney(paymentFeesMonthly)}/mo</strong>
                                </div>
                                <div className={styles.kpiLedgerRow}>
                                    <div>
                                        <span className={styles.statLabel}>Cost Per Order ({fmtMoney(avgOrderValue)} avg)</span>
                                        <p className={styles.statSub}>
                                            2 emails ({fmtPerOrder(emailPerOrder)}) + 2 texts ({fmtPerOrder(smsPerOrder)}) + 1 payment ({fmtPerOrder(paymentFeePerOrder)})
                                        </p>
                                    </div>
                                    <strong className={styles.kpiRowNum}>{fmtPerOrder(totalPerOrder)}</strong>
                                </div>
                            </div>
                        </div>
                    )}

                    {summaryLayout === 3 && (
                        <div className={styles.kpiRibbon} aria-label="Estimated operating cost summary">
                            <div className={`${styles.kpiRibbonCell} ${styles.kpiRibbonLead}`}>
                                <span className={styles.statLabel}>Fixed · Monthly</span>
                                <span className={`${styles.statValue} ${styles.statValueGold}`}>{fmtMoney(fixedMonthly)}/mo</span>
                                <span className={styles.statSub}>Hosting, email, CMS &amp; add-ons</span>
                            </div>
                            <div className={styles.kpiRibbonCell}>
                                <span className={styles.statLabel}>Fixed · Yearly</span>
                                <span className={styles.statValue}>{fmtMoney(fixedAnnual)}/yr</span>
                                <span className={styles.statSub}>Annual software overhead</span>
                            </div>
                            <div className={styles.kpiRibbonCell}>
                                <span className={styles.statLabel}>Order Fees ({fmtMoney(grossMonthlySales)}/mo)</span>
                                <span className={styles.statValue}>{fmtMoney(paymentFeesMonthly)}/mo</span>
                                <span className={styles.statSub}>{PAYMENT_MODES[paymentMode].shortRate}</span>
                            </div>
                            <div className={styles.kpiRibbonCell}>
                                <span className={styles.statLabel}>Per Order ({fmtMoney(avgOrderValue)} avg)</span>
                                <span className={styles.statValue}>{fmtPerOrder(totalPerOrder)}</span>
                                <span className={styles.statSub}>
                                    Email {fmtPerOrder(emailPerOrder)} · SMS {fmtPerOrder(smsPerOrder)} · Card {fmtPerOrder(paymentFeePerOrder)}
                                </span>
                            </div>
                        </div>
                    )}

                    {summaryLayout === 4 && (
                        <div className={styles.kpiTwoByTwo} aria-label="Estimated operating cost summary">
                            <div className={`${styles.kpiAccentTile} ${styles.kpiAccentGold}`}>
                                <div className={styles.kpiAccentTop}>
                                    <span className={styles.statLabel}>Fixed Cost · Monthly</span>
                                    <span className={`${styles.statValue} ${styles.statValueGold}`}>{fmtMoney(fixedMonthly)}/mo</span>
                                </div>
                                <span className={styles.statSub}>Flat monthly bill · Hosting, email, CMS &amp; add-ons</span>
                            </div>
                            <div className={`${styles.kpiAccentTile} ${styles.kpiAccentGold}`}>
                                <div className={styles.kpiAccentTop}>
                                    <span className={styles.statLabel}>Fixed Cost · Yearly</span>
                                    <span className={styles.statValue}>{fmtMoney(fixedAnnual)}/yr</span>
                                </div>
                                <span className={styles.statSub}>Predictable annual software cost (before order fees)</span>
                            </div>
                            <div className={`${styles.kpiAccentTile} ${styles.kpiAccentRed}`}>
                                <div className={styles.kpiAccentTop}>
                                    <span className={styles.statLabel}>Based on Orders ({fmtMoney(grossMonthlySales)}/mo)</span>
                                    <span className={styles.statValue}>{fmtMoney(paymentFeesMonthly)}/mo</span>
                                </div>
                                <span className={styles.statSub}>Only charged on real online sales · {PAYMENT_MODES[paymentMode].shortRate}</span>
                            </div>
                            <div className={`${styles.kpiAccentTile} ${styles.kpiAccentRed}`}>
                                <div className={styles.kpiAccentTop}>
                                    <span className={styles.statLabel}>Cost Per Order ({fmtMoney(avgOrderValue)} avg)</span>
                                    <span className={styles.statValue}>{fmtPerOrder(totalPerOrder)}</span>
                                </div>
                                <span className={styles.statSub}>
                                    2 emails ({fmtPerOrder(emailPerOrder)}) + 2 texts ({fmtPerOrder(smsPerOrder)}) + 1 online payment ({fmtPerOrder(paymentFeePerOrder)})
                                </span>
                            </div>
                        </div>
                    )}

                    {summaryLayout === 5 && (
                        <div className={styles.kpiReceipt} aria-label="Estimated operating cost summary">
                            <div className={styles.kpiReceiptHeader}>
                                <span>HOFHERR MEAT CO. · OPERATING COST SUMMARY</span>
                                <span>EST. AT {fmtMoney(grossMonthlySales)}/MO ONLINE SALES</span>
                            </div>
                            <div className={styles.kpiReceiptRow}>
                                <div>
                                    <strong>Fixed Software Cost · Monthly</strong>
                                    <span className={styles.statSub}>Hosting, email, CMS &amp; selected add-ons</span>
                                </div>
                                <span className={`${styles.kpiReceiptAmt} ${styles.statValueGold}`}>{fmtMoney(fixedMonthly)}/mo</span>
                            </div>
                            <div className={styles.kpiReceiptRow}>
                                <div>
                                    <strong>Fixed Software Cost · Yearly</strong>
                                    <span className={styles.statSub}>Predictable annual software cost (before order fees)</span>
                                </div>
                                <span className={styles.kpiReceiptAmt}>{fmtMoney(fixedAnnual)}/yr</span>
                            </div>
                            <div className={styles.kpiReceiptRow}>
                                <div>
                                    <strong>Variable Order Fees ({fmtMoney(grossMonthlySales)}/mo)</strong>
                                    <span className={styles.statSub}>{PAYMENT_MODES[paymentMode].shortRate}</span>
                                </div>
                                <span className={styles.kpiReceiptAmt}>{fmtMoney(paymentFeesMonthly)}/mo</span>
                            </div>
                            <div className={`${styles.kpiReceiptRow} ${styles.kpiReceiptTotal}`}>
                                <div>
                                    <strong>All-In Cost Per Order ({fmtMoney(avgOrderValue)} avg)</strong>
                                    <span className={styles.statSub}>
                                        2 emails ({fmtPerOrder(emailPerOrder)}) + 2 texts ({fmtPerOrder(smsPerOrder)}) + 1 payment ({fmtPerOrder(paymentFeePerOrder)})
                                    </span>
                                </div>
                                <span className={styles.kpiReceiptAmt}>{fmtPerOrder(totalPerOrder)}</span>
                            </div>
                        </div>
                    )}
                </div>
            </header>

            {/* Section 1: Core Infrastructure */}
            <section id="core-stack" aria-labelledby="core-stack-heading" className="section">
                <div className="container">
                    <div className={styles.sectionInner}>
                        <div className={styles.sectionHeader}>
                            <h2 id="core-stack-heading" className={styles.sectionTitle}>
                                1. Core Hosting, Email, SMS &amp; CMS
                            </h2>
                            <p className={styles.sectionSub}>
                                These four services power the live website, automated emails, order confirmed &amp; ready
                                text messages, and menu/inventory management. Start on $0 free tiers and turn on SMS or
                                upgrades whenever you&apos;re ready.
                            </p>
                        </div>

                        <div className={styles.cardGridTwo}>
                            {/* Netlify */}
                            <article className={styles.card}>
                                <div className={styles.cardTop}>
                                    <div className={styles.cardTitleGroup}>
                                        <h3 className={styles.cardTitle}>Web Hosting</h3>
                                        <span className={styles.cardProvider}>Netlify (Global CDN + SSL)</span>
                                    </div>
                                    <span className={styles.cardPrice}>{fmtMoney(hostingCost)}/mo</span>
                                </div>
                                <p className={styles.cardDesc}>{HOSTING_COSTS[hostingTier].note}</p>
                                <div className={styles.tierRow} role="group" aria-label="Select Netlify tier">
                                    {(Object.keys(HOSTING_COSTS) as HostingTier[]).map((t) => (
                                        <button
                                            key={t}
                                            type="button"
                                            className={`${styles.tierBtn} ${hostingTier === t ? styles.tierBtnActive : ''}`}
                                            aria-pressed={hostingTier === t}
                                            onClick={() => setHostingTier(t)}
                                        >
                                            {HOSTING_COSTS[t].label}
                                        </button>
                                    ))}
                                </div>
                                <ul className={styles.bulletList}>
                                    <li className={styles.bulletItem}>Automatic HTTPS SSL certificate included</li>
                                    <li className={styles.bulletItem}>Instant deploys whenever menu or code updates</li>
                                    <li className={styles.bulletItem}>Serverless API routes for checkout, auth &amp; admin</li>
                                </ul>
                            </article>

                            {/* Resend */}
                            <article className={styles.card}>
                                <div className={styles.cardTop}>
                                    <div className={styles.cardTitleGroup}>
                                        <h3 className={styles.cardTitle}>Email Sending</h3>
                                        <span className={styles.cardProvider}>Resend (Transactional + Drops)</span>
                                    </div>
                                    <span className={styles.cardPrice}>{fmtMoney(emailCost)}/mo</span>
                                </div>
                                <p className={styles.cardDesc}>{EMAIL_COSTS[emailTier].note}</p>
                                <div className={styles.tierRow} role="group" aria-label="Select Resend tier">
                                    {(Object.keys(EMAIL_COSTS) as EmailTier[]).map((t) => (
                                        <button
                                            key={t}
                                            type="button"
                                            className={`${styles.tierBtn} ${emailTier === t ? styles.tierBtnActive : ''}`}
                                            aria-pressed={emailTier === t}
                                            onClick={() => setEmailTier(t)}
                                        >
                                            {EMAIL_COSTS[t].label}
                                        </button>
                                    ))}
                                </div>
                                <ul className={styles.bulletList}>
                                    <li className={styles.bulletItem}>Order receipts, pickup ready alerts &amp; catering quotes</li>
                                    <li className={styles.bulletItem}>Restock notifications &amp; password resets</li>
                                    <li className={styles.bulletItem}>Weekly Butcher Newsletter &amp; holiday roast blasts</li>
                                </ul>
                            </article>

                            {/* Bird SMS */}
                            <article className={`${styles.card} ${enableSms ? styles.cardActive : ''}`}>
                                <div className={styles.addonHeader}>
                                    <div className={styles.cardTitleGroup}>
                                        <h3 className={styles.cardTitle}>Text Messages (SMS)</h3>
                                        <span className={styles.cardProvider}>Bird (Order Confirmed &amp; Ready Texts)</span>
                                    </div>
                                    <div className={styles.cardTop}>
                                        <span className={styles.cardPrice}>{fmtMoney(smsCost)}/mo</span>
                                        <Toggle
                                            size="md"
                                            checked={enableSms}
                                            onChange={setEnableSms}
                                            label="Include SMS text messaging"
                                            hideLabel
                                        />
                                    </div>
                                </div>
                                <p className={styles.cardDesc}>
                                    Automatically sends a text + email when an order is confirmed and the moment staff mark
                                    it ready for pickup at the counter.
                                </p>
                                {enableSms && (
                                    <div className={styles.sliderBlock}>
                                        <label htmlFor="cost-sms" className={styles.sliderHeader}>
                                            <span>Estimated Texts / Month</span>
                                            <output className={styles.sliderOut}>
                                                {monthlyTexts.toLocaleString()} SMS ({fmtMoney(smsCost)}/mo)
                                            </output>
                                        </label>
                                        <input
                                            id="cost-sms"
                                            type="range"
                                            className={styles.range}
                                            min={100}
                                            max={3000}
                                            step={100}
                                            value={monthlyTexts}
                                            onChange={(e) => setMonthlyTexts(Number(e.target.value))}
                                        />
                                    </div>
                                )}
                                <ul className={styles.bulletList}>
                                    <li className={styles.bulletItem}>Dedicated local (847) number: <strong>$0.50/mo</strong></li>
                                    <li className={styles.bulletItem}>US Low-Volume A2P 10DLC campaign: <strong>$1.50/mo</strong> (covers up to 6,000 texts/day)</li>
                                    <li className={styles.bulletItem}>Usage: <strong>~$0.0075 per text</strong> incl. US carrier fees (500 texts ≈ $3.75)</li>
                                </ul>
                                <div className={styles.smsPreviewGrid} aria-label="Sample automated text messages">
                                    <div className={styles.smsPreviewItem}>
                                        <div className={styles.smsPreviewMeta}>
                                            <span className={styles.smsPreviewTag}>1 · Order Confirmed</span>
                                            <span className={styles.smsPreviewTime}>Instant on checkout</span>
                                        </div>
                                        <p className={styles.smsBubble}>
                                            Hofherr Meat Co.: Thanks, Michael! Order #4F9A2B is confirmed for The Butcher
                                            Shop (300 Happ Rd, Northfield). Pickup: Today · 2:30 PM. Est. total:{' '}
                                            {fmtMoney(avgOrderValue)} (Pay at pickup). We&apos;ll text you the moment
                                            it&apos;s wrapped &amp; ready! Questions? (847) 441-6328
                                        </p>
                                    </div>
                                    <div className={styles.smsPreviewItem}>
                                        <div className={styles.smsPreviewMeta}>
                                            <span className={styles.smsPreviewTagReady}>2 · Order Ready</span>
                                            <span className={styles.smsPreviewTime}>When staff tap Ready</span>
                                        </div>
                                        <p className={styles.smsBubble}>
                                            Hofherr Meat Co.: Hey Michael, your order #4F9A2B is wrapped &amp; READY for
                                            pickup at The Butcher Shop (300 Happ Rd, Northfield)! Pay at the counter when
                                            you pick up. Questions? (847) 441-6328
                                        </p>
                                    </div>
                                </div>
                            </article>

                            {/* Sanity CMS */}
                            <article className={styles.card}>
                                <div className={styles.cardTop}>
                                    <div className={styles.cardTitleGroup}>
                                        <h3 className={styles.cardTitle}>Menu &amp; Data CMS</h3>
                                        <span className={styles.cardProvider}>Sanity.io + Domain (~$18/yr)</span>
                                    </div>
                                    <span className={styles.cardPrice}>{fmtMoney(cmsCost)}/mo</span>
                                </div>
                                <p className={styles.cardDesc}>{CMS_COSTS[cmsTier].note}</p>
                                <div className={styles.tierRow} role="group" aria-label="Select Sanity tier">
                                    {(Object.keys(CMS_COSTS) as CmsTier[]).map((t) => (
                                        <button
                                            key={t}
                                            type="button"
                                            className={`${styles.tierBtn} ${cmsTier === t ? styles.tierBtnActive : ''}`}
                                            aria-pressed={cmsTier === t}
                                            onClick={() => setCmsTier(t)}
                                        >
                                            {CMS_COSTS[t].label}
                                        </button>
                                    ))}
                                </div>
                                <ul className={styles.bulletList}>
                                    <li className={styles.bulletItem}>Live product catalog, prices, stock &amp; store hours</li>
                                    <li className={styles.bulletItem}>Customer accounts, orders &amp; newsletter list</li>
                                    <li className={styles.bulletItem}>Domain renewal (~$12–$20/yr) already included above</li>
                                </ul>
                            </article>
                        </div>
                    </div>
                </div>
            </section>

            {/* Section 2: Online Payments (Pay at Store & Stripe) */}
            <section id="online-payments" aria-labelledby="online-payments-heading" className="section">
                <div className="container">
                    <div className={styles.sectionInner}>
                        <div className={styles.sectionHeader}>
                            <h2 id="online-payments-heading" className={styles.sectionTitle}>
                                2. Payments (Pay at Store, Stripe Online &amp; Counter Reader)
                            </h2>
                            <p className={styles.sectionSub}>
                                Order Online defaults to <strong>Pay at Store ($0 online fee)</strong> so customers pay at
                                pickup. For online card checkout, <strong>Stripe</strong> charges{' '}
                                <strong>2.9% + 30¢</strong> per card payment with no monthly fee. At the counter, a Stripe
                                card reader charges <strong>2.7% + 5¢</strong> per tap, dip or swipe, and the reader itself
                                is a one-time purchase.</p>
                        </div>

                        <div className={styles.tierRow} role="group" aria-label="Select payment fee strategy">
                            {(Object.keys(PAYMENT_MODES) as PaymentMode[]).map((mode) => (
                                <button
                                    key={mode}
                                    type="button"
                                    className={`${styles.tierBtn} ${paymentMode === mode ? styles.tierBtnActive : ''}`}
                                    aria-pressed={paymentMode === mode}
                                    onClick={() => setPaymentMode(mode)}
                                >
                                    {PAYMENT_MODES[mode].label}
                                </button>
                            ))}
                        </div>

                        <div className={styles.calcBox}>
                            <div className={styles.calcControls}>
                                <div className={styles.sliderBlock}>
                                    <label htmlFor="cost-orders" className={styles.sliderHeader}>
                                        <span>Estimated Monthly Online Orders</span>
                                        <output className={styles.sliderOut}>{monthlyOrders} orders/mo</output>
                                    </label>
                                    <input
                                        id="cost-orders"
                                        type="range"
                                        className={styles.range}
                                        min={0}
                                        max={500}
                                        step={10}
                                        value={monthlyOrders}
                                        onChange={(e) => setMonthlyOrders(Number(e.target.value))}
                                    />
                                </div>

                                <div className={styles.sliderBlock}>
                                    <label htmlFor="cost-aov" className={styles.sliderHeader}>
                                        <span>Average Online Order Value</span>
                                        <output className={styles.sliderOut}>{fmtMoney(avgOrderValue)}</output>
                                    </label>
                                    <input
                                        id="cost-aov"
                                        type="range"
                                        className={styles.range}
                                        min={20}
                                        max={250}
                                        step={5}
                                        value={avgOrderValue}
                                        onChange={(e) => setAvgOrderValue(Number(e.target.value))}
                                    />
                                </div>

                                <ul className={styles.bulletList}>
                                    <li className={styles.bulletItem}>Direct bank payouts (2-day rolling deposit) with $0 payout fee</li>
                                    <li className={styles.bulletItem}>Built-in fraud protection, Apple Pay &amp; Google Pay checkout</li>
                                    <li className={styles.bulletItem}>Optional: add a small online convenience fee to offset processing</li>
                                </ul>
                            </div>

                            <div className={styles.calcResults}>
                                <div className={styles.resultRow}>
                                    <span className={styles.resultLabel}>Gross Online Sales</span>
                                    <span className={styles.resultVal}>{fmtMoney(grossMonthlySales)}/mo</span>
                                </div>
                                <div className={styles.resultRow}>
                                    <span className={styles.resultLabel}>
                                        Processing Fees ({effectiveFeePct.toFixed(2)}% effective)
                                    </span>
                                    <span className={styles.resultVal}>{fmtMoney(paymentFeesMonthly)}/mo</span>
                                </div>
                                <div className={styles.resultRow}>
                                    <span className={styles.resultLabel}>Net Deposited to Hofherr</span>
                                    <span className={`${styles.resultVal} ${styles.resultValGold}`}>
                                        {fmtMoney(netMonthlyRevenue)}/mo
                                    </span>
                                </div>
                                <div className={styles.resultRow}>
                                    <span className={styles.resultLabel}>
                                        Variable Cost / Order (2 emails + 2 texts + payment)
                                    </span>
                                    <span className={styles.resultVal}>
                                        {fmtPerOrder(totalPerOrder)}/order
                                    </span>
                                </div>
                                <p className={styles.resultNote}>
                                    {PAYMENT_MODES[paymentMode].note}
                                </p>
                            </div>
                        </div>

                        <div className={styles.tableWrap}>
                            <table className={styles.table}>
                                <thead>
                                    <tr>
                                        <th>Payment Option</th>
                                        <th>Monthly Fee</th>
                                        <th>Online Card Rate</th>
                                        <th>Debit Rate</th>
                                        <th>Best For</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td><strong>Pay at Store (Default)</strong></td>
                                        <td className={styles.mono}>$0/mo</td>
                                        <td className={styles.mono}>$0 online</td>
                                        <td className={styles.mono}>In-store POS</td>
                                        <td>Weighted butcher cuts — zero online card fees</td>
                                    </tr>
                                    <tr>
                                        <td><strong>Stripe (Online Cards)</strong></td>
                                        <td className={styles.mono}>$0/mo</td>
                                        <td className={styles.mono}>2.9% + $0.30</td>
                                        <td className={styles.mono}>Same rate</td>
                                        <td>Online checkout with the card saved for the exact weighed total</td>
                                    </tr>
                                    <tr>
                                        <td><strong>Stripe Reader (Counter)</strong></td>
                                        <td className={styles.mono}>$0/mo</td>
                                        <td className={styles.mono}>2.7% + $0.05</td>
                                        <td className={styles.mono}>Same rate</td>
                                        <td>Walk-in sales; reader is one-time, about $299 (S710) to $329 (S700) each, so $598 to $658 for two stores</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                        <p className={styles.resultNote}>
                            Also budget a few dollars a month for safety: off-site backup storage is about $6.95 per TB per month
                            with the first 10 GB free (so $0 to $1 for this shop), and a shared password manager for three people
                            is about $12 to $27 a month. Prices come from the vendors&apos; pages and change, so recheck at purchase.
                        </p>
                    </div>
                </div>
            </section>

            {/* Section 3: Included Free Services */}
            <section id="included-services" aria-labelledby="included-services-heading" className="section">
                <div className="container">
                    <div className={styles.sectionInner}>
                        <div className={styles.sectionHeader}>
                            <h2 id="included-services-heading" className={styles.sectionTitle}>
                                3. Included at $0/mo
                            </h2>
                            <p className={styles.sectionSub}>
                                Already built into the site and covered under generous free tiers for a two-location North Shore shop.
                            </p>
                        </div>

                        <article className={styles.card}>
                            <div className={styles.cardTop}>
                                <div className={styles.cardTitleGroup}>
                                    <h3 className={styles.cardTitle}>Maps, Analytics, Auth &amp; Security</h3>
                                    <span className={styles.cardProvider}>No monthly subscription required</span>
                                </div>
                                <span className={styles.cardPrice}>$0/mo</span>
                            </div>
                            <ul className={styles.bulletList}>
                                <li className={styles.bulletItem}><strong>Google Maps</strong>: $200/mo free credit (~28,000 map loads/mo) — swap to Hofherr&apos;s own Google Cloud API key before launch</li>
                                <li className={styles.bulletItem}><strong>Customer Accounts &amp; Admin Login</strong>: Built-in NextAuth ($0)</li>
                                <li className={styles.bulletItem}><strong>Google Analytics &amp; SEO</strong>: Free ($0)</li>
                                <li className={styles.bulletItem}><strong>SSL Certificates &amp; DDoS Protection</strong>: Included with Netlify ($0)</li>
                            </ul>
                        </article>
                    </div>
                </div>
            </section>

            {/* Section 4: Itemized Summary Table */}
            <section id="cost-table" aria-labelledby="cost-table-heading" className="section">
                <div className="container">
                    <div className={styles.sectionInner}>
                        <div className={styles.sectionHeader}>
                            <h2 id="cost-table-heading" className={styles.sectionTitle}>
                                4. Itemized Monthly Summary
                            </h2>
                            <p className={styles.sectionSub}>
                                Full line-by-line view of your current selections above.
                            </p>
                        </div>

                        <div className={styles.tableWrap}>
                            <table className={styles.table}>
                                <thead>
                                    <tr>
                                        <th>Service</th>
                                        <th>Provider / Plan</th>
                                        <th>What It Covers</th>
                                        <th>Est. Monthly</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    <tr>
                                        <td><strong>Web Hosting</strong></td>
                                        <td>Netlify · {HOSTING_COSTS[hostingTier].label}</td>
                                        <td>Website, CDN, SSL, serverless API routes</td>
                                        <td className={styles.mono}>{fmtMoney(hostingCost)}</td>
                                    </tr>
                                    <tr>
                                        <td><strong>Email Sending</strong></td>
                                        <td>Resend · {EMAIL_COSTS[emailTier].label}</td>
                                        <td>Order receipts, catering quotes, restock alerts, newsletter</td>
                                        <td className={styles.mono}>{fmtMoney(emailCost)}</td>
                                    </tr>
                                    <tr>
                                        <td><strong>Menu &amp; Data CMS</strong></td>
                                        <td>Sanity · {CMS_COSTS[cmsTier].label}</td>
                                        <td>Products, inventory, hours, customer &amp; order records</td>
                                        <td className={styles.mono}>{fmtMoney(cmsCost)}</td>
                                    </tr>
                                    <tr>
                                        <td><strong>Domain Renewal</strong></td>
                                        <td>Registrar (~$18/yr)</td>
                                        <td><code>hofherrmeatco.com</code> annual domain</td>
                                        <td className={styles.mono}>{fmtMoney(domainMonthly)}</td>
                                    </tr>
                                    <tr>
                                        <td><strong>Online Payments</strong></td>
                                        <td>{PAYMENT_MODES[paymentMode].label}</td>
                                        <td>{monthlyOrders} orders @ {fmtMoney(avgOrderValue)} avg</td>
                                        <td className={styles.mono}>{fmtMoney(paymentFeesMonthly)}*</td>
                                    </tr>
                                    {enableSms && (
                                        <tr>
                                            <td><strong>SMS / Text Alerts</strong></td>
                                            <td>Bird ({monthlyTexts.toLocaleString()} SMS/mo)</td>
                                            <td>Local number ($0.50) + Low-Volume 10DLC ($1.50) + per-SMS usage</td>
                                            <td className={styles.mono}>{fmtMoney(smsCost)}</td>
                                        </tr>
                                    )}
                                    <tr className={styles.tableTotalRow}>
                                        <td colSpan={3}>Total Fixed Monthly Software (excluding per-order payment fees*)</td>
                                        <td className={styles.mono}>{fmtMoney(fixedMonthly)}/mo</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </section>
        </main>
    );
}

