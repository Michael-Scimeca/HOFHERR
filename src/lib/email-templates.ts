/**
 * Hofherr Meat Co. — Branded Editorial Steakhouse Email Templates
 *
 * Unified design system:
 * - Obsidian outer canvas (#070707) & card surface (#111111)
 * - 5px signature crimson left rail (#cc0e1d) & subtle hairline border (#242424)
 * - Brushed gold eyebrow & numbered editorial steps (#c9a96e)
 * - Bold 2-line white + crimson uppercase display headlines
 * - Full-width crimson uppercase CTA button
 * - Anti-inversion dark-mode meta tags for Apple Mail, Gmail & Outlook
 */

import { resolveOrderCutPieces, type OrderCutPiece } from '@/lib/cutCollector';
import {
    WEIGHT_TOLERANCE,
    capOrderMaxTotal,
    estimateStandardLb,
    formatPounds,
    getDepositSummary,
    isWeightedPrice,
    round2,
} from '@/app/online-orders/storefrontData';
import { computeMaxTax, computeOrderTax } from '@/lib/tax';
import { STORE_LOCATIONS } from '@/lib/siteContact';
import { getBaseUrl } from '@/lib/getBaseUrl';

const PLAIN_TEXT_FOOTER = '— Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · (847) 441-MEAT';
const UNSUBSCRIBE_FALLBACK = 'mailto:butcher@hofherrmeatco.com?subject=Unsubscribe';

