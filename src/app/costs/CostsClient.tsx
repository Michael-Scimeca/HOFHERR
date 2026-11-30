'use client';

import { useState } from 'react';
import Toggle from '@/components/Toggle';
import styles from './page.module.css';

type HostingTier = 'starter' | 'pro';
type EmailTier = 'free' | 'pro' | 'scale';
type CmsTier = 'free' | 'growth';
type PaymentMode = 'pay-at-pickup' | 'helcim' | 'helcim-fee-saver' | 'ach-catering' | 'stripe-standard';

const PAYMENT_MODES: Record<
    PaymentMode,
    { label: string; shortRate: string; note: string }
> = {
    'pay-at-pickup': {
        label: 'Pay at Store ($0 online)',
        shortRate: '$0 online fee · pay at counter on existing POS',
        note: 'Default on Order Online: customers reserve online for free and pay at pickup (ideal for weighted butcher cuts, cash = $0, lower in-store tap rates).',
    },
    helcim: {
        label: 'Helcim ⭐ (~2.27% + 25¢)',
        shortRate: '~2.27% + $0.25 credit · ~0.55% + $0.25 debit · $0/mo',
        note: 'Recommended online card processor: Interchange + 0.50% + $0.25 with $0/mo fee and automatic volume discounts. Much cheaper than Stripe on debit & Visa/MC.',
    },
    'helcim-fee-saver': {
        label: 'Helcim Fee Saver ($0 net)',
        shortRate: '$0 net to Hofherr · credit fee passed, debit free',
        note: 'Built into Helcim (legal in Illinois with checkout disclosure): passes credit card fee to customer while keeping debit free.',
    },
    'ach-catering': {
        label: 'ACH Bank Transfer (0.8%, $5 cap)',
        shortRate: '0.8% capped at $5/order · huge savings on catering',
        note: 'Best for catering & holiday roast invoices — a $1,500 pig roast costs $5 instead of $43.80.',
    },
    'stripe-standard': {
        label: 'Stripe Cards (2.9% + 30¢)',
        shortRate: '2.9% + $0.30 · standard flat-rate online cards',
        note: 'Standard flat-rate online cards (Visa/MC/Amex, Apple Pay, Google Pay). Highest per-order fee among the options here.',
    },
};

const HOSTING_COSTS: Record<HostingTier, { label: string; monthly: number; note: string }> = {
    starter: { label: 'Starter ($0)', monthly: 0, note: '100 GB bandwidth · great for launch & testing' },
    pro: { label: 'Pro ($19/mo)', monthly: 19, note: '1 TB bandwidth · faster builds · commercial SLA' },
};

const EMAIL_COSTS: Record<EmailTier, { label: string; monthly: number; note: string }> = {
    free: { label: 'Free ($0)', monthly: 0, note: '3,000 emails/mo · 100/day cap' },
    pro: { label: 'Pro ($20/mo)', monthly: 20, note: '50,000 emails/mo · no daily cap (recommended for newsletter)' },
    scale: { label: 'Scale ($90/mo)', monthly: 90, note: '100,000 emails/mo · dedicated IP available' },
};

const CMS_COSTS: Record<CmsTier, { label: string; monthly: number; note: string }> = {
    free: { label: 'Free ($0)', monthly: 0, note: 'Up to 10k docs & 100 GB CDN bandwidth · plenty for 2 shops' },
    growth: { label: 'Growth ($15/seat)', monthly: 15, note: '1 seat · higher API quotas & scheduled publishing' },
};

const fmtMoney = (n: number) =>
    n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: n % 1 === 0 ? 0 : 2 });

