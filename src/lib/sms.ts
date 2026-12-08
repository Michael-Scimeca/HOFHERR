import { adminClient } from '@/sanity/adminClient';
import { getDepositSummary, round2 } from '@/app/online-orders/storefrontData';

export interface SmsSendResult {
    success: boolean;
    provider: 'bird' | 'twilio' | 'dry-run';
    messageId?: string;
    error?: string;
}

export interface SmsTemplates {
    orderConfirmed: string;
    orderReady: string;
}

export const DEFAULT_SMS_TEMPLATES: SmsTemplates = {
    orderConfirmed:
        "Hofherr Meat Co.: Thanks, {name}! Order {orderNumber} is confirmed for {storeName} ({storeAddress}). Pickup: {pickupTime}. Est. {total} · {paymentNote}. Final total set by exact scale weight. We'll text you when it's weighed & ready! (847) 441-6328. Reply STOP to opt out.",
    orderReady:
        'Hofherr Meat Co.: Hey {name}, your order {orderNumber} is weighed, wrapped & READY for pickup at {storeName} ({storeAddress})! {paymentNote} Questions? (847) 441-6328. Reply STOP to opt out.',
};

export const SMS_TEMPLATE_DOC_ID = 'smsTemplates';

/** Normalize a US phone number to E.164 (+1XXXXXXXXXX). Returns null if invalid. */
export function normalizeUsPhone(raw: string | undefined | null): string | null {
    if (!raw) return null;
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
    if (raw.trim().startsWith('+') && digits.length >= 10) return `+${digits}`;
    return null;
}

/** Load custom SMS templates from Sanity (falls back to defaults if not set). */
export async function getSavedSmsTemplates(): Promise<SmsTemplates> {
    try {
        const doc = await adminClient.fetch<{ orderConfirmed?: string; orderReady?: string } | null>(
            `*[_id == $id][0]{ orderConfirmed, orderReady }`,
            { id: SMS_TEMPLATE_DOC_ID }
        );
        return {
            orderConfirmed: doc?.orderConfirmed?.trim() || DEFAULT_SMS_TEMPLATES.orderConfirmed,
            orderReady: doc?.orderReady?.trim() || DEFAULT_SMS_TEMPLATES.orderReady,
        };
    } catch {
        return { ...DEFAULT_SMS_TEMPLATES };
    }
}

/** Replace {placeholder} tokens in an SMS template cleanly. */
export function renderSmsTemplate(template: string, vars: Record<string, string>): string {
    return template
        .replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

const CHICAGO_HOUR_FORMATTER = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    hour12: false,
});

/** TCPA quiet-hours check: marketing SMS may only be sent between 8:00 AM and 9:00 PM Central Time. */
export function isWithinTcpaSendingWindow(now: Date = new Date()): boolean {
    try {
        const hourStr = CHICAGO_HOUR_FORMATTER.format(now);
        const hour = Number.parseInt(hourStr, 10);
        return Number.isFinite(hour) ? hour >= 8 && hour < 21 : true;
    } catch {
        return true;
    }
}

/**
 * Send a transactional or marketing SMS via Bird (formerly MessageBird) Channels API.
 * Enforces STOP opt-out records in Sanity unless `bypassOptOut: true` (used only for mandatory STOP/HELP/START replies),
 * and enforces TCPA 8:00 AM–9:00 PM Central quiet hours for marketing SMS (`isMarketing: true`).
 * Safely falls back to a dry-run console log if Bird env vars are not configured yet.
 */
