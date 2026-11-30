export interface SmsSendResult {
    success: boolean;
    provider: 'bird' | 'dry-run';
    messageId?: string;
    error?: string;
}

/** Normalize a US phone number to E.164 (+1XXXXXXXXXX). Returns null if invalid. */
export function normalizeUsPhone(raw: string | undefined | null): string | null {
    if (!raw) return null;
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
    if (raw.trim().startsWith('+') && digits.length >= 10) return `+${digits}`;
    return null;
}

/**
 * Send a transactional SMS via Bird (formerly MessageBird) Channels API.
 * Safely falls back to a dry-run console log if Bird env vars are not configured yet.
 */
export async function sendOrderSms(toRaw: string | undefined | null, body: string): Promise<SmsSendResult> {
    const to = normalizeUsPhone(toRaw);
    if (!to) {
        return { success: false, provider: 'dry-run', error: 'Invalid or missing phone number' };
    }

    const apiKey = process.env.BIRD_API_KEY;
    const workspaceId = process.env.BIRD_WORKSPACE_ID;
    const channelId = process.env.BIRD_CHANNEL_ID;

    if (!apiKey || !workspaceId || !channelId) {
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

export function buildOrderConfirmedSms(params: {
    orderNumber?: string;
    customerName?: string;
    storeId?: string;
    pickupTime?: string;
    totalFormatted?: string;
    payAtStore?: boolean;
}): string {
    const first = params.customerName?.trim().split(/\s+/)[0];
    const store = getStoreLabel(params.storeId);
    const num = params.orderNumber ? ` #${params.orderNumber}` : '';
    const pickup = params.pickupTime ? ` Pickup: ${params.pickupTime}.` : '';
    const total = params.totalFormatted ? ` Est. total: ${params.totalFormatted}` : '';
    const payNote = params.payAtStore ? ' (Pay at pickup).' : '.';

    return [
        `Hofherr Meat Co.: Thanks${first ? `, ${first}` : ''}! Order${num} is confirmed for ${store.name} (${store.address}).`,
        `${pickup}${total}${total ? payNote : ''}`.trim(),
        `We'll text you the moment it's wrapped & ready! Questions? (847) 441-6328`,
    ]
        .filter(Boolean)
        .join(' ');
}

export function buildOrderReadySms(params: {
    orderNumber?: string;
    customerName?: string;
    storeId?: string;
    isPaid?: boolean;
}): string {
    const first = params.customerName?.trim().split(/\s+/)[0];
    const store = getStoreLabel(params.storeId);
    const num = params.orderNumber ? ` #${params.orderNumber}` : '';
    const payLine = params.isPaid
        ? 'Already paid — head straight to the pickup counter.'
        : 'Pay at the counter when you pick up.';

    return `Hofherr Meat Co.: Hey${first ? ` ${first}` : ''}, your order${num} is wrapped & READY for pickup at ${store.name} (${store.address})! ${payLine} Questions? (847) 441-6328`;
}
