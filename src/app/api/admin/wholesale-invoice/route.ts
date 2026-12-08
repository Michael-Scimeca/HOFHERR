import Stripe from 'stripe';
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

/**
 * POST /api/admin/wholesale-invoice
 * Admin endpoint to create & email a real Stripe Net-15 / Net-30 invoice (ACH or Card)
 * to a wholesale / house account customer and record it in Sanity.
 */
export async function POST(req: Request) {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!stripeKey) {
        return NextResponse.json({ error: 'Stripe is not configured on this server.' }, { status: 503 });
    }

    try {
        const body = await req.json();
        const businessName = typeof body?.businessName === 'string' ? body.businessName.trim().slice(0, 120) : '';
        const email = typeof body?.email === 'string' ? body.email.trim() : '';
        const daysUntilDue = body?.daysUntilDue === 30 ? 30 : 15;
        const memo = typeof body?.memo === 'string' ? body.memo.trim().slice(0, 300) : '';
        const lines = Array.isArray(body?.lines)
            ? (body.lines as { description?: string; amountDollars?: number }[])
            : [];

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || lines.length === 0) {
            return NextResponse.json({ error: 'Valid recipient email and at least one invoice line are required.' }, { status: 400 });
        }

        const validLines = lines
            .slice(0, 30)
            .map((line) => ({
                amount: Math.round((Number(line.amountDollars) || 0) * 100),
                description: (line.description || 'Wholesale Meat Order').slice(0, 200),
            }))
            .filter((l) => l.amount > 0);

        const totalCents = validLines.reduce((sum, l) => sum + l.amount, 0);
        if (totalCents <= 0) {
            return NextResponse.json({ error: 'Invoice total must be greater than $0.00.' }, { status: 400 });
        }

        const stripe = new Stripe(stripeKey);
        const customer = await stripe.customers.create({
            name: businessName || email,
            email,
            metadata: { account_type: 'wholesale_house_account' },
        });

        await Promise.all(
            validLines.map((line) =>
                stripe.invoiceItems.create({
                    customer: customer.id,
                    amount: line.amount,
                    currency: 'usd',
                    description: line.description,
                }),
            ),
        );

        const invoice = await stripe.invoices.create({
            customer: customer.id,
            collection_method: 'send_invoice',
            days_until_due: daysUntilDue,
            description: memo || `Hofherr Meat Co. Wholesale Invoice — Net ${daysUntilDue}`,
            auto_advance: true,
        });

        const finalized = await stripe.invoices.finalizeInvoice(invoice.id);
        await stripe.invoices.sendInvoice(finalized.id);

        await adminClient.create({
            _type: 'wholesaleInvoice',
            stripeInvoiceId: finalized.id,
            hostedInvoiceUrl: finalized.hosted_invoice_url || '',
            businessName: businessName || email,
            email,
            totalCents,
            daysUntilDue,
            status: finalized.status || 'open',
            createdAt: new Date().toISOString(),
        });

        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        await logAdminAudit({
            actor,
            action: 'wholesale_invoice_sent',
            target: businessName || email,
            details: `Sent Stripe Net-${daysUntilDue} invoice for $${(totalCents / 100).toFixed(2)} (${finalized.id})`,
        });

        return NextResponse.json({
            success: true,
            invoiceId: finalized.id,
            hostedInvoiceUrl: finalized.hosted_invoice_url,
            totalDollars: totalCents / 100,
        });
    } catch (err) {
        console.error('[Wholesale Invoice] Error:', err);
        return NextResponse.json({ error: 'Failed to create wholesale invoice.' }, { status: 500 });
    }
}
