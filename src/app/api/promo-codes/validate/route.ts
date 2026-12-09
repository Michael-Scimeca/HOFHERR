import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { rateLimited } from '@/lib/rateLimit';
import { evaluatePromoCode, type PromoCodeRecord } from '@/lib/promoCodes';

/**
 * POST /api/promo-codes/validate
 * Body: { code: string, subtotalCents?: number }
 * Rate-limited lookup against Sanity `_type == "promoCode"` documents.
 */
export async function POST(req: Request) {
    try {
        if (await rateLimited(req, 'promoCode', 20, 10 * 60 * 1000)) {
            return NextResponse.json(
                { error: 'Too many promo lookups. Please wait a few minutes and try again.' },
                { status: 429 }
            );
        }

        const body = await req.json().catch(() => ({}));
        const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase().slice(0, 40) : '';
        const subtotalCents =
            typeof body?.subtotalCents === 'number' && Number.isFinite(body.subtotalCents)
                ? Math.max(0, Math.round(body.subtotalCents))
                : 0;

        if (!code) {
            return NextResponse.json({ error: 'Enter a promo code first.' }, { status: 400 });
        }

        const promo = await adminClient.fetch<PromoCodeRecord | null>(
            `*[_type == "promoCode" && upper(code) == $code][0]{
                _id, code, label, discountType, value, valueCents, minOrderCents, maxUses, usedCount, expiresAt, active
            }`,
            { code }
        );

        const result = evaluatePromoCode(promo, subtotalCents);
        if (!result.ok) {
            return NextResponse.json({ valid: false, error: result.error }, { status: 400 });
        }

        return NextResponse.json({
            valid: true,
            code: result.code,
            label: result.label,
            discountType: result.discountType,
            value: result.value,
            discountCents: result.discountCents,
            discountFormatted: `$${(result.discountCents / 100).toFixed(2)}`,
        });
    } catch (err) {
        console.error('[promo-codes/validate] error:', err);
        return NextResponse.json({ error: 'Could not validate promo code right now.' }, { status: 500 });
    }
}
