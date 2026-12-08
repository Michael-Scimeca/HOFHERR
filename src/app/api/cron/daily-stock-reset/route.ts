import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { sendEmail } from '@/lib/email';
import { sendOrderSms } from '@/lib/sms';
import { recordStockLedger } from '@/lib/stockInventory';

/**
 * GET /api/cron/daily-stock-reset
 * Runs at 6:00 AM daily (via Netlify Scheduled Function / Vercel Cron):
 *   1. Resets every product with `dailyResetQty > 0` (e.g. Depot pastries/croissants/hot case)
 *      to its morning allocation and logs a `Made Today` ledger entry.
 *   2. Checks per-item `lowStockThreshold` alerts and sends a single digest to the shop owner.
 */
export async function GET(req: Request) {
    const cronSecret = process.env.CRON_SECRET?.trim();
    const authHeader = req.headers.get('authorization') || '';
    if (cronSecret && authHeader !== `Bearer ${cronSecret}` && process.env.NODE_ENV === 'production') {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const [products, settings] = await Promise.all([
            adminClient.fetch<
                {
                    _id: string;
                    name: string;
                    stockQuantity?: number;
                    dailyResetQty?: number;
                    lowStockThreshold?: number;
                    autoHideWhenOut?: boolean;
                    store?: string;
                }[]
            >(
                `*[_type == "product"]{
                    _id, name, stockQuantity, dailyResetQty, lowStockThreshold, autoHideWhenOut,
                    "store": coalesce(category->store, "butcher")
                }`
            ),
            adminClient.fetch<{ lowStockThreshold?: number } | null>(
                `*[_type == "siteSettings"][0]{ lowStockThreshold }`
            ),
        ]);

        const globalThreshold = settings?.lowStockThreshold ?? 3;
        const resetProducts: string[] = [];
        const lowStockAlerts: { name: string; qty: number; threshold: number; store: string }[] = [];

        for (const p of products || []) {
            const store: 'butcher' | 'depot' = p.store === 'depot' ? 'depot' : 'butcher';
            if (typeof p.dailyResetQty === 'number' && p.dailyResetQty > 0) {
                const prevQty = p.stockQuantity ?? 0;
                const nextQty = Math.round(p.dailyResetQty);
                await adminClient
                    .patch(p._id)
                    .set({
                        stockQuantity: nextQty,
                        stockStatus: 'in-stock',
                        hiddenFromShop: false,
                        ...(store === 'depot' ? { depotStock: nextQty } : { butcherStock: nextQty }),
                    })
                    .commit();

                await recordStockLedger({
                    productId: p._id,
                    productName: p.name,
                    store,
                    reason: 'Made Today',
                    deltaQty: nextQty - prevQty,
                    previousQty: prevQty,
                    newQty: nextQty,
                    actor: 'Daily 6 AM Reset',
                    note: `Scheduled morning reset to ${nextQty}`,
                });
                resetProducts.push(`${p.name} → ${nextQty}`);
            } else {
                const threshold =
                    typeof p.lowStockThreshold === 'number' && p.lowStockThreshold > 0
                        ? p.lowStockThreshold
                        : globalThreshold;
                const qty = p.stockQuantity ?? 0;
                if (qty <= threshold) {
                    lowStockAlerts.push({ name: p.name, qty, threshold, store });
                }
            }
        }

        // Send a single low-stock digest if any items are at/below par
        const alertEmail = process.env.SHOP_ALERT_EMAIL || process.env.ADMIN_EMAIL || '';
        const alertPhone = process.env.SEAN_PHONE_NUMBER || '';
        if (lowStockAlerts.length > 0) {
            const topList = lowStockAlerts
                .slice(0, 15)
                .map(a => `• ${a.name} (${a.store === 'depot' ? 'Depot' : 'Butcher'}): ${a.qty} left (par ${a.threshold})`)
                .join('\n');
            if (alertEmail) {
                await sendEmail({
                    to: alertEmail,
                    subject: `Low Stock Digest (${lowStockAlerts.length} items) — Hofherr Meat Co.`,
                    html: `<pre style="font-family:monospace;background:#111;color:#f5f0e8;padding:16px;border-radius:8px;">Morning Low-Stock Digest (${lowStockAlerts.length} items):\n\n${topList}</pre>`,
                    text: `Morning Low-Stock Digest (${lowStockAlerts.length} items):\n\n${topList}`,
                }).catch(() => {});
            }
            if (alertPhone) {
                await sendOrderSms(
                    alertPhone,
                    `Hofherr Meat Co. Morning Stock: ${lowStockAlerts.length} items at/below par (${lowStockAlerts
                        .slice(0, 4)
                        .map(a => `${a.name}: ${a.qty}`)
                        .join(', ')}). Check /admin/inventory — Reply STOP to opt out.`
                ).catch(() => {});
            }
        }

        return NextResponse.json({
            success: true,
            resetCount: resetProducts.length,
            resetProducts,
            lowStockCount: lowStockAlerts.length,
        });
    } catch (err) {
        console.error('[DailyStockReset] Error:', err);
        return NextResponse.json({ error: 'Daily stock reset failed' }, { status: 500 });
    }
}