export async function sendOrderSms(
    toRaw: string | undefined | null,
    rawBody: string,
    opts?: { bypassOptOut?: boolean; isMarketing?: boolean }
): Promise<SmsSendResult> {
    if (opts?.isMarketing && !isWithinTcpaSendingWindow()) {
        return {
            success: false,
            provider: 'dry-run',
            error: 'Blocked by TCPA quiet hours (marketing SMS allowed 8:00 AM–9:00 PM Central only)',
        };
    }
    // Every text tells the customer how to opt out, even if a custom template saved in the admin left it off.
    const body = /\bSTOP\b/.test(rawBody) ? rawBody : `${rawBody.trimEnd()} Reply STOP to opt out.`;
    const to = normalizeUsPhone(toRaw);
    if (!to) {
        return { success: false, provider: 'dry-run', error: 'Invalid or missing phone number' };
    }

    if (!opts?.bypassOptOut) {
        try {
            const optedOutDoc = await adminClient.fetch<{ optedOut?: boolean } | null>(
                `*[_id == $id][0]{ optedOut }`,
                { id: `sms-optout-${to.replace(/\D/g, '')}` }
            );
            if (optedOutDoc?.optedOut) {
                console.log(`[SMS] Skipped ${to} — opted out via STOP`);
                return { success: false, provider: 'dry-run', error: 'Recipient opted out via STOP' };
            }
        } catch {
            // Do not block transactional delivery on transient read error
        }
    }

    const apiKey = process.env.BIRD_API_KEY?.trim();
    const workspaceId = process.env.BIRD_WORKSPACE_ID?.trim();
    const channelId = process.env.BIRD_CHANNEL_ID?.trim();
    const fromNumber = process.env.BIRD_FROM_NUMBER?.trim() || (channelId && channelId !== '...' ? channelId : '');

    // ── Bird Platform v1 regional API key (bk_us1_..., bk_eu1_...) ──
    if (apiKey && apiKey.startsWith('bk_') && fromNumber) {
        const regionMatch = apiKey.match(/^bk_([a-z0-9]+)_/i);
        const region = regionMatch ? regionMatch[1].toLowerCase() : 'us1';
        try {
            const res = await fetch(`https://${region}.platform.bird.com/v1/sms/messages`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    to,
                    from: fromNumber,
                    text: body,
                }),
            });

            if (!res.ok) {
                const errText = await res.text().catch(() => '');
                console.error(`[Bird SMS v1] HTTP ${res.status} sending to ${to}:`, errText);
                return { success: false, provider: 'bird', error: `Bird API error (${res.status})` };
            }

            const data = (await res.json().catch(() => ({}))) as { id?: string };
            console.log(`[Bird SMS v1] Sent (${data.id || 'ok'}) to ${to}`);
            return { success: true, provider: 'bird', messageId: data.id };
        } catch (err) {
            const message = err instanceof Error ? err.message : 'Bird send failed';
            console.error(`[Bird SMS v1] Failed to text ${to}:`, err);
            return { success: false, provider: 'bird', error: message };
        }
    }

    if (!apiKey || !workspaceId || !channelId || apiKey === '...' || channelId === '...') {
        // ── Optional Twilio Trial fallback for instant local SMS testing ──
        const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
        const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
        const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();
        if (twilioSid && twilioToken && twilioFrom) {
            try {
                const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
                const form = new URLSearchParams({
                    To: to,
                    From: twilioFrom,
                    Body: body,
                });
                const res = await fetch(
                    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
                    {
                        method: 'POST',
                        headers: {
                            Authorization: `Basic ${auth}`,
                            'Content-Type': 'application/x-www-form-urlencoded',
                        },
                        body: form.toString(),
                    }
                );
                if (!res.ok) {
                    const errText = await res.text().catch(() => '');
                    console.error(`[Twilio SMS] HTTP ${res.status} sending to ${to}:`, errText);
                    // Include Twilio's own error code + message (never credentials) so failures are diagnosable
                    let detail = '';
                    try {
                        const parsed = JSON.parse(errText) as { code?: number; message?: string };
                        if (parsed.code || parsed.message) detail = ` — ${parsed.code ?? ''} ${parsed.message ?? ''}`.trimEnd();
                    } catch { /* non-JSON error body */ }
                    return { success: false, provider: 'twilio', error: `Twilio API error (${res.status})${detail}` };
                }
                const data = (await res.json().catch(() => ({}))) as { sid?: string };
                console.log(`[Twilio SMS] Sent (${data.sid || 'ok'}) to ${to}`);
                return { success: true, provider: 'twilio', messageId: data.sid };
            } catch (err) {
                const message = err instanceof Error ? err.message : 'Twilio send failed';
                console.error(`[Twilio SMS] Failed to text ${to}:`, err);
                return { success: false, provider: 'twilio', error: message };
            }
        }

        console.log(`[Bird SMS Dry-Run] Would text ${to}: ${body}`);
        return { success: true, provider: 'dry-run' };
    }

    try {
        const res = await fetch(
            `https://api.bird.com/workspaces/${encodeURIComponent(workspaceId)}/channels/${encodeURIComponent(channelId)}/messages`,
            {
                method: 'POST',
                headers: {
                    Authorization: `AccessKey ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    receiver: {
                        contacts: [
                            {
                                identifierKey: 'phonenumber',
                                identifierValue: to,
                            },
                        ],
                    },
                    body: {
                        type: 'text',
                        text: {
                            text: body,
                        },
                    },
                }),
            }
        );

        if (!res.ok) {
            const errText = await res.text().catch(() => '');
            console.error(`[Bird SMS] HTTP ${res.status} sending to ${to}:`, errText);
            return { success: false, provider: 'bird', error: `Bird API error (${res.status})` };
        }

        const data = (await res.json().catch(() => ({}))) as { id?: string };
        console.log(`[Bird SMS] Sent (${data.id || 'ok'}) to ${to}`);
        return { success: true, provider: 'bird', messageId: data.id };
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Bird send failed';
        console.error(`[Bird SMS] Failed to text ${to}:`, err);
        return { success: false, provider: 'bird', error: message };
    }
}

function getStoreLabel(storeId?: string): { name: string; address: string } {
    if (storeId === 'depot') {
        return { name: 'The Depot', address: '754 Elm St, Winnetka' };
    }
    return { name: 'The Butcher Shop', address: '300 Happ Rd, Northfield' };
}

function parseDollarAmount(raw?: string): number {
    if (!raw) return 0;
    const match = raw.match(/[\d.]+/);
    return match ? Number.parseFloat(match[0]) || 0 : 0;
}

export function buildOrderConfirmedSms(
    params: {
        orderNumber?: string;
        customerName?: string;
        storeId?: string;
        pickupTime?: string;
        totalFormatted?: string;
        payAtStore?: boolean;
        depositAmount?: number;
    },
    template: string = DEFAULT_SMS_TEMPLATES.orderConfirmed
): string {
    const first = params.customerName?.trim().split(/\s+/)[0] || 'Neighbor';
    const store = getStoreLabel(params.storeId);
    const estAmount = parseDollarAmount(params.totalFormatted);
    const deposit =
        typeof params.depositAmount === 'number'
            ? round2(params.depositAmount)
            : estAmount > 0
              ? getDepositSummary(estAmount).deposit
              : 0;
    const paymentNote =
        deposit > 0
            ? `$${deposit.toFixed(2)} Butcher Counter Credit loaded on your ticket (refundable until cutting); balance settled after weighing`
            : 'Card saved under $50 — $0 charged until weighed';

    return renderSmsTemplate(template, {
        name: first,
        orderNumber: params.orderNumber ? `#${params.orderNumber}` : '',
        storeName: store.name,
        storeAddress: store.address,
        pickupTime: params.pickupTime || 'your selected pickup window',
        total: params.totalFormatted || 'confirmed at counter',
        deposit: `$${deposit.toFixed(2)}`,
        paymentNote,
    });
}

export function buildOrderReadySms(
    params: {
        orderNumber?: string;
        customerName?: string;
        storeId?: string;
        isPaid?: boolean;
        depositAmount?: number;
    },
    template: string = DEFAULT_SMS_TEMPLATES.orderReady
): string {
    const first = params.customerName?.trim().split(/\s+/)[0] || 'Neighbor';
    const store = getStoreLabel(params.storeId);
    const deposit = typeof params.depositAmount === 'number' ? round2(params.depositAmount) : 0;
    const paymentNote = params.isPaid
        ? deposit > 0
            ? `Final balance settled ($${deposit.toFixed(2)} Butcher Counter Credit applied) — head straight to the pickup counter.`
            : 'Final scale-weighted total settled on your card — head straight to the pickup counter.'
        : deposit > 0
          ? `$${deposit.toFixed(2)} Butcher Counter Credit is waiting on your ticket — grab extra rubs, sausages, or sides at the counter and we'll add them to your tab.`
          : 'No upfront charge — settle the exact scale-weighted total at pickup.';

    return renderSmsTemplate(template, {
        name: first,
        orderNumber: params.orderNumber ? `#${params.orderNumber}` : '',
        storeName: store.name,
        storeAddress: store.address,
        deposit: `$${deposit.toFixed(2)}`,
        paymentNote,
    });
}

export async function buildOrderConfirmedSmsLive(params: {
    orderNumber?: string;
    customerName?: string;
    storeId?: string;
    pickupTime?: string;
    totalFormatted?: string;
    payAtStore?: boolean;
    depositAmount?: number;
}): Promise<string> {
    const templates = await getSavedSmsTemplates();
    return buildOrderConfirmedSms(params, templates.orderConfirmed);
}

export async function buildOrderReadySmsLive(params: {
    orderNumber?: string;
    customerName?: string;
    storeId?: string;
    isPaid?: boolean;
    depositAmount?: number;
}): Promise<string> {
    const templates = await getSavedSmsTemplates();
    return buildOrderReadySms(params, templates.orderReady);
}
