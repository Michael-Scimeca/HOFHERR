/**
 * One-click email unsubscribe (CAN-SPAM: every marketing email — newsletters
 * AND abandoned-cart reminders — needs a working opt-out that is honored within
 * 10 business days, plus the sender's physical postal address).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export const POSTAL_ADDRESS = 'Hofherr Meat Co., 300 Happ Road, Northfield, IL 60093';

const secret = () => process.env.UNSUBSCRIBE_SECRET || process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'dev-only-secret';

export function normalizeEmail(email: string): string {
    return String(email ?? '').trim().toLowerCase();
}

export function unsubscribeToken(email: string): string {
    return createHmac('sha256', secret()).update(normalizeEmail(email)).digest('hex').slice(0, 32);
}

export function verifyUnsubscribeToken(email: string, token: string): boolean {
    const expected = Buffer.from(unsubscribeToken(email));
    const given = Buffer.from(String(token ?? ''));
    return expected.length === given.length && timingSafeEqual(expected, given);
}

export function buildUnsubscribeUrl(baseUrl: string, email: string): string {
    return `${baseUrl}/api/unsubscribe?e=${encodeURIComponent(normalizeEmail(email))}&t=${unsubscribeToken(email)}`;
}

/** Stable Sanity document id for a suppressed address (no raw email in the id). */
export function suppressionDocId(email: string): string {
    return `emailSuppression.${createHmac('sha256', 'hofherr-suppression').update(normalizeEmail(email)).digest('hex').slice(0, 40)}`;
}

/** Stable Sanity document id for a website newsletter signup (no raw email in the id). */
export function subscriberDocId(email: string): string {
    return `newsletterSubscriber.${createHmac('sha256', 'hofherr-subscriber').update(normalizeEmail(email)).digest('hex').slice(0, 40)}`;
}

export function marketingFooterHtml(unsubscribeUrl: string): string {
    return `<p style="margin-top:16px;font-size:12px;line-height:1.6;color:#8a8a8a;">You are receiving this because you signed up for Hofherr Meat Co. emails or started an order with us. <a href="${unsubscribeUrl}" style="color:#b5b5b5;text-decoration:underline;">Unsubscribe</a> at any time.<br/>${POSTAL_ADDRESS} · (847) 441-MEAT</p>`;
}

export function marketingFooterText(unsubscribeUrl: string): string {
    return `\n\n—\nUnsubscribe: ${unsubscribeUrl}\n${POSTAL_ADDRESS} · (847) 441-MEAT`;
}
