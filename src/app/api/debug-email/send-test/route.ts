import { NextRequest, NextResponse } from 'next/server';
import { sendEmail } from '@/lib/email';
import { getBaseUrl } from '@/lib/getBaseUrl';
import { buildUnsubscribeUrl } from '@/lib/unsubscribe';
import {
    buildWelcomeEmail,
    buildVerifyEmail,
    buildPasswordResetEmail,
    buildOrderConfirmationEmail,
    buildOrderReadyEmail,
    buildRestockFilledEmail,
    buildNewsletterWelcomeEmail,
} from '@/lib/email-templates';

export const runtime = 'nodejs';

function buildAllSampleTemplates(recipientEmail: string, unsubscribeUrl: string) {
    const orderEmail = buildOrderConfirmationEmail({
        orderNumber: 'A7F3BC21',
        items: [
            { name: 'Bone-In Ribeye', price: '$38.99/lb', qty: 2, note: 'Cut 1.5" thick, extra marbled' },
            { name: 'Baby Back Ribs', price: '$12.99/lb', qty: 2 },
            { name: 'Hofherr Signature Burger Blend', price: '$10.99/lb', qty: 3 },
            { name: 'Fresh Italian Sausage', price: '$9.99/lb', qty: 2 },
        ],
        contact: {
            name: 'Sean Hofherr',
            email: recipientEmail,
            phone: '(847) 555-0100',
            pickup: 'Wed, Nov 25 at 3:00 PM',
        },
        storeId: 'butcher',
        tipAmount: 5,
        baseUrl: 'https://hofherrmeatco.com',
    });

    return {
        welcome: buildWelcomeEmail('Sean Hofherr', recipientEmail, unsubscribeUrl),
        verify: buildVerifyEmail(
            'Sean Hofherr',
            recipientEmail,
            'https://hofherrmeatco.com/verify-email?token=abc123def456',
        ),
        reset: buildPasswordResetEmail(
            recipientEmail,
            `https://hofherrmeatco.com/reset-password?token=reset987xyz&email=${encodeURIComponent(recipientEmail)}`,
        ),
        order: { subject: orderEmail.subject, html: orderEmail.html, text: orderEmail.text },
        ready: buildOrderReadyEmail({
            customerName: 'Sean Hofherr',
            orderNumber: 'A7F3BC21',
            storeId: 'butcher',
            isPaid: false,
            depositAmount: 40,
            items: [
                { name: 'Bone-In Ribeye', qty: 2, price: '$38.99/lb' },
                { name: 'Baby Back Ribs', qty: 2, price: '$12.99/lb' },
                { name: 'Hofherr Signature Burger Blend', qty: 3, price: '$10.99/lb' },
            ],
            baseUrl: 'https://hofherrmeatco.com',
        }),
        restock: buildRestockFilledEmail({
            customerName: 'Sean Hofherr',
            item: '45-Day Dry-Aged Bone-In Ribeye',
            qty: 2,
            store: 'butcher',
            baseUrl: 'https://hofherrmeatco.com',
            unsubscribeUrl,
        }),
        newsletter: buildNewsletterWelcomeEmail(recipientEmail, 'Sean', unsubscribeUrl),
    };
}

export async function POST(req: NextRequest) {
    if (process.env.NODE_ENV !== 'development') {
        const { auth } = await import('@/auth');
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return NextResponse.json({ error: 'Admin access required' }, { status: 401 });
        }
    }

    try {
        const body = (await req.json()) as { to?: string; template?: string };
        const to = (body.to || '').trim();
        if (!to || !to.includes('@')) {
            return NextResponse.json({ error: 'Valid recipient email is required.' }, { status: 400 });
        }

        const unsubscribeUrl = buildUnsubscribeUrl(getBaseUrl(req), to);
        const all = buildAllSampleTemplates(to, unsubscribeUrl);
        const requested = body.template || 'all';
        const keys =
            requested === 'all'
                ? (Object.keys(all) as (keyof typeof all)[])
                : requested in all
                  ? [requested as keyof typeof all]
                  : [];

        if (keys.length === 0) {
            return NextResponse.json({ error: `Unknown template "${requested}"` }, { status: 400 });
        }

        // Stagger requests by 650ms so Resend's 2 req/s limit is respected without sequential await-in-loop
        const results = await Promise.all(
            keys.map(async (key, idx) => {
                if (idx > 0) {
                    await new Promise(resolve => setTimeout(resolve, idx * 650));
                }
                const tpl = all[key];
                const isCommercial = key === 'welcome' || key === 'restock' || key === 'newsletter';
                const res = await sendEmail({
                    to,
                    subject: `[TEST] ${tpl.subject}`,
                    html: tpl.html,
                    text: tpl.text,
                    ...(isCommercial ? { unsubscribeUrl } : {}),
                });
                return {
                    template: key,
                    subject: tpl.subject,
                    ok: res.success,
                    ...(res.error ? { error: res.error } : {}),
                };
            }),
        );

        const sentCount = results.filter(r => r.ok).length;
        return NextResponse.json({
            ok: sentCount === results.length,
            sentCount,
            total: results.length,
            results,
        });
    } catch (err) {
        return NextResponse.json(
            { error: err instanceof Error ? err.message : 'Failed to send test emails' },
            { status: 500 },
        );
    }
}