function safeEsc(raw: string): string {
    return String(raw)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function parsePriceValue(price: string | number | undefined): number {
    if (typeof price === 'number') return price;
    const m = String(price || '').match(/\$([\d.]+)/);
    return m ? parseFloat(m[1]) : 0;
}

/* ── Shared Editorial Steakhouse Wrapper ─────────────────────────────── */
function wrapEditorial(params: {
    title: string;
    eyebrow?: string;
    headlineWhite: string;
    headlineRed: string;
    leadHtml: string;
    bodyRowsHtml: string;
    ctaLabel: string;
    ctaUrl: string;
    secondaryNoteHtml?: string;
}): string {
    const eyebrow = params.eyebrow || 'HOFHERR MEAT CO.';
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="color-scheme" content="dark only" />
    <meta name="supported-color-schemes" content="dark only" />
    <title>${safeEsc(params.title)}</title>
    <style>
        @keyframes hmcRedPulse {
            0%, 100% { background-color: #cc0e1d; border-color: #cc0e1d; opacity: 1; }
            50% { background-color: #7c0811; border-color: #7c0811; opacity: 0.72; }
        }
        .hmc-placed-pulse {
            animation: hmcRedPulse 2.2s ease-in-out infinite;
        }
    </style>
</head>
<body style="margin:0;padding:0;background-color:#070707;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#070707;padding:24px 12px;">
        <tr><td align="center">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#111111;border:1px solid #242424;border-left:5px solid #cc0e1d;border-radius:8px;overflow:hidden;">
                <!-- Editorial Masthead -->
                <tr>
                    <td style="padding:32px 34px 24px;border-bottom:1px solid #222222;background-color:#111111;">
                        <div style="font-size:11px;font-weight:800;letter-spacing:0.22em;text-transform:uppercase;color:#c9a96e;">
                            ${eyebrow}
                        </div>
                        <h1 style="margin:12px 0 12px;font-size:32px;line-height:1.05;font-weight:900;text-transform:uppercase;letter-spacing:-0.01em;color:#ffffff;">
                            ${params.headlineWhite}<br /><span style="color:#cc0e1d;">${params.headlineRed}</span>
                        </h1>
                        <p style="margin:0;font-size:15px;line-height:1.6;color:#b8b2a8;">
                            ${params.leadHtml}
                        </p>
                    </td>
                </tr>

                <!-- Dynamic Body -->
                ${params.bodyRowsHtml}

                <!-- Full-Width Crimson CTA -->
                <tr>
                    <td style="padding:6px 34px 28px;background-color:#111111;">
                        <a href="${params.ctaUrl}" style="display:block;text-align:center;background-color:#cc0e1d;color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;letter-spacing:0.08em;text-transform:uppercase;padding:15px 24px;border-radius:6px;">
                            ${params.ctaLabel}
                        </a>
                        ${params.secondaryNoteHtml ? `<div style="margin-top:14px;text-align:center;font-size:12px;line-height:1.5;color:#888178;">${params.secondaryNoteHtml}</div>` : ''}
                    </td>
                </tr>

                <!-- Footer -->
                <tr>
                    <td style="padding:18px 34px;background-color:#0c0c0c;border-top:1px solid #222222;text-align:center;">
                        <div style="font-size:11px;font-weight:700;color:#8e877e;">
                            Hofherr Meat Co. · 300 Happ Road, Northfield, IL 60093 · 754 Elm St, Winnetka, IL 60093
                        </div>
                        <div style="font-size:11px;color:#666058;margin-top:4px;">
                            (847) 441-MEAT · <a href="https://hofherrmeatco.com" style="color:#c9a96e;text-decoration:none;font-weight:700;">hofherrmeatco.com</a>
                        </div>
                    </td>
                </tr>
            </table>
        </td></tr>
    </table>
</body>
</html>`;
}

function buildNumberedStepsHtml(steps: { num: string; title: string; desc: string }[]): string {
    const rows = steps
        .map((step, idx) => {
            const isLast = idx === steps.length - 1;
            const borderCss = isLast ? '' : 'border-bottom:1px solid #222222;';
            return `
                <tr>
                    <td width="44" valign="top" style="padding:12px 0;font-size:18px;font-weight:900;color:#c9a96e;">${step.num}</td>
                    <td style="padding:12px 0;${borderCss}">
                        <div style="font-size:15px;font-weight:800;color:#ffffff;">${step.title}</div>
                        <div style="font-size:13px;color:#999289;margin-top:3px;line-height:1.5;">${step.desc}</div>
                    </td>
                </tr>`;
        })
        .join('');

    return `
                <tr>
                    <td style="padding:20px 34px 22px;background-color:#111111;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                            ${rows}
                        </table>
                    </td>
                </tr>`;
}

/* ═══════════════════════════════════════════════════════════════════════
   1. WELCOME EMAIL — sent after account registration
   ═══════════════════════════════════════════════════════════════════════ */

export function buildWelcomeEmail(name: string, email: string, unsubscribeUrl?: string) {
    const firstName = safeEsc(name.split(' ')[0] || 'Neighbor');
    const safeEmail = safeEsc(email);
    const optOutUrl = unsubscribeUrl || UNSUBSCRIBE_FALLBACK;
    const subject = `Quality Meats. No Compromise. Welcome, ${name.split(' ')[0] || 'Neighbor'}.`;

    const bodyRowsHtml = buildNumberedStepsHtml([
        {
            num: '01',
            title: 'Reserve Before Friday Rush',
            desc: 'Lock in a 15-minute pickup slot or Curbside Trunk Drop-Off at Northfield or Winnetka.',
        },
        {
            num: '02',
            title: 'Unlock Your 7-Animal Cut Collector',
            desc: 'Every order logs your cuts automatically on your personal Butcher Chart.',
        },
        {
            num: '03',
            title: 'Free Hand-Trimming to Spec',
            desc: 'Add inch thickness or French-trim notes to any cut — never an upcharge.',
        },
    ]);

    const html = wrapEditorial({
        title: subject,
        headlineWhite: 'QUALITY MEATS.',
        headlineRed: 'NO COMPROMISE.',
        leadHtml: `Welcome, ${firstName}. Your member profile (<strong style="color:#ffffff;">${safeEmail}</strong>) is ready for custom butcher orders and 1-tap reorders.`,
        bodyRowsHtml,
        ctaLabel: 'SHOP THE BUTCHER CASE →',
        ctaUrl: 'https://hofherrmeatco.com/online-orders',
        secondaryNoteHtml: `or <a href="https://hofherrmeatco.com/dashboard" style="color:#c9a96e;text-decoration:underline;">visit your member dashboard</a> · <a href="${optOutUrl}" style="color:#c9a96e;text-decoration:underline;">Unsubscribe from marketing emails</a>`,
    });

    const text = [
        `HOFHERR MEAT CO. — QUALITY MEATS. NO COMPROMISE.`,
        ``,
        `Welcome, ${name.split(' ')[0] || 'Neighbor'}. Your member profile (${email}) is ready.`,
        ``,
        `01 · Reserve Before Friday Rush — Lock in a 15-minute pickup slot or Curbside Trunk Drop-Off.`,
        `02 · Unlock Your 7-Animal Cut Collector — Every order logs your cuts automatically.`,
        `03 · Free Hand-Trimming to Spec — Add thickness or trim notes with zero upcharge.`,
        ``,
        `Shop the Butcher Case: https://hofherrmeatco.com/online-orders`,
        `Member Dashboard: https://hofherrmeatco.com/dashboard`,
        `Unsubscribe from marketing emails: ${optOutUrl}`,
        ``,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}

/* ═══════════════════════════════════════════════════════════════════════
   2. EMAIL VERIFICATION — sent on registration to confirm the email
   ═══════════════════════════════════════════════════════════════════════ */

export function buildVerifyEmail(name: string, email: string, verifyUrl: string) {
    const firstName = safeEsc(name.split(' ')[0] || 'Neighbor');
    const safeEmail = safeEsc(email);
    const subject = `Confirm your email — Hofherr Meat Co.`;

    const bodyRowsHtml = buildNumberedStepsHtml([
        {
            num: '01',
            title: 'Verify Your Email Address',
            desc: `Click the crimson button below to activate <strong style="color:#ffffff;">${safeEmail}</strong>.`,
        },
        {
            num: '02',
            title: 'Start Custom Butcher Ordering',
            desc: 'Reserve dry-aged steaks, Winnetka Depot hot lunches, and holiday roasts with 15-min pickup windows.',
        },
    ]);

    const html = wrapEditorial({
        title: subject,
        eyebrow: 'HOFHERR MEAT CO. · ACCOUNT VERIFICATION',
        headlineWhite: 'CONFIRM YOUR',
        headlineRed: 'ACCOUNT.',
        leadHtml: `Hi ${firstName}, one quick click and you&apos;re all set at the counter. This verification link stays active for <strong style="color:#ffffff;">24 hours</strong>.`,
        bodyRowsHtml,
        ctaLabel: 'VERIFY MY EMAIL →',
        ctaUrl: verifyUrl,
        secondaryNoteHtml: `Didn&apos;t create an account? You can safely ignore this email.`,
    });

    const text = [
        `CONFIRM YOUR ACCOUNT — HOFHERR MEAT CO.`,
        ``,
        `Hi ${name.split(' ')[0] || 'Neighbor'},`,
        `Click the link below to verify ${email} and activate your account (valid for 24 hours):`,
        ``,
        verifyUrl,
        ``,
        `Didn't create an account? You can safely ignore this email.`,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}

/* ═══════════════════════════════════════════════════════════════════════
   3. PASSWORD RESET EMAIL — sent from /api/auth/forgot-password
   ═══════════════════════════════════════════════════════════════════════ */

export function buildPasswordResetEmail(email: string, resetUrl: string) {
    const safeEmail = safeEsc(email);
    const subject = `Reset Your Password — Hofherr Meat Co.`;

    const bodyRowsHtml = buildNumberedStepsHtml([
        {
            num: '01',
            title: 'Link Expires in 1 Hour',
            desc: `We received a password reset request for <strong style="color:#ffffff;">${safeEmail}</strong>. Set your new password using the button below.`,
        },
        {
            num: '02',
            title: 'Didn’t Request This?',
            desc: 'Your current password remains unchanged — simply ignore this email or reply if you need help.',
        },
    ]);

    const html = wrapEditorial({
        title: subject,
        eyebrow: 'HOFHERR MEAT CO. · ACCOUNT RECOVERY',
        headlineWhite: 'RESET YOUR',
        headlineRed: 'PASSWORD.',
        leadHtml: `Use the secure button below to choose a new password for your Hofherr Meat Co. member account.`,
        bodyRowsHtml,
        ctaLabel: 'SET NEW PASSWORD →',
        ctaUrl: resetUrl,
        secondaryNoteHtml: `Need help? Reply to this email or call <strong style="color:#c9a96e;">(847) 441-MEAT</strong>.`,
    });

    const text = [
        `RESET YOUR PASSWORD — HOFHERR MEAT CO.`,
        ``,
        `We received a password reset request for ${email}.`,
        `Set your new password (link expires in 1 hour):`,
        ``,
        resetUrl,
        ``,
        `If you didn't request this, you can safely ignore this email.`,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}

/* ═══════════════════════════════════════════════════════════════════════
   4. NEWSLETTER WELCOME EMAIL — sent after newsletter signup
   ═══════════════════════════════════════════════════════════════════════ */

export function buildNewsletterWelcomeEmail(email: string, name?: string, unsubscribeUrl?: string) {
    const firstName = name ? safeEsc(name.split(' ')[0]) : 'Neighbor';
    const safeEmail = safeEsc(email);
    const optOutUrl = unsubscribeUrl || UNSUBSCRIBE_FALLBACK;
    const subject = `You're on the List — Hofherr Meat Co. Butcher Dispatch`;

    const bodyRowsHtml = buildNumberedStepsHtml([
        {
            num: '01',
            title: 'Weekly Butcher Block Drops',
            desc: 'First look at dry-aged USDA Prime cuts, house-made sausages, and counter specials before Friday rush.',
        },
        {
            num: '02',
            title: 'Winnetka Depot Hot Case',
            desc: 'Daily Italian Beef, herb-roasted rotisserie chickens, kettle soups, and seasonal pop-ups at 754 Elm St.',
        },
        {
            num: '03',
            title: 'Holiday Roast Reservations',
            desc: 'Priority booking for Thanksgiving heritage turkeys, Christmas Prime Rib, and Easter rack of lamb.',
        },
    ]);

    const html = wrapEditorial({
        title: subject,
        eyebrow: 'HOFHERR MEAT CO. · BUTCHER DISPATCH',
        headlineWhite: 'YOU&apos;RE ON',
        headlineRed: 'THE LIST.',
        leadHtml: `Welcome, ${firstName}. <strong style="color:#ffffff;">${safeEmail}</strong> is now subscribed to our weekly Northfield &amp; Winnetka counter dispatch.`,
        bodyRowsHtml,
        ctaLabel: 'SEE THIS WEEK&apos;S SPECIALS →',
        ctaUrl: 'https://hofherrmeatco.com/specials',
        // CAN-SPAM: always a clickable opt-out. Real sends pass a signed one-click link; the mailto is
        // only a safety net so this email can never go out without a working way to unsubscribe.
        secondaryNoteHtml: `Zero spam, just great meat. <a href="${optOutUrl}" style="color:#c9a96e;text-decoration:underline;font-weight:700;">Unsubscribe</a> anytime.`,
    });

    const text = [
        `YOU'RE ON THE LIST — HOFHERR MEAT CO.`,
        ``,
        `Welcome, ${name ? name.split(' ')[0] : 'Neighbor'}! ${email} is subscribed to the weekly Butcher Dispatch.`,
        ``,
        `01 · Weekly Butcher Block Drops`,
        `02 · Winnetka Depot Hot Case`,
        `03 · Priority Holiday Roast Reservations`,
        ``,
        `See this week's specials: https://hofherrmeatco.com/specials`,
        `Unsubscribe anytime: ${optOutUrl}`,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}

/* ═══════════════════════════════════════════════════════════════════════
   5. ORDER CONFIRMATION EMAIL — includes Butcher's Guide to Cuts pieces
   ═══════════════════════════════════════════════════════════════════════ */

export interface OrderConfirmationItemInput {
    name: string;
    price: string;
    qty: number;
    note?: string;
    taxCategory?: 'grocery' | 'general';
    estLb?: number;
}

export interface OrderConfirmationEmailPayload {
    orderNumber?: string;
    items: OrderConfirmationItemInput[];
    contact: { name: string; email: string; phone: string; pickup: string };
    orderNote?: string;
    storeId: string;
    tipAmount?: number;
    /** Explicit upfront deposit actually charged (0 for pre-auth holds or pay-at-store). */
    depositAmount?: number;
    baseUrl?: string;
}

function buildOrderProgressTrackerHtml(activeStep: 1 | 2 | 3): string {
    const steps: { num: number; code: string; label: string; sub: string }[] = [
        { num: 1, code: '01', label: 'PLACED', sub: activeStep === 1 ? 'Ticket Confirmed' : 'Ticket Verified' },
        {
            num: 2,
            code: '02',
            label: activeStep === 1 ? 'PREPARING' : 'READY',
            sub: activeStep === 1 ? '&nbsp;' : activeStep === 2 ? 'Waiting at Counter' : 'Weighed & Wrapped',
        },
        { num: 3, code: '03', label: 'PICKED UP', sub: activeStep === 3 ? 'Complete' : 'Pending' },
    ];

    const cells = steps
        .map((step, idx) => {
            const isDone = step.num < activeStep || (activeStep === 1 && step.num === 1);
            const isNext = activeStep === 1 && step.num === 2;
            const isActive = step.num === activeStep;
            const shouldPulse = step.num === activeStep;
            const bg = isActive || isDone ? '#cc0e1d' : '#181818';
            const border = isActive || isDone ? '#cc0e1d' : isNext ? '#c9a96e' : '#2a2a2a';
            const titleColor = isActive || isDone ? '#ffffff' : isNext ? '#c9a96e' : '#777068';
            const subColor = isActive || isDone ? '#ffd7da' : '#5c5650';
            const statusMark = isDone ? '✓ ' : isActive ? '● ' : '';
            const padLeft = idx === 0 ? '0' : '4px';
            const padRight = idx === steps.length - 1 ? '0' : '4px';
            const pulseClass = shouldPulse ? ' class="hmc-placed-pulse"' : '';
            return `
                                <td width="33.33%" valign="top" style="padding-left:${padLeft};padding-right:${padRight};">
                                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"${pulseClass} style="background-color:${bg};border:1px solid ${border};border-radius:6px;">
                                        <tr>
                                            <td style="padding:10px 10px 9px;">
                                                <div style="font-size:10px;font-weight:900;letter-spacing:0.12em;text-transform:uppercase;color:${titleColor};white-space:nowrap;">
                                                    ${statusMark}${step.code} · ${step.label}
                                                </div>
                                                <div style="font-size:11px;color:${subColor};margin-top:3px;line-height:1.25;">
                                                    ${step.sub}
                                                </div>
                                            </td>
                                        </tr>
                                    </table>
                                </td>`;
        })
        .join('');

    return `
                <!-- 3-Step Order Progress Tracker -->
                <tr>
                    <td style="padding:20px 34px 0;background-color:#111111;">
                        <div style="font-size:10px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase;color:#c9a96e;margin-bottom:8px;">
                            ORDER PROGRESS · STEP ${activeStep} OF 3
                        </div>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                            <tr>${cells}
                            </tr>
                        </table>
                    </td>
                </tr>`;
}

export function buildOrderConfirmationEmail(payload: OrderConfirmationEmailPayload): {
    subject: string;
    html: string;
    text: string;
    cutPieces: OrderCutPiece[];
} {
    const { items, contact, orderNote, storeId, tipAmount } = payload;
    const baseUrl = payload.baseUrl !== undefined ? payload.baseUrl : '';
    const storeLoc = STORE_LOCATIONS[storeId === 'depot' ? 'depot' : 'butcher'];
    const storeName = storeLoc.name;
    const storeAddr = storeLoc.address;
    const orderNum =
        payload.orderNumber ||
        Math.floor(0x10000000 + Math.random() * 0xEFFFFFFF)
            .toString(16)
            .toUpperCase();

    const lineMeta = items.map((i) => {
        const unit = parsePriceValue(i.price);
        const weighted = isWeightedPrice(i.price);
        const stdLb =
            weighted && typeof i.estLb === 'number' && i.estLb > 0
                ? i.estLb
                : weighted
                  ? estimateStandardLb(i.name)
                  : 0;
        const orderedLb = weighted ? round2(i.qty * stdLb) : 0;
        const maxLb = weighted ? round2(orderedLb * (1 + WEIGHT_TOLERANCE)) : 0;
        const lineTotal = weighted ? round2(orderedLb * unit) : round2(unit * i.qty);
        const maxLineTotal = weighted ? round2(orderedLb * (1 + WEIGHT_TOLERANCE) * unit) : lineTotal;
        return { item: i, weighted, orderedLb, maxLb, lineTotal, maxLineTotal };
    });

    const subtotal = round2(lineMeta.reduce((s, m) => s + m.lineTotal, 0));
    const rawMaxSubtotal = round2(lineMeta.reduce((s, m) => s + m.maxLineTotal, 0));
    const hasWeightedItems = lineMeta.some((m) => m.weighted);
    // Per-item, per-location Illinois sales tax (estimate; final tax is calculated on the weighed total).
    const taxBreakdown = computeOrderTax(
        lineMeta.map((m) => ({
            name: m.item.name,
            amount: m.lineTotal,
            taxCategory: m.item.taxCategory,
        })),
        storeId
    );
    const tax = taxBreakdown.tax;
    const taxRowsHtml =
        taxBreakdown.buckets.length > 0
            ? taxBreakdown.buckets
                  .map(
                      (b) => `<tr>
                                <td style="padding:4px 0;font-size:13px;color:#999289;">Estimated ${b.label}</td>
                                <td style="padding:4px 0;font-size:13px;color:#ffffff;text-align:right;">$${b.tax.toFixed(2)}</td>
                            </tr>`
                  )
                  .join('')
            : '';
    const taxRowsText = taxBreakdown.buckets.map((b) => `Estimated ${b.label}: $${b.tax.toFixed(2)}`);
    const tip = round2(tipAmount || 0);
    const total = round2(subtotal + tax + tip);
    const maxSubtotalCapped = capOrderMaxTotal(subtotal, rawMaxSubtotal);
    const maxTotalCapped = round2(
        maxSubtotalCapped +
            computeMaxTax(
                taxBreakdown,
                subtotal,
                maxSubtotalCapped,
                lineMeta.filter((m) => m.weighted).map((m) => m.item)
            ) +
            tip
    );
    const tierDepositInfo = getDepositSummary(subtotal);
    const depositInfo =
        typeof payload.depositAmount === 'number'
            ? {
                  ...tierDepositInfo,
                  deposit: round2(Math.max(0, payload.depositAmount)),
                  hasDeposit: payload.depositAmount > 0,
                  rule:
                      payload.depositAmount > 0
                          ? tierDepositInfo.rule
                          : 'Card hold / pay at pickup · $0.00 charged today',
              }
            : tierDepositInfo;
    const estBalanceWithTax = round2(Math.max(0, total - depositInfo.deposit));

    const cutPieces = resolveOrderCutPieces(items);

    const itemRows = lineMeta
        .map(({ item: i, weighted, orderedLb, maxLb, lineTotal }) => {
            const weightMeta = weighted
                ? `about ${formatPounds(orderedLb)} · up to ${formatPounds(maxLb)}`
                : 'fixed price';
            return `
        <tr>
            <td style="padding:10px 0;border-bottom:1px solid #222222;color:#ffffff;font-size:14px;font-weight:700;">
                ${safeEsc(i.name)}
                <br/><span style="font-size:11px;color:#888178;font-weight:400;">${safeEsc(weightMeta)}</span>
                ${i.note ? `<br/><span style="font-size:11px;color:#c9a96e;font-weight:400;font-style:italic;">Note: ${safeEsc(i.note)}</span>` : ''}
            </td>
            <td style="padding:10px 0;border-bottom:1px solid #222222;color:#999289;font-size:13px;text-align:center;">×${i.qty}</td>
            <td style="padding:10px 0;border-bottom:1px solid #222222;color:#b8b2a8;font-size:13px;text-align:right;">${safeEsc(i.price)}</td>
            <td style="padding:10px 0;border-bottom:1px solid #222222;color:#c9a96e;font-size:14px;text-align:right;font-weight:800;">$${lineTotal.toFixed(2)}</td>
        </tr>`;
        })
        .join('');

    const butcherGuideRows =
        cutPieces.length > 0
            ? `
                <tr>
                    <td style="padding:0 34px 22px;background-color:#111111;">
                        <div style="background-color:#171311;border:1px solid #33251d;border-left:3px solid #c9a96e;border-radius:6px;padding:16px 18px;">
                            <div style="font-size:10px;font-weight:800;color:#c9a96e;letter-spacing:0.16em;text-transform:uppercase;">CUT COLLECTOR UNLOCKED (${cutPieces.length})</div>
                            <div style="font-size:15px;font-weight:800;color:#ffffff;margin-top:4px;">Primal Cuts Logged on Your Butcher Chart</div>
                            ${cutPieces
                                .map((piece) => {
                                    const matchedNames = piece.matchedItems
                                        .map((m) => `${safeEsc(m.orderedName)} ×${m.qty}`)
                                        .join(', ');
                                    return `
                                    <div style="margin-top:10px;padding-top:10px;border-top:1px solid #2a211b;font-size:13px;color:#d6cec4;">
                                        <strong style="color:#c9a96e;">${safeEsc(piece.animalName)} · ${safeEsc(piece.cutName)}</strong>
                                        <span style="color:#888178;"> — ${matchedNames}</span>
                                    </div>`;
                                })
                                .join('')}
                        </div>
                    </td>
                </tr>`
            : '';

    const subject = `Order Confirmed — ${storeName} #${orderNum}`;

    const bodyRowsHtml = `${buildOrderProgressTrackerHtml(1)}
                <!-- Pickup & Order Number Strip -->
                <tr>
                    <td style="padding:20px 34px 0;background-color:#111111;">
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#181818;border:1px solid #262626;border-radius:6px;">
                            <tr>
                                <td width="50%" valign="top" style="padding:14px 16px;border-right:1px solid #262626;">
                                    <div style="font-size:10px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#c9a96e;">PICKUP LOCATION</div>
                                    <div style="font-size:14px;font-weight:800;color:#ffffff;margin-top:4px;">${safeEsc(storeName)}</div>
                                    <div style="font-size:12px;color:#999289;margin-top:2px;">${safeEsc(storeAddr)}</div>
                                </td>
                                <td width="50%" valign="top" style="padding:14px 16px;">
                                    <div style="font-size:10px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#c9a96e;">SCHEDULED PICKUP</div>
                                    <div style="font-size:15px;font-weight:800;color:#ffffff;margin-top:4px;">${safeEsc(contact.pickup)}</div>
                                    <div style="font-size:12px;color:#999289;margin-top:2px;">Order #${safeEsc(orderNum)}</div>
                                </td>
                            </tr>
                            <tr>
                                <td colspan="2" style="padding:12px 16px;border-top:1px solid #262626;">
                                    <div style="font-size:10px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#c9a96e;">PICKUP INSTRUCTIONS &amp; HOURS</div>
                                    <div style="font-size:12px;color:#d6d0c7;line-height:1.5;margin-top:4px;">${safeEsc(storeLoc.pickupInstructions)}</div>
                                    <div style="font-size:11px;color:#999289;margin-top:4px;">Hours: ${safeEsc(storeLoc.hoursSummary)}</div>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>

                <!-- Itemized Order Table -->
                <tr>
                    <td style="padding:22px 34px 18px;background-color:#111111;">
                        <div style="font-size:10px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase;color:#c9a96e;margin-bottom:10px;">YOUR CUT TICKET</div>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                            <tr>
                                <th style="text-align:left;font-size:10px;color:#777068;text-transform:uppercase;letter-spacing:0.08em;padding-bottom:8px;border-bottom:1px solid #242424;">Item</th>
                                <th style="text-align:center;font-size:10px;color:#777068;text-transform:uppercase;letter-spacing:0.08em;padding-bottom:8px;border-bottom:1px solid #242424;">Qty</th>
                                <th style="text-align:right;font-size:10px;color:#777068;text-transform:uppercase;letter-spacing:0.08em;padding-bottom:8px;border-bottom:1px solid #242424;">Price</th>
                                <th style="text-align:right;font-size:10px;color:#777068;text-transform:uppercase;letter-spacing:0.08em;padding-bottom:8px;border-bottom:1px solid #242424;">Est.</th>
                            </tr>
                            ${itemRows}
                        </table>

                        ${orderNote ? `<div style="margin-top:12px;padding:10px 12px;background-color:#181818;border-radius:6px;font-size:12px;color:#b8b2a8;"><strong style="color:#c9a96e;">Order Note:</strong> ${safeEsc(orderNote)}</div>` : ''}

                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;">
                            <tr>
                                <td style="padding:4px 0;font-size:13px;color:#999289;">Estimated Subtotal</td>
                                <td style="padding:4px 0;font-size:13px;color:#ffffff;text-align:right;">$${subtotal.toFixed(2)}</td>
                            </tr>
                            ${taxRowsHtml}
                            ${tip > 0 ? `<tr><td style="padding:4px 0;font-size:13px;color:#999289;">Butcher Team Tip</td><td style="padding:4px 0;font-size:13px;color:#c9a96e;text-align:right;">$${tip.toFixed(2)}</td></tr>` : ''}
                            <tr>
                                <td style="padding:12px 0 4px;font-size:16px;font-weight:900;color:#ffffff;border-top:1px solid #242424;">Estimated Total</td>
                                <td style="padding:12px 0 4px;font-size:20px;font-weight:900;color:#ffffff;text-align:right;border-top:1px solid #242424;">$${total.toFixed(2)}</td>
                            </tr>
                            ${hasWeightedItems ? `
                            <tr>
                                <td style="padding:2px 0 0;font-size:12px;color:#999289;">Most you could pay (+5% weight cap, max +$15)</td>
                                <td style="padding:2px 0 0;font-size:12px;font-weight:700;color:#c9a96e;text-align:right;">$${maxTotalCapped.toFixed(2)}</td>
                            </tr>` : ''}
                        </table>

                        <!-- Deposit & Pay-the-Scale-Later Breakdown -->
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background-color:#1c1113;border:1px solid #4a1c22;border-radius:6px;">
                            <tr>
                                <td style="padding:14px 16px;">
                                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                                        <tr>
                                            <td style="font-size:13px;font-weight:800;color:#ffffff;">
                                                ${depositInfo.hasDeposit ? 'Order Deposit Applied' : 'Temporary Hold / Pay at Pickup'}
                                                <div style="font-size:11px;font-weight:400;color:#b8b2a8;margin-top:2px;">${safeEsc(depositInfo.rule)}</div>
                                            </td>
                                            <td style="font-size:18px;font-weight:900;color:#cc0e1d;text-align:right;white-space:nowrap;">$${depositInfo.deposit.toFixed(2)}</td>
                                        </tr>
                                        <tr>
                                            <td style="padding-top:10px;border-top:1px solid #35191d;font-size:12px;color:#b8b2a8;">${depositInfo.hasDeposit ? 'Est. balance after credit &amp; weighing' : 'Est. balance after we weigh your cuts'}</td>
                                            <td style="padding-top:10px;border-top:1px solid #35191d;font-size:13px;font-weight:800;color:#c9a96e;text-align:right;white-space:nowrap;">$${estBalanceWithTax.toFixed(2)}</td>
                                        </tr>
                                    </table>
                                    <div style="margin-top:10px;font-size:11px;color:#999289;line-height:1.5;">
                                        ${depositInfo.hasDeposit
                                            ? `Your $${depositInfo.deposit.toFixed(2)} Order Deposit is 100% applied to your pickup ticket (refundable until 48 hours before pickup or before cutting begins). Feel free to grab extra rubs, sausages, or sides from the case at pickup — we&rsquo;ll add them right to your tab.`
                                            : 'Nothing is charged today. Your card is saved on file and charged the exact scale weight once your order is cut and weighed.'}
                                    </div>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>
                ${butcherGuideRows}`;

    const html = wrapEditorial({
        title: subject,
        eyebrow: `HOFHERR MEAT CO. · TICKET #${safeEsc(orderNum)}`,
        headlineWhite: 'ORDER CONFIRMED.',
        headlineRed: 'IN THE QUEUE.',
        leadHtml: `Thank you, <strong style="color:#ffffff;">${safeEsc(contact.name)}</strong>. Sean Hofherr and his butchers have your ticket and will hand-cut and wrap your order fresh in kraft paper for pickup.`,
        bodyRowsHtml,
        ctaLabel: 'VIEW ORDER & TRACK PICKUP →',
        ctaUrl: `${baseUrl || 'https://hofherrmeatco.com'}/dashboard`,
        secondaryNoteHtml: `${depositInfo.hasDeposit ? 'Your Order Deposit is 100% applied to your ticket and refundable until 48 hours before pickup or before cutting begins. ' : ''}Final balance is based on exact scale weight${hasWeightedItems ? ` (capped at $${maxTotalCapped.toFixed(2)} max)` : ''}. Review our <a href="${baseUrl || 'https://hofherrmeatco.com'}/card-on-file-policy" style="color:#c9a96e;text-decoration:underline;">Card-on-File &amp; Weight-Adjustment Policy</a>. Need Curbside Trunk Drop-Off? Call (847) 441-MEAT when you pull up.`,
    });

    const text = [
        `ORDER CONFIRMED — ${storeName} #${orderNum}`,
        ``,
        `Hi ${contact.name},`,
        `Sean Hofherr and his butchers have your ticket and are preparing your order for pickup.`,
        ``,
        ...lineMeta.map(
            ({ item: i, weighted, orderedLb, maxLb }) =>
                `• ${i.name} ×${i.qty} — ${i.price} (${weighted ? `about ${formatPounds(orderedLb)}, up to ${formatPounds(maxLb)}` : 'fixed price'})${i.note ? ` [Note: ${i.note}]` : ''}`
        ),
        ``,
        `Estimated Subtotal: $${subtotal.toFixed(2)}`,
        ...taxRowsText,
        ...(tip > 0 ? [`Tip: $${tip.toFixed(2)}`] : []),
        `Estimated Total: $${total.toFixed(2)}`,
        ...(hasWeightedItems ? [`Most you could pay: $${maxTotalCapped.toFixed(2)}`] : []),
        ``,
        `${depositInfo.hasDeposit ? 'Order Deposit (Applied to Your Order)' : 'Temporary Hold / Pay at Pickup'}: $${depositInfo.deposit.toFixed(2)} (${depositInfo.rule})`,
        `${depositInfo.hasDeposit ? 'Est. Balance After Deposit & Weighing' : 'Est. Balance After Weighing'}: $${estBalanceWithTax.toFixed(2)}`,
        depositInfo.hasDeposit
            ? `Your $${depositInfo.deposit.toFixed(2)} Order Deposit is 100% applied to your ticket (refundable until 48 hours before pickup or before cutting begins).`
            : `Only the exact scale-weighed total is charged at pickup.`,
        ``,
        `Pickup: ${storeName} (${storeAddr}) · ${contact.pickup}`,
        `Card-on-File & Weight-Adjustment Policy: ${baseUrl || 'https://hofherrmeatco.com'}/card-on-file-policy`,
        ``,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text, cutPieces };
}

/* ═══════════════════════════════════════════════════════════════════════
   6. RESTOCK FILLED EMAIL — sent when a requested cut is back in stock
   ═══════════════════════════════════════════════════════════════════════ */

export function buildRestockFilledEmail(params: {
    customerName: string;
    item: string;
    qty: number;
    store: string;
    baseUrl?: string;
    unsubscribeUrl?: string;
}) {
    const firstName = safeEsc((params.customerName || '').trim().split(' ')[0] || 'Neighbor');
    const storeName = params.store === 'depot' ? 'The Depot (Winnetka)' : 'The Butcher Shop (Northfield)';
    const storeAddr =
        params.store === 'depot'
            ? '754 Elm St, Winnetka, IL 60093'
            : '300 Happ Rd, Northfield, IL 60093';
    const orderUrl = `${params.baseUrl || 'https://hofherrmeatco.com'}/online-orders`;
    const optOutUrl = params.unsubscribeUrl || UNSUBSCRIBE_FALLBACK;

    const subject = `Back in Stock: ${params.item} is Ready at Hofherr Meat Co.`;

    const bodyRowsHtml = buildNumberedStepsHtml([
        {
            num: '01',
            title: `${params.qty}× ${safeEsc(params.item)}`,
            desc: `Freshly cut and restocked at <strong style="color:#ffffff;">${safeEsc(storeName)}</strong> (${safeEsc(storeAddr)}).`,
        },
        {
            num: '02',
            title: '1-Click Add From Your Profile',
            desc: 'We also posted this alert on your Butcher Guild Dashboard so you can reserve it before today’s batch sells out.',
        },
    ]);

    const html = wrapEditorial({
        title: subject,
        eyebrow: 'HOFHERR MEAT CO. · RESTOCK ALERT',
        headlineWhite: 'BACK ON',
        headlineRed: 'THE BLOCK.',
        leadHtml: `Good news, ${firstName} — your requested cut <strong style="color:#ffffff;">${safeEsc(params.item)}</strong> is back in the case and ready to order.`,
        bodyRowsHtml,
        ctaLabel: `ORDER ${safeEsc(params.item).toUpperCase()} NOW →`,
        ctaUrl: orderUrl,
        secondaryNoteHtml: `You received this because you requested a restock alert for this cut. <a href="${optOutUrl}" style="color:#c9a96e;text-decoration:underline;">Unsubscribe from marketing emails</a>.`,
    });

    const text = [
        `BACK ON THE BLOCK — HOFHERR MEAT CO.`,
        ``,
        `Good news, ${params.customerName || 'Neighbor'}!`,
        `Your requested cut is back in stock:`,
        `• ${params.qty}× ${params.item}`,
        `• Location: ${storeName} (${storeAddr})`,
        ``,
        `Order online now: ${orderUrl}`,
        `Unsubscribe from marketing emails: ${optOutUrl}`,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}

/* ── 6. Order Ready for Pickup Email ──────────────────────────────────── */
export function buildOrderReadyEmail(params: {
    customerName?: string;
    orderNumber?: string;
    storeId?: string;
    isPaid?: boolean;
    depositAmount?: number;
    finalTotal?: number;
    items?: { name: string; qty: number; price?: string }[];
    baseUrl?: string;
}): { subject: string; html: string; text: string } {
    const firstName = safeEsc((params.customerName || 'Neighbor').trim().split(/\s+/)[0]);
    const isDepot = params.storeId === 'depot';
    const readyLoc = STORE_LOCATIONS[isDepot ? 'depot' : 'butcher'];
    const storeName = readyLoc.name;
    const storeAddr = readyLoc.address;
    const orderTag = params.orderNumber ? ` #${params.orderNumber}` : '';
    const baseUrl = (params.baseUrl || getBaseUrl()).replace(/\/$/, '');
    const dashboardUrl = `${baseUrl}/dashboard`;

    const inferredSubtotal =
        params.items && params.items.length > 0
            ? round2(
                  params.items.reduce((s, i) => {
                      const unit = parsePriceValue(i.price);
                      if (!unit) return s;
                      const lb = isWeightedPrice(i.price || '') ? estimateStandardLb(i.name) : 1;
                      return s + unit * lb * i.qty;
                  }, 0)
              )
            : 0;
    const depositPaid =
        typeof params.depositAmount === 'number'
            ? round2(params.depositAmount)
            : inferredSubtotal > 0
              ? getDepositSummary(inferredSubtotal).deposit
              : 0;

    const subject = `Your Hofherr Order${orderTag} is Weighed & Ready for Pickup!`;

    const itemSummary =
        params.items && params.items.length > 0
            ? params.items.map((i) => `${i.qty}× ${safeEsc(i.name)}`).join(' · ')
            : 'Your custom butcher order';

    const finalTotalStr =
        typeof params.finalTotal === 'number' && params.finalTotal > 0
            ? `$${params.finalTotal.toFixed(2)}`
            : null;
    const balanceDueStr =
        typeof params.finalTotal === 'number' && params.finalTotal > 0
            ? `$${Math.max(0, round2(params.finalTotal - depositPaid)).toFixed(2)}`
            : null;

    const paymentTitle = params.isPaid
        ? finalTotalStr
            ? `Weighed & Ready · Final Total ${finalTotalStr}`
            : 'Weighed, Charged & Ready to Grab'
        : depositPaid > 0
          ? finalTotalStr
              ? `Weighed & Ready · Final ${finalTotalStr} (${balanceDueStr} Balance)`
              : `Weighed & Ready · $${depositPaid.toFixed(2)} Counter Credit Applied`
          : finalTotalStr
            ? `Weighed & Ready · Final Total ${finalTotalStr}`
            : 'Weighed & Ready · Settle at Pickup';

    const paymentDesc = params.isPaid
        ? depositPaid > 0
            ? `${finalTotalStr ? `Your final weighed total is <strong style="color:#ffffff;">${finalTotalStr}</strong> (with your <strong style="color:#ffffff;">$${depositPaid.toFixed(2)}</strong> Butcher Counter Credit applied; remaining balance <strong style="color:#c9a96e;">${balanceDueStr}</strong>). ` : `Your final scale-weighted balance has been settled (with your <strong style="color:#ffffff;">$${depositPaid.toFixed(2)}</strong> Butcher Counter Credit applied). `}Head straight to the pickup counter.`
            : `${finalTotalStr ? `Your final weighed total is <strong style="color:#ffffff;">${finalTotalStr}</strong>. ` : ''}Skip the register line and pick it up right at the counter.`
        : depositPaid > 0
          ? `Your cuts are weighed and wrapped${finalTotalStr ? ` — final total <strong style="color:#ffffff;">${finalTotalStr}</strong>` : ''}. Your <strong style="color:#ffffff;">$${depositPaid.toFixed(2)}</strong> Butcher Counter Credit is already waiting on your ticket${balanceDueStr ? ` (remaining balance <strong style="color:#c9a96e;">${balanceDueStr}</strong>)` : ''} — grab any extra rubs, sausages, tallow, or steaks from the case and we&rsquo;ll put it right on your tab.`
          : `Your cuts are weighed and wrapped${finalTotalStr ? ` — final total <strong style="color:#ffffff;">${finalTotalStr}</strong>` : ''}. No upfront charge was taken — settle the exact scale-weighted total when you pick up.`;

    const paymentText = params.isPaid
        ? depositPaid > 0
            ? `Payment: ${finalTotalStr ? `Final weighed total ${finalTotalStr} ($${depositPaid.toFixed(2)} Butcher Counter Credit applied, balance ${balanceDueStr})` : `Settled on your card on file ($${depositPaid.toFixed(2)} Butcher Counter Credit applied)`} — head straight to the pickup counter.`
            : `Payment: ${finalTotalStr ? `Final weighed total ${finalTotalStr}` : 'Final scale-weighted total charged to your card'} — head straight to the pickup counter.`
        : depositPaid > 0
          ? `Payment: ${finalTotalStr ? `Final weighed total ${finalTotalStr} — ` : ''}$${depositPaid.toFixed(2)} Butcher Counter Credit is waiting on your ticket${balanceDueStr ? ` (${balanceDueStr} balance)` : ''}.`
          : `Payment: ${finalTotalStr ? `Final weighed total ${finalTotalStr} — ` : ''}No upfront charge was taken — settle the exact scale-weighted total at the counter.`;

    const bodyRowsHtml = `${buildOrderProgressTrackerHtml(2)}${buildNumberedStepsHtml([
        {
            num: '01',
            title: `Pickup at ${safeEsc(storeName)}`,
            desc: `${safeEsc(storeAddr)} — give your name (<strong style="color:#ffffff;">${safeEsc(params.customerName || 'Guest')}</strong>), phone number${orderTag ? `, or order <strong style="color:#ffffff;">${safeEsc(orderTag.trim())}</strong>` : ''} at the counter. ${safeEsc(readyLoc.pickupInstructions)}`,
        },
        {
            num: '02',
            title: paymentTitle,
            desc: paymentDesc,
        },
        {
            num: '03',
            title: 'What’s in Your Bag',
            desc: itemSummary,
        },
    ])}`;

    const html = wrapEditorial({
        title: subject,
        eyebrow: 'HOFHERR MEAT CO. · ORDER READY',
        headlineWhite: 'WEIGHED &',
        headlineRed: 'READY TO PICK UP.',
        leadHtml: `Hey ${firstName} — your order${orderTag ? ` <strong style="color:#ffffff;">${safeEsc(orderTag.trim())}</strong>` : ''} is cut, weighed on the scale, wrapped in kraft paper, and waiting for you at <strong style="color:#ffffff;">${safeEsc(storeName)}</strong>.`,
        bodyRowsHtml,
        ctaLabel: 'VIEW ORDER STATUS →',
        ctaUrl: dashboardUrl,
        secondaryNoteHtml: `Running a few minutes behind? Call the shop at (847) 441-MEAT and we’ll keep it chilled for you.`,
    });

    const text = [
        `WEIGHED & READY FOR PICKUP — HOFHERR MEAT CO.`,
        ``,
        `Hey ${params.customerName || 'Neighbor'},`,
        `Your order${orderTag} is cut, weighed, and ready for pickup at ${storeName} (${storeAddr})!`,
        `Pickup instructions: ${readyLoc.pickupInstructions}`,
        paymentText,
        ``,
        `Items: ${params.items?.map((i) => `${i.qty}x ${i.name}`).join(', ') || 'Your butcher order'}`,
        ``,
        `View order: ${dashboardUrl}`,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}

/* ═══════════════════════════════════════════════════════════════════════
   8. REFUND / ORDER VOIDED EMAIL — sent from /api/admin/refund-order
   ═══════════════════════════════════════════════════════════════════════ */

export function buildRefundConfirmationEmail(params: {
    customerName?: string;
    orderNumber?: string;
    action: 'partial_refund' | 'full_refund' | 'void';
    refundedDollars: number;
    reason?: string;
    baseUrl?: string;
}): { subject: string; html: string; text: string } {
    const firstName = safeEsc((params.customerName || 'Neighbor').trim().split(/\s+/)[0]);
    const orderTag = params.orderNumber ? ` #${params.orderNumber}` : '';
    const amountStr = `$${params.refundedDollars.toFixed(2)}`;
    const baseUrl = (params.baseUrl || getBaseUrl()).replace(/\/$/, '');
    const dashboardUrl = `${baseUrl}/dashboard`;

    const isVoid = params.action === 'void';
    const isPartial = params.action === 'partial_refund';

    const subject = isVoid
        ? `Order${orderTag} Cancelled${params.refundedDollars > 0 ? ` & Refunded (${amountStr})` : ''} — Hofherr Meat Co.`
        : isPartial
          ? `Partial Refund Issued (${amountStr}) for Order${orderTag} — Hofherr Meat Co.`
          : `Full Refund Issued (${amountStr}) for Order${orderTag} — Hofherr Meat Co.`;

    const headlineWhite = isVoid ? 'ORDER' : isPartial ? 'PARTIAL REFUND' : 'REFUND';
    const headlineRed = isVoid ? 'CANCELLED.' : 'PROCESSED.';

    const leadHtml =
        params.refundedDollars > 0
            ? `Hi ${firstName} — we&apos;ve ${isVoid ? `cancelled Order${safeEsc(orderTag)} and ` : ''}issued a <strong style="color:#ffffff;">${amountStr}</strong> refund back to your original payment method.`
            : `Hi ${firstName} — your Order${safeEsc(orderTag)} has been cancelled as requested, with <strong style="color:#ffffff;">$0.00</strong> charged to your card.`;

    const steps: { num: string; title: string; desc: string }[] = [
        {
            num: '01',
            title:
                params.refundedDollars > 0
                    ? `${isPartial ? 'Partial' : 'Full'} Refund: ${amountStr}`
                    : 'Order Cancelled · $0.00 Charged',
            desc:
                params.refundedDollars > 0
                    ? 'Stripe has submitted your refund. Depending on your bank, it typically appears on your statement within 5–10 business days.'
                    : 'No balance was charged to your saved payment method.',
        },
        ...(params.reason
            ? [
                  {
                      num: '02',
                      title: 'Butcher Counter Note',
                      desc: safeEsc(params.reason),
                  },
              ]
            : []),
    ];

    const html = wrapEditorial({
        title: subject,
        eyebrow: `HOFHERR MEAT CO. · ${isVoid ? 'ORDER CANCELLATION' : 'REFUND RECEIPT'}`,
        headlineWhite,
        headlineRed,
        leadHtml,
        bodyRowsHtml: buildNumberedStepsHtml(steps),
        ctaLabel: 'VIEW YOUR ACCOUNT →',
        ctaUrl: dashboardUrl,
        secondaryNoteHtml: `Questions about your refund? Reply to this email or call <strong style="color:#c9a96e;">(847) 441-MEAT</strong>.`,
    });

    const text = [
        `${headlineWhite} ${headlineRed} — HOFHERR MEAT CO.`,
        ``,
        `Hi ${params.customerName || 'Neighbor'},`,
        params.refundedDollars > 0
            ? `We have ${isVoid ? `cancelled Order${orderTag} and ` : ''}issued a ${amountStr} refund back to your original payment method. Please allow 5-10 business days for your bank to post the credit.`
            : `Your Order${orderTag} has been cancelled with $0.00 charged.`,
        ...(params.reason ? [``, `Note: ${params.reason}`] : []),
        ``,
        `View your account: ${dashboardUrl}`,
        `Questions? Call (847) 441-MEAT.`,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}

/* ═══════════════════════════════════════════════════════════════════════
   9. FINAL WEIGHED PURCHASE RECEIPT EMAIL — sent when balance is settled
   ═══════════════════════════════════════════════════════════════════════ */

export interface FinalReceiptLine {
    name: string;
    qty: number;
    weightLabel: string;
    unitPrice: string;
    lineTotal: number;
}

export function buildFinalReceiptEmail(params: {
    customerName?: string;
    orderNumber?: string;
    storeId?: string;
    lines: FinalReceiptLine[];
    subtotal: number;
    taxLines: { label: string; tax: number }[];
    finalTotal: number;
    estimatedTotal?: number;
    depositApplied: number;
    holdReleased?: number;
    splitTender?: { label: string; amount: number };
    balanceSettled: number;
    paymentMethodLabel: string;
    baseUrl?: string;
}): { subject: string; html: string; text: string } {
    const firstName = safeEsc((params.customerName || 'Neighbor').trim().split(/\s+/)[0]);
    const isDepot = params.storeId === 'depot';
    const storeName = isDepot ? 'The Depot (Winnetka)' : 'The Butcher Shop (Northfield)';
    const orderTag = params.orderNumber ? ` #${params.orderNumber}` : '';
    const baseUrl = (params.baseUrl || getBaseUrl()).replace(/\/$/, '');
    const dashboardUrl = `${baseUrl}/dashboard`;
    const money = (n: number) => `$${n.toFixed(2)}`;

    const subject = `Final Receipt — Hofherr Meat Co. Order${orderTag} (${money(params.finalTotal)})`;

    const itemRowsHtml = params.lines
        .map(
            line => `
        <tr>
            <td style="padding:10px 0;border-bottom:1px solid #222222;color:#ffffff;font-size:14px;font-weight:700;">
                ${safeEsc(line.name)}
                <br/><span style="font-size:11px;color:#888178;font-weight:400;">${safeEsc(line.weightLabel)} · ${safeEsc(line.unitPrice)}</span>
            </td>
            <td style="padding:10px 0;border-bottom:1px solid #222222;color:#999289;font-size:13px;text-align:center;">×${line.qty}</td>
            <td style="padding:10px 0;border-bottom:1px solid #222222;color:#c9a96e;font-size:14px;text-align:right;font-weight:800;">${money(line.lineTotal)}</td>
        </tr>`
        )
        .join('');

    const taxRowsHtml = params.taxLines
        .map(
            t => `
        <tr>
            <td style="padding:4px 0;font-size:13px;color:#999289;">${safeEsc(t.label)}</td>
            <td style="padding:4px 0;font-size:13px;color:#ffffff;text-align:right;">${money(t.tax)}</td>
        </tr>`
        )
        .join('');

    const totalTaxSum = round2(params.taxLines.reduce((s, t) => s + t.tax, 0));
    const capTrimDiscount = round2(params.subtotal + totalTaxSum - params.finalTotal);
    const hasCapTrim = capTrimDiscount >= 0.01;

    const bodyRowsHtml = `${buildOrderProgressTrackerHtml(3)}
                <tr>
                    <td style="padding:22px 34px 18px;background-color:#111111;">
                        <div style="font-size:10px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase;color:#c9a96e;margin-bottom:10px;">FINAL WEIGHED RECEIPT · ${safeEsc(storeName.toUpperCase())}</div>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                            <tr>
                                <th style="text-align:left;font-size:10px;color:#777068;text-transform:uppercase;letter-spacing:0.08em;padding-bottom:8px;border-bottom:1px solid #242424;">Item &amp; Net Weight</th>
                                <th style="text-align:center;font-size:10px;color:#777068;text-transform:uppercase;letter-spacing:0.08em;padding-bottom:8px;border-bottom:1px solid #242424;">Qty</th>
                                <th style="text-align:right;font-size:10px;color:#777068;text-transform:uppercase;letter-spacing:0.08em;padding-bottom:8px;border-bottom:1px solid #242424;">Final</th>
                            </tr>
                            ${itemRowsHtml}
                        </table>

                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;">
                            <tr>
                                <td style="padding:4px 0;font-size:13px;color:#999289;">Weighed Subtotal</td>
                                <td style="padding:4px 0;font-size:13px;color:#ffffff;text-align:right;">${money(params.subtotal)}</td>
                            </tr>
                            ${taxRowsHtml}
                            ${
                                hasCapTrim
                                    ? `<tr><td style="padding:4px 0;font-size:13px;color:#4ade80;">Price-Cap Courtesy Adjustment (Max Cap Honored)</td><td style="padding:4px 0;font-size:13px;color:#4ade80;text-align:right;">−${money(capTrimDiscount)}</td></tr>`
                                    : ''
                            }
                            <tr>
                                <td style="padding:12px 0 4px;font-size:16px;font-weight:900;color:#ffffff;border-top:1px solid #242424;">Final Total</td>
                                <td style="padding:12px 0 4px;font-size:20px;font-weight:900;color:#ffffff;text-align:right;border-top:1px solid #242424;">${money(params.finalTotal)}</td>
                            </tr>
                            ${
                                typeof params.estimatedTotal === 'number' && params.estimatedTotal > 0
                                    ? (() => {
                                          const delta = round2(params.finalTotal - params.estimatedTotal);
                                          const deltaStr =
                                              delta === 0
                                                  ? '$0.00 (exact match)'
                                                  : `${delta > 0 ? '+' : '−'}${money(Math.abs(delta))}`;
                                          return `<tr><td style="padding:4px 0;font-size:12px;color:#999289;">Online Estimate (${money(params.estimatedTotal)}) vs. Actual Scale Delta</td><td style="padding:4px 0;font-size:12px;color:${delta <= 0 ? '#4ade80' : '#c9a96e'};text-align:right;">${deltaStr}</td></tr>`;
                                      })()
                                    : ''
                            }
                            ${
                                params.depositApplied > 0
                                    ? `<tr><td style="padding:4px 0;font-size:13px;color:#999289;">Order Deposit Applied</td><td style="padding:4px 0;font-size:13px;color:#4ade80;text-align:right;">−${money(params.depositApplied)}</td></tr>`
                                    : ''
                            }
                            ${
                                typeof params.holdReleased === 'number' && params.holdReleased > 0
                                    ? `<tr><td style="padding:4px 0;font-size:12px;color:#999289;">Unused Pre-Auth Hold Released</td><td style="padding:4px 0;font-size:12px;color:#4ade80;text-align:right;">${money(params.holdReleased)}</td></tr>`
                                    : ''
                            }
                            ${
                                params.splitTender && params.splitTender.amount > 0
                                    ? `<tr><td style="padding:4px 0;font-size:13px;color:#999289;">${safeEsc(params.splitTender.label)}</td><td style="padding:4px 0;font-size:13px;color:#4ade80;text-align:right;">${money(params.splitTender.amount)}</td></tr>`
                                    : ''
                            }
                            <tr>
                                <td style="padding:6px 0 0;font-size:13px;font-weight:700;color:#c9a96e;">${safeEsc(params.paymentMethodLabel)}</td>
                                <td style="padding:6px 0 0;font-size:14px;font-weight:900;color:#c9a96e;text-align:right;">${money(Math.abs(params.balanceSettled))}</td>
                            </tr>
                        </table>
                    </td>
                </tr>`;

    // Build tailored Butcher's Cooking & Safe Temp Guide from the cuts on this receipt
    const guideTips: Array<{ cut: string; temp: string; tip: string }> = [];
    const seenGuideKeys = new Set<string>();
    const addGuide = (key: string, cut: string, temp: string, tip: string) => {
        if (seenGuideKeys.has(key)) return;
        seenGuideKeys.add(key);
        guideTips.push({ cut, temp, tip });
    };
    for (const line of params.lines) {
        const n = line.name.toLowerCase();
        if (/(ground|burger|patt|sausage|brat|chorizo|meatball)/.test(n)) {
            addGuide('ground', 'Ground Meats & Sausages', '160°F USDA safe', 'Sear over medium heat so casings stay snappy; rest 3 min.');
        } else if (/(chicken|turkey|duck|poultry|wing|thigh|breast|drumstick)/.test(n)) {
            addGuide('poultry', 'Poultry', '165°F USDA safe', 'Pat dry, salt generously, and rest 5–10 min before carving.');
        } else if (/(ribeye|strip|filet|tenderloin|porterhouse|t-bone|sirloin|flank|skirt|hanger|bavette|steak|wagyu|picanha|tomahawk|tri-?tip|roast|brisket|chuck)/.test(n)) {
            addGuide('beef', 'Beef Steaks & Roasts', '125–130°F med-rare pull (145°F USDA)', 'Bring to room temp 30 min, sear hot, rest 5–10 min (15+ min for roasts) and slice against the grain.');
        } else if (/(pork|chop|loin|baby back|spare rib|bacon)/.test(n)) {
            addGuide('pork', 'Pork Chops & Roasts', '145°F USDA safe', 'Pull at 142–145°F and rest 3–5 min for juicy, rosy center.');
        } else if (/(lamb|rack|shank)/.test(n)) {
            addGuide('lamb', 'Lamb Cuts', '130–135°F med-rare pull (145°F USDA)', 'Season with garlic & rosemary; rest 8–10 min before slicing.');
        } else if (/(salmon|fish|shrimp|scallop|seafood)/.test(n)) {
            addGuide('seafood', 'Seafood', '145°F USDA safe', 'Cook until just opaque and flaky; squeeze fresh lemon off heat.');
        }
    }

    const recipesUrl = `${(params.baseUrl || 'https://hofherrmeatco.com').replace(/\/$/, '')}/recipes`;
    const cookingGuideHtml =
        guideTips.length > 0
            ? `
                <tr>
                    <td style="padding:18px 28px 0;">
                        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#141210;border:1px solid #30281c;border-radius:10px;padding:16px 18px;">
                            <tr>
                                <td style="font-size:11px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#c9a96e;padding-bottom:8px;">
                                    🔥 BUTCHER&apos;S COOKING &amp; TEMP GUIDE
                                </td>
                            </tr>
                            ${guideTips
                                .map(
                                    g => `<tr>
                                        <td style="padding:5px 0;font-size:13px;line-height:1.5;color:#e5e2dc;border-top:1px solid #24211c;">
                                            <strong style="color:#ffffff;">${safeEsc(g.cut)}</strong> · <span style="color:#c9a96e;font-weight:700;">${safeEsc(g.temp)}</span><br/>
                                            <span style="font-size:12px;color:#a8a29e;">${safeEsc(g.tip)}</span>
                                        </td>
                                    </tr>`
                                )
                                .join('')}
                            <tr>
                                <td style="padding-top:10px;font-size:12px;">
                                    <a href="${recipesUrl}" style="color:#c9a96e;font-weight:700;text-decoration:underline;">Open Hofherr Recipe &amp; Parcel Sheet Guides →</a>
                                </td>
                            </tr>
                        </table>
                    </td>
                </tr>`
            : '';

    const html = wrapEditorial({
        title: subject,
        eyebrow: `HOFHERR MEAT CO. · FINAL RECEIPT${safeEsc(orderTag)}`,
        headlineWhite: 'THANKS FOR',
        headlineRed: 'STOPPING IN.',
        leadHtml: `Thank you, ${firstName}. Here is your final scale-weighed receipt from <strong style="color:#ffffff;">${safeEsc(storeName)}</strong>. Enjoy your cuts!`,
        bodyRowsHtml: `${bodyRowsHtml}${cookingGuideHtml}`,
        ctaLabel: 'REORDER OR VIEW BUTCHER CHART →',
        ctaUrl: dashboardUrl,
        secondaryNoteHtml: `Questions about your receipt? Reply to this email or call <strong style="color:#c9a96e;">(847) 441-MEAT</strong>.`,
    });

    const text = [
        `FINAL RECEIPT — ${storeName}${orderTag}`,
        ``,
        `Thank you, ${params.customerName || 'Neighbor'}! Here is your final scale-weighed receipt:`,
        ``,
        ...params.lines.map(
            l => `• ${l.qty}x ${l.name} (${l.weightLabel} @ ${l.unitPrice}) — ${money(l.lineTotal)}`
        ),
        ``,
        `Weighed Subtotal: ${money(params.subtotal)}`,
        ...params.taxLines.map(t => `${t.label}: ${money(t.tax)}`),
        ...(hasCapTrim ? [`Price-Cap Courtesy Adjustment (Max Cap Honored): -${money(capTrimDiscount)}`] : []),
        `Final Total: ${money(params.finalTotal)}`,
        ...(params.depositApplied > 0 ? [`Order Deposit Applied: -${money(params.depositApplied)}`] : []),
        ...(params.splitTender && params.splitTender.amount > 0
            ? [`${params.splitTender.label}: ${money(params.splitTender.amount)}`]
            : []),
        `${params.paymentMethodLabel}: ${money(Math.abs(params.balanceSettled))}`,
        ...(guideTips.length > 0
            ? [
                  ``,
                  `BUTCHER'S COOKING & TEMP GUIDE:`,
                  ...guideTips.map(g => `• ${g.cut} (${g.temp}): ${g.tip}`),
                  `Full recipes & guides: ${recipesUrl}`,
              ]
            : []),
        ``,
        `View your Butcher Chart & reorder: ${dashboardUrl}`,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}

/* ── 10. Staff Sign-Up: Email Verification Code ──────────────────────── */
export function buildStaffVerificationEmail(params: {
    employeeName: string;
    emailCode: string;
    expiresMinutes?: number;
}): { subject: string; html: string; text: string } {
    const firstName = safeEsc((params.employeeName || 'Team Member').trim().split(/\s+/)[0] || 'Team Member');
    const code = safeEsc(params.emailCode);
    const expires = params.expiresMinutes ?? 15;
    const baseUrl = getBaseUrl();
    const subject = `Verify Your Hofherr Staff Email — Code: ${params.emailCode}`;

    const bodyRowsHtml = `
                <tr>
                    <td style="padding:26px 34px 18px;background-color:#111111;">
                        <div style="font-size:11px;font-weight:800;letter-spacing:0.18em;text-transform:uppercase;color:#c9a96e;margin-bottom:10px;">
                            YOUR EMAIL VERIFICATION CODE
                        </div>
                        <div style="background-color:#0b0b0d;border:1px solid #2e2a22;border-radius:8px;padding:20px;text-align:center;">
                            <div style="font-size:36px;font-weight:900;letter-spacing:0.32em;color:#ffffff;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
                                ${code}
                            </div>
                            <div style="margin-top:8px;font-size:12px;color:#999289;">
                                Expires in ${expires} minutes · Enter this code alongside the SMS code sent to your phone.
                            </div>
                        </div>
                    </td>
                </tr>`;

    const html = wrapEditorial({
        title: subject,
        eyebrow: 'HOFHERR MEAT CO. · STAFF ONBOARDING',
        headlineWhite: 'VERIFY YOUR',
        headlineRed: 'STAFF EMAIL.',
        leadHtml: `Hi ${firstName} — enter the 6-digit code below on the Hofherr Employee Sign-Up page along with the text message code sent to your phone. Once both are confirmed, we'll email your personal 4-digit counter PIN.`,
        bodyRowsHtml,
        ctaLabel: 'RETURN TO EMPLOYEE SIGN-UP →',
        ctaUrl: `${baseUrl}/admin/signup`,
        secondaryNoteHtml: `Didn't request a staff account? Ignore this email or let Sean know at <strong style="color:#c9a96e;">(847) 441-MEAT</strong>.`,
    });

    const text = [
        `VERIFY YOUR HOFHERR STAFF EMAIL`,
        ``,
        `Hi ${params.employeeName || 'Team Member'},`,
        `Your 6-digit email verification code is: ${params.emailCode}`,
        ``,
        `Enter this code along with the 6-digit SMS code sent to your phone on the Employee Sign-Up page (${baseUrl}/admin/signup).`,
        `This code expires in ${expires} minutes.`,
        ``,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}

/* ── 11. Staff Sign-Up: Account Created + Private Counter PIN ────────── */
export function buildStaffWelcomePinEmail(params: {
    employeeName: string;
    username: string;
    pin: string;
    role: string;
    store: string;
}): { subject: string; html: string; text: string } {
    const firstName = safeEsc((params.employeeName || 'Team Member').trim().split(/\s+/)[0] || 'Team Member');
    const storeLabel =
        params.store === 'butcher'
            ? 'The Butcher Shop (Northfield)'
            : params.store === 'depot'
              ? 'The Depot (Winnetka)'
              : 'Both Locations (Northfield & Winnetka)';
    const baseUrl = getBaseUrl();
    const loginUrl = `${baseUrl}/admin/login`;
    const subject = `Welcome to Hofherr Meat Co. — Your Personal Staff PIN`;

    const bodyRowsHtml = `
                <tr>
                    <td style="padding:26px 34px 18px;background-color:#111111;">
                        <div style="font-size:11px;font-weight:800;letter-spacing:0.18em;text-transform:uppercase;color:#c9a96e;margin-bottom:10px;">
                            YOUR COUNTER LOGIN CREDENTIALS
                        </div>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0b0b0d;border:1px solid #2e2a22;border-radius:8px;padding:18px 20px;">
                            <tr>
                                <td style="padding:6px 0;font-size:13px;color:#999289;">Username</td>
                                <td style="padding:6px 0;font-size:15px;font-weight:800;color:#ffffff;text-align:right;">@${safeEsc(params.username)}</td>
                            </tr>
                            <tr>
                                <td style="padding:10px 0;font-size:13px;color:#999289;border-top:1px solid #1e1e22;">Personal Staff PIN</td>
                                <td style="padding:10px 0;font-size:28px;font-weight:900;letter-spacing:0.28em;color:#e5b84b;text-align:right;border-top:1px solid #1e1e22;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">${safeEsc(params.pin)}</td>
                            </tr>
                            <tr>
                                <td style="padding:6px 0;font-size:13px;color:#999289;border-top:1px solid #1e1e22;">Role</td>
                                <td style="padding:6px 0;font-size:13px;font-weight:700;color:#ffffff;text-align:right;text-transform:capitalize;border-top:1px solid #1e1e22;">${safeEsc(params.role)}</td>
                            </tr>
                            <tr>
                                <td style="padding:6px 0;font-size:13px;color:#999289;border-top:1px solid #1e1e22;">Location</td>
                                <td style="padding:6px 0;font-size:13px;font-weight:700;color:#ffffff;text-align:right;border-top:1px solid #1e1e22;">${safeEsc(storeLabel)}</td>
                            </tr>
                        </table>
                        <p style="margin:14px 0 0;font-size:13px;line-height:1.55;color:#999289;">
                            Keep your PIN private — every order you weigh, charge, or mark ready is logged under <strong style="color:#ffffff;">${safeEsc(params.employeeName)}</strong> in the Staff Audit Log.
                        </p>
                    </td>
                </tr>`;

    const html = wrapEditorial({
        title: subject,
        eyebrow: 'HOFHERR MEAT CO. · ACCOUNT ACTIVE',
        headlineWhite: 'WELCOME TO',
        headlineRed: 'THE BLOCK.',
        leadHtml: `Your Hofherr Meat Co. staff account is verified and active, ${firstName}. Use your username and personal PIN below to sign in at the counter or unlock Pickup &amp; Pay.`,
        bodyRowsHtml,
        ctaLabel: 'SIGN IN TO ADMIN COUNTER →',
        ctaUrl: loginUrl,
        secondaryNoteHtml: `Need to reset your PIN or adjust your role? Ask Sean or your shift manager in <strong style="color:#c9a96e;">Admin → Staff &amp; Audit</strong>.`,
    });

    const text = [
        `WELCOME TO HOFHERR MEAT CO. — YOUR STAFF ACCOUNT IS ACTIVE`,
        ``,
        `Hi ${params.employeeName},`,
        `Your email and phone number are verified. Here are your personal counter credentials:`,
        ``,
        `Username: @${params.username}`,
        `Personal Staff PIN: ${params.pin}`,
        `Role: ${params.role}`,
        `Location: ${storeLabel}`,
        ``,
        `Sign in at: ${loginUrl}`,
        `Keep your PIN private — all counter weights and charges are logged under your name.`,
        ``,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}


/**
 * Abandoned-Cart Recovery Email
 * Gentle reminder sent 2–24 hours after a logged-in customer leaves items in their butcher cart.
 */
export function buildAbandonedCartEmail(params: {
    customerName: string;
    items: { name: string; qty: number; price?: string }[];
    baseUrl?: string;
}): { subject: string; html: string; text: string } {
    const firstName = safeEsc((params.customerName || 'Neighbor').trim().split(/\s+/)[0]);
    const baseUrl = (params.baseUrl || getBaseUrl()).replace(/\/$/, '');
    const checkoutUrl = `${baseUrl}/checkout`;
    const subject = 'Your Hofherr Meat Co. Cuts Are Still Waiting in Your Cart';

    const itemRows = params.items
        .slice(0, 8)
        .map(
            (item) => `<tr>
                <td style="padding:10px 0;border-bottom:1px solid #1e1e22;font-size:14px;color:#ffffff;font-weight:700;">${item.qty}× ${safeEsc(item.name)}</td>
                <td style="padding:10px 0;border-bottom:1px solid #1e1e22;font-size:13px;color:#c9a96e;text-align:right;">${safeEsc(item.price || 'Market Price')}</td>
            </tr>`
        )
        .join('');

    const bodyRowsHtml = `
                <tr>
                    <td style="padding:20px 34px 12px;background-color:#111111;">
                        <div style="font-size:10px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase;color:#c9a96e;margin-bottom:8px;">SAVED IN YOUR CART</div>
                        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                            ${itemRows}
                        </table>
                        <p style="margin:14px 0 0;font-size:13px;line-height:1.55;color:#999289;">
                            Lock in a 15-minute pickup slot at Northfield or Winnetka — you only pay for the exact scale weight when we cut and wrap your order.
                        </p>
                    </td>
                </tr>`;

    const html = wrapEditorial({
        title: subject,
        eyebrow: 'HOFHERR MEAT CO. · SAVED CART',
        headlineWhite: 'STILL THINKING',
        headlineRed: 'ABOUT DINNER?',
        leadHtml: `Hey ${firstName} — you left a few cuts in your butcher cart. They&apos;re still saved and ready whenever you want to pick a pickup window.`,
        bodyRowsHtml,
        ctaLabel: 'RETURN TO YOUR CART →',
        ctaUrl: checkoutUrl,
        secondaryNoteHtml: `Questions on sizing or cook time? Call the counter at (847) 441-MEAT.`,
    });

    const text = [
        `YOUR HOFHERR MEAT CO. CART IS WAITING`,
        ``,
        `Hey ${params.customerName || 'Neighbor'},`,
        `You left a few cuts in your butcher cart:`,
        ...params.items.slice(0, 8).map((i) => `- ${i.qty}x ${i.name}${i.price ? ` (${i.price})` : ''}`),
        ``,
        `Finish your order here: ${checkoutUrl}`,
        PLAIN_TEXT_FOOTER,
    ].join('\n');

    return { subject, html, text };
}
