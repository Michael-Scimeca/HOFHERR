/**
 * Stripe metadata values are limited to 500 characters each, so a long order summary
 * (roughly 14+ items) has to be spread over several keys: order_summary, order_summary_2, …
 * Without this the saved order, the confirmation email and the counter ticket lose items.
 */
const CHUNK_SIZE = 500;
const MAX_PARTS = 12;

function partKey(index: number): string {
    return index === 0 ? 'order_summary' : `order_summary_${index + 1}`;
}

/** Split an order summary into Stripe-safe metadata entries. */
export function splitOrderSummaryMeta(summary: string): Record<string, string> {
    const parts: Record<string, string> = { order_summary: '' };
    for (let index = 0; index < MAX_PARTS && index * CHUNK_SIZE < summary.length; index += 1) {
        parts[partKey(index)] = summary.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);
    }
    return parts;
}

/** Rebuild the full order summary from metadata written by splitOrderSummaryMeta. */
export function joinOrderSummaryMeta(meta: Record<string, string | undefined> | null | undefined): string {
    if (!meta) return '';
    let summary = '';
    for (let index = 0; index < MAX_PARTS; index += 1) {
        const part = meta[partKey(index)];
        if (!part) break;
        summary += part;
    }
    return summary;
}
