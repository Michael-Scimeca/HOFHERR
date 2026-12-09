/**
 * Server-authoritative Promo / Coupon Code validation & discount calculation.
 * Never trust a client-supplied discount amount — always recompute from the Sanity `promoCode` document.
 */
export interface PromoCodeRecord {
    _id?: string;
    code: string;
    label?: string;
    discountType: 'percent' | 'fixed';
    /** Percent (1–100) when discountType === 'percent', or dollar amount when discountType === 'fixed'. */
    value: number;
    /** Optional fixed cents override when stored in cents. */
    valueCents?: number;
    minOrderCents?: number;
    maxUses?: number;
    usedCount?: number;
    expiresAt?: string;
    active?: boolean;
}

export interface PromoValidationResult {
    ok: boolean;
    error?: string;
    code?: string;
    label?: string;
    discountType?: 'percent' | 'fixed';
    value?: number;
    discountCents: number;
}

export function evaluatePromoCode(
    promo: PromoCodeRecord | null,
    subtotalCents: number,
    nowMs = Date.now()
): PromoValidationResult {
    if (!promo || promo.active === false) {
        return { ok: false, error: 'Promo code not found or inactive.', discountCents: 0 };
    }
    if (promo.expiresAt) {
        const expMs = Date.parse(promo.expiresAt);
        if (Number.isFinite(expMs) && expMs < nowMs) {
            return { ok: false, error: 'That promo code has expired.', discountCents: 0 };
        }
    }
    if (typeof promo.maxUses === 'number' && promo.maxUses > 0 && (promo.usedCount ?? 0) >= promo.maxUses) {
        return { ok: false, error: 'That promo code has reached its redemption limit.', discountCents: 0 };
    }
    const cleanSubtotal = Math.max(0, Math.round(subtotalCents));
    if (typeof promo.minOrderCents === 'number' && promo.minOrderCents > 0 && cleanSubtotal < promo.minOrderCents) {
        return {
            ok: false,
            error: `Requires a minimum order of $${(promo.minOrderCents / 100).toFixed(2)}.`,
            discountCents: 0,
        };
    }

    let rawDiscountCents = 0;
    if (promo.discountType === 'percent') {
        const pct = Math.min(100, Math.max(0, Number(promo.value) || 0));
        rawDiscountCents = Math.round((cleanSubtotal * pct) / 100);
    } else {
        rawDiscountCents =
            typeof promo.valueCents === 'number' && promo.valueCents > 0
                ? Math.round(promo.valueCents)
                : Math.round(Math.max(0, Number(promo.value) || 0) * 100);
    }

    const discountCents = Math.min(cleanSubtotal, Math.max(0, rawDiscountCents));
    if (discountCents <= 0) {
        return { ok: false, error: 'Promo code does not apply to this subtotal.', discountCents: 0 };
    }

    const label =
        promo.label?.trim() ||
        (promo.discountType === 'percent' ? `${promo.value}% off` : `$${(discountCents / 100).toFixed(2)} off`);

    return {
        ok: true,
        code: promo.code.toUpperCase(),
        label,
        discountType: promo.discountType,
        value: promo.value,
        discountCents,
    };
}