export default function CostsClient() {
    // Core tiers (default to $0 free launch tiers)
    const [hostingTier, setHostingTier] = useState<HostingTier>('starter');
    const [emailTier, setEmailTier] = useState<EmailTier>('free');
    const [cmsTier, setCmsTier] = useState<CmsTier>('free');

    // Online payment calculator (default: Pay at Store = $0 online fee)
    const [paymentMode, setPaymentMode] = useState<PaymentMode>('pay-at-pickup');
    const [monthlyOrders, setMonthlyOrders] = useState(120);
    const [avgOrderValue, setAvgOrderValue] = useState(65);

    // Optional paid add-ons
    const [enableSms, setEnableSms] = useState(false);
    const [monthlyTexts, setMonthlyTexts] = useState(500);
    const [enableAiChat, setEnableAiChat] = useState(false);
    const [enableWorkspaceEmail, setEnableWorkspaceEmail] = useState(false);
    const [workspaceSeats, setWorkspaceSeats] = useState(2);

    // Core fixed monthly
    const domainMonthly = 1.5; // ~$18/yr domain renewal
    const hostingCost = HOSTING_COSTS[hostingTier].monthly;
    const emailCost = EMAIL_COSTS[emailTier].monthly;
    const cmsCost = CMS_COSTS[cmsTier].monthly;

    // Optional add-on costs
    // Twilio US SMS: $1.15 local number + $15/mo A2P 10DLC campaign + ~$0.0083/SMS
    const smsCost = enableSms ? 1.15 + 15 + monthlyTexts * 0.0083 : 0;
    const aiChatCost = enableAiChat ? 10 : 0; // ~$5–$15/mo typical API usage
    const workspaceCost = enableWorkspaceEmail ? workspaceSeats * 7 : 0; // Google Workspace Business Starter

    const fixedMonthly = hostingCost + emailCost + cmsCost + domainMonthly + smsCost + aiChatCost + workspaceCost;
    const fixedAnnual = fixedMonthly * 12;

    // Online payment processing fees based on selected strategy
    const grossMonthlySales = monthlyOrders * avgOrderValue;
    const baselineStripeFees = monthlyOrders > 0 ? grossMonthlySales * 0.029 + monthlyOrders * 0.3 : 0;
    const stripeFeesMonthly = (() => {
        if (monthlyOrders <= 0) return 0;
        switch (paymentMode) {
            case 'pay-at-pickup':
            case 'helcim-fee-saver':
                return 0;
            case 'ach-catering':
                return monthlyOrders * Math.min(5, avgOrderValue * 0.008);
            case 'helcim':
                return grossMonthlySales * 0.0227 + monthlyOrders * 0.25;
            case 'stripe-standard':
            default:
                return baselineStripeFees;
        }
    })();
    const monthlySavingsVsStripe = Math.max(0, baselineStripeFees - stripeFeesMonthly);
    const effectiveStripePct = grossMonthlySales > 0 ? (stripeFeesMonthly / grossMonthlySales) * 100 : 0;
    const netMonthlyRevenue = grossMonthlySales - stripeFeesMonthly;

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
                            transactional &amp; newsletter email with Resend, Stripe online payments, optional SMS text
                            alerts, and any future add-ons. Adjust the toggles and sliders below to model your exact monthly budget.
                        </p>
                    </div>

                    <div className={styles.summaryStrip} aria-label="Estimated operating cost summary">
                        <div className={`${styles.summaryStat} ${styles.summaryStatHighlight}`}>
                            <span className={styles.statLabel}>Fixed Monthly Software</span>
                            <span className={`${styles.statValue} ${styles.statValueGold}`}>{fmtMoney(fixedMonthly)}/mo</span>
                            <span className={styles.statSub}>Hosting, email, CMS &amp; selected add-ons</span>
                        </div>
                        <div className={styles.summaryStat}>
                            <span className={styles.statLabel}>Fixed Annual Total</span>
                            <span className={styles.statValue}>{fmtMoney(fixedAnnual)}/yr</span>
                            <span className={styles.statSub}>Predictable flat infrastructure cost</span>
                        </div>
                        <div className={styles.summaryStat}>
                            <span className={styles.statLabel}>Online Payment Fees</span>
                            <span className={styles.statValue}>{fmtMoney(stripeFeesMonthly)}/mo</span>
                            <span className={styles.statSub}>
                                {PAYMENT_MODES[paymentMode].shortRate}
                            </span>
                        </div>
                        <div className={styles.summaryStat}>
                            <span className={styles.statLabel}>Lean Launch Minimum</span>
                            <span className={styles.statValue}>$1.50/mo</span>
                            <span className={styles.statSub}>Free tiers on Netlify, Resend &amp; Sanity</span>
                        </div>
                    </div>
                </div>
            </header>

            {/* Section 1: Core Infrastructure */}
            <section id="core-stack" aria-labelledby="core-stack-heading" className="section">
                <div className="container">
                    <div className={styles.sectionInner}>
                        <div className={styles.sectionHeader}>
                            <h2 id="core-stack-heading" className={styles.sectionTitle}>
                                1. Core Hosting, Email &amp; CMS
                            </h2>
                            <p className={styles.sectionSub}>
                                These three services power the live website, menu &amp; inventory management, and automated emails.
                                You can start on $0 free tiers and upgrade only when traffic or email volume grows.
                            </p>
                        </div>

                        <div className={styles.cardGrid}>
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

            {/* Section 2: Stripe Online Payments */}
            <section id="stripe-payments" aria-labelledby="stripe-payments-heading" className="section">
                <div className="container">
                    <div className={styles.sectionInner}>
                        <div className={styles.sectionHeader}>
                            <h2 id="stripe-payments-heading" className={styles.sectionTitle}>
                                2. Online Payments &amp; Ways to Lower Fees
                            </h2>
                            <p className={styles.sectionSub}>
                                Standard Stripe is <strong>2.9% + $0.30</strong> per online order with <strong>$0 monthly fee</strong>,
                                but you can dramatically cut — or eliminate — online processing fees using any of the options below.
                            </p>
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
                                        Processing Fees ({effectiveStripePct.toFixed(2)}% effective)
                                    </span>
                                    <span className={styles.resultVal}>{fmtMoney(stripeFeesMonthly)}/mo</span>
                                </div>
                                {monthlySavingsVsStripe > 0 && (
                                    <div className={styles.resultRow}>
                                        <span className={styles.resultLabel}>Savings vs Standard Stripe</span>
                                        <span className={`${styles.resultVal} ${styles.resultValGold}`}>
                                            -{fmtMoney(monthlySavingsVsStripe)}/mo ({fmtMoney(monthlySavingsVsStripe * 12)}/yr)
                                        </span>
                                    </div>
                                )}
                                <div className={styles.resultRow}>
                                    <span className={styles.resultLabel}>Net Deposited to Hofherr</span>
                                    <span className={`${styles.resultVal} ${styles.resultValGold}`}>
                                        {fmtMoney(netMonthlyRevenue)}/mo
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
                                        <th>Payment Processor</th>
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
                                        <td><strong>Helcim ⭐ (Recommended Online)</strong></td>
                                        <td className={styles.mono}>$0/mo</td>
                                        <td className={styles.mono}>~2.27% + $0.25</td>
                                        <td className={styles.mono}>~0.55% + $0.25</td>
                                        <td>Lowest $0/mo online card rate + built-in Fee Saver</td>
                                    </tr>
                                    <tr>
                                        <td><strong>ACH Bank Transfer</strong></td>
                                        <td className={styles.mono}>$0/mo</td>
                                        <td className={styles.mono}>0.8% ($5 max)</td>
                                        <td className={styles.mono}>Bank</td>
                                        <td>Big catering &amp; holiday roast invoices ($1,500 = $5)</td>
                                    </tr>
                                    <tr>
                                        <td><strong>Stripe / Square Online</strong></td>
                                        <td className={styles.mono}>$0/mo</td>
                                        <td className={styles.mono}>2.9% + $0.30</td>
                                        <td className={styles.mono}>2.9% + $0.30</td>
                                        <td>Standard flat-rate (higher cost on debit &amp; Visa/MC)</td>
                                    </tr>
                                    <tr>
                                        <td><strong>PayPal / Venmo</strong></td>
                                        <td className={styles.mono}>$0/mo</td>
                                        <td className={styles.mono}>2.99%–3.49% + $0.49</td>
                                        <td className={styles.mono}>Same</td>
                                        <td>Most expensive — not recommended</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            </section>

            {/* Section 3: Optional Add-Ons (SMS, AI, Email, Maps) */}
            <section id="optional-addons" aria-labelledby="optional-addons-heading" className="section">
                <div className="container">
                    <div className={styles.sectionInner}>
                        <div className={styles.sectionHeader}>
                            <h2 id="optional-addons-heading" className={styles.sectionTitle}>
                                3. Optional Features That Add Cost
                            </h2>
                            <p className={styles.sectionSub}>
                                None of these are required to launch. Toggle any add-on below to include it in your monthly
                                estimate above.
                            </p>
                        </div>

                        <div className={styles.cardGridTwo}>
                            {/* Twilio SMS */}
                            <article className={`${styles.card} ${enableSms ? styles.cardActive : ''}`}>
                                <div className={styles.addonHeader}>
                                    <div className={styles.cardTitleGroup}>
                                        <h3 className={styles.cardTitle}>SMS / Text Messages</h3>
                                        <span className={styles.cardProvider}>Twilio (Order Ready &amp; VIP Drops)</span>
                                    </div>
                                    <Toggle
                                        size="md"
                                        checked={enableSms}
                                        onChange={setEnableSms}
                                        label="Include SMS text messaging"
                                        hideLabel
                                    />
                                </div>
                                <p className={styles.cardDesc}>
                                    Send &ldquo;Your order is ready at the counter&rdquo; texts, restock alerts, or holiday
                                    roast reminders directly to customers&apos; phones.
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
                                    <li className={styles.bulletItem}>Dedicated local (847) number: <strong>$1.15/mo</strong></li>
                                    <li className={styles.bulletItem}>US carrier A2P 10DLC campaign compliance: <strong>$15/mo</strong> (+~$19 one-time setup)</li>
                                    <li className={styles.bulletItem}>Usage: <strong>~$0.0083 per text</strong> (500 texts ≈ $4.15)</li>
                                </ul>
                            </article>

                            {/* AI Assistant */}
                            <article className={`${styles.card} ${enableAiChat ? styles.cardActive : ''}`}>
                                <div className={styles.addonHeader}>
                                    <div className={styles.cardTitleGroup}>
                                        <h3 className={styles.cardTitle}>AI Butcher Concierge</h3>
                                        <span className={styles.cardProvider}>Gemini / OpenAI API (~$10/mo)</span>
                                    </div>
                                    <Toggle
                                        size="md"
                                        checked={enableAiChat}
                                        onChange={setEnableAiChat}
                                        label="Include AI chat assistant"
                                        hideLabel
                                    />
                                </div>
                                <p className={styles.cardDesc}>
                                    Answers customer questions 24/7 about cooking temps, cut recommendations, catering headcounts,
                                    and shop hours.
                                </p>
                                <ul className={styles.bulletList}>
                                    <li className={styles.bulletItem}>Pay-as-you-go API tokens: <strong>~$5–$15/mo</strong> for local shop volume</li>
                                    <li className={styles.bulletItem}>Zero monthly fee if you use static FAQ / rule-based replies</li>
                                </ul>
                            </article>

                            {/* Business Email Inboxes */}
                            <article className={`${styles.card} ${enableWorkspaceEmail ? styles.cardActive : ''}`}>
                                <div className={styles.addonHeader}>
                                    <div className={styles.cardTitleGroup}>
                                        <h3 className={styles.cardTitle}>Staff Email Inboxes</h3>
                                        <span className={styles.cardProvider}>Google Workspace ($7/seat/mo)</span>
                                    </div>
                                    <Toggle
                                        size="md"
                                        checked={enableWorkspaceEmail}
                                        onChange={setEnableWorkspaceEmail}
                                        label="Include Google Workspace seats"
                                        hideLabel
                                    />
                                </div>
                                <p className={styles.cardDesc}>
                                    Branded inboxes like <code>orders@hofherrmeatco.com</code> or <code>catering@hofherrmeatco.com</code>.
                                    Skip if you already pay for Microsoft 365 or Google Workspace.
                                </p>
                                {enableWorkspaceEmail && (
                                    <div className={styles.sliderBlock}>
                                        <label htmlFor="cost-seats" className={styles.sliderHeader}>
                                            <span>Staff Inboxes</span>
                                            <output className={styles.sliderOut}>
                                                {workspaceSeats} seats ({fmtMoney(workspaceCost)}/mo)
                                            </output>
                                        </label>
                                        <input
                                            id="cost-seats"
                                            type="range"
                                            className={styles.range}
                                            min={1}
                                            max={10}
                                            step={1}
                                            value={workspaceSeats}
                                            onChange={(e) => setWorkspaceSeats(Number(e.target.value))}
                                        />
                                    </div>
                                )}
                            </article>

                            {/* Free / Included Services */}
                            <article className={styles.card}>
                                <div className={styles.cardTop}>
                                    <div className={styles.cardTitleGroup}>
                                        <h3 className={styles.cardTitle}>Included at $0/mo</h3>
                                        <span className={styles.cardProvider}>Maps, Analytics, Auth &amp; Security</span>
                                    </div>
                                    <span className={styles.cardPrice}>$0/mo</span>
                                </div>
                                <p className={styles.cardDesc}>
                                    Already built in and covered under generous free tiers for a two-location North Shore shop:
                                </p>
                                <ul className={styles.bulletList}>
                                    <li className={styles.bulletItem}><strong>Google Maps</strong>: $200/mo free credit (~28,000 map loads/mo)</li>
                                    <li className={styles.bulletItem}><strong>Customer Accounts &amp; Admin Login</strong>: Built-in NextAuth ($0)</li>
                                    <li className={styles.bulletItem}><strong>Google Analytics &amp; SEO</strong>: Free ($0)</li>
                                    <li className={styles.bulletItem}><strong>SSL Certificates &amp; DDoS Protection</strong>: Included with Netlify ($0)</li>
                                </ul>
                            </article>
                        </div>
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
                                        <td className={styles.mono}>{fmtMoney(stripeFeesMonthly)}*</td>
                                    </tr>
                                    {enableSms && (
                                        <tr>
                                            <td><strong>SMS / Text Alerts</strong></td>
                                            <td>Twilio ({monthlyTexts.toLocaleString()} SMS/mo)</td>
                                            <td>Local number ($1.15) + A2P 10DLC ($15) + per-SMS usage</td>
                                            <td className={styles.mono}>{fmtMoney(smsCost)}</td>
                                        </tr>
                                    )}
                                    {enableAiChat && (
                                        <tr>
                                            <td><strong>AI Butcher Concierge</strong></td>
                                            <td>Gemini / OpenAI API</td>
                                            <td>24/7 customer Q&amp;A, cooking &amp; catering help</td>
                                            <td className={styles.mono}>{fmtMoney(aiChatCost)}</td>
                                        </tr>
                                    )}
                                    {enableWorkspaceEmail && (
                                        <tr>
                                            <td><strong>Staff Email Inboxes</strong></td>
                                            <td>Google Workspace ({workspaceSeats} seats)</td>
                                            <td>Custom <code>@hofherrmeatco.com</code> staff inboxes</td>
                                            <td className={styles.mono}>{fmtMoney(workspaceCost)}</td>
                                        </tr>
                                    )}
                                    <tr className={styles.tableTotalRow}>
                                        <td colSpan={3}>Total Fixed Monthly Software (excluding per-order Stripe fees*)</td>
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

