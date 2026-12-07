import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { adminClient } from '@/sanity/adminClient';
import {
    DEFAULT_SMS_TEMPLATES,
    SMS_TEMPLATE_DOC_ID,
    buildOrderConfirmedSms,
    buildOrderReadySms,
    getSavedSmsTemplates,
    sendOrderSms,
} from '@/lib/sms';

export async function GET() {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const saved = await getSavedSmsTemplates();
        const apiKey = process.env.BIRD_API_KEY?.trim() || '';
        const workspaceId = process.env.BIRD_WORKSPACE_ID?.trim() || '';
        const channelId = process.env.BIRD_CHANNEL_ID?.trim() || '';
        const fromNumber = process.env.BIRD_FROM_NUMBER?.trim() || '';
        const hasRealChannel = Boolean(channelId && channelId !== '...');
        const hasRealFrom = Boolean(fromNumber && fromNumber !== '...');
        const birdConfigured = apiKey.startsWith('bk_')
            ? Boolean(apiKey && (hasRealFrom || hasRealChannel))
            : Boolean(apiKey && apiKey !== '...' && workspaceId && hasRealChannel);

        return NextResponse.json({
            orderConfirmed: saved.orderConfirmed,
            orderReady: saved.orderReady,
            defaults: DEFAULT_SMS_TEMPLATES,
            birdConfigured,
        });
    } catch (err) {
        console.error('[SMS Templates GET] Error:', err);
        return NextResponse.json({ error: 'Failed to load SMS templates' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const session = await auth();
        if (!session?.user?.isAdmin) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const body = (await req.json()) as {
            action?: 'save' | 'test';
            orderConfirmed?: string;
            orderReady?: string;
            testType?: 'confirmed' | 'ready';
            testPhone?: string;
            template?: string;
        };

        if (body.action === 'test') {
            if (!body.testPhone) {
                return NextResponse.json({ error: 'Enter a phone number to send a test text.' }, { status: 400 });
            }

            const sampleText =
                body.testType === 'ready'
                    ? buildOrderReadySms(
                          {
                              orderNumber: '4F9A2B',
                              customerName: 'Michael',
                              storeId: 'butcher',
                              isPaid: false,
                              depositAmount: 40,
                          },
                          body.template || DEFAULT_SMS_TEMPLATES.orderReady
                      )
                    : buildOrderConfirmedSms(
                          {
                              orderNumber: '4F9A2B',
                              customerName: 'Michael',
                              storeId: 'butcher',
                              pickupTime: 'Today · 2:30 PM',
                              totalFormatted: '$156.92',
                              depositAmount: 40,
                          },
                          body.template || DEFAULT_SMS_TEMPLATES.orderConfirmed
                      );

            const result = await sendOrderSms(body.testPhone, sampleText);
            if (!result.success) {
                return NextResponse.json(
                    { error: result.error || 'Failed to send test SMS' },
                    { status: 400 }
                );
            }

            return NextResponse.json({
                success: true,
                provider: result.provider,
                preview: sampleText,
            });
        }

        const orderConfirmed = (body.orderConfirmed || '').trim();
        const orderReady = (body.orderReady || '').trim();

        if (!orderConfirmed || !orderReady) {
            return NextResponse.json({ error: 'Both SMS templates are required.' }, { status: 400 });
        }

        await adminClient.createOrReplace({
            _id: SMS_TEMPLATE_DOC_ID,
            _type: 'smsTemplates',
            orderConfirmed,
            orderReady,
            updatedAt: new Date().toISOString(),
        });

        return NextResponse.json({
            success: true,
            orderConfirmed,
            orderReady,
        });
    } catch (err) {
        console.error('[SMS Templates POST] Error:', err);
        return NextResponse.json({ error: 'Failed to save SMS templates' }, { status: 500 });
    }
}

