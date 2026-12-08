import { NextResponse } from 'next/server';
import { ensureLocation, getStripe, isTestMode, requireCounterAdmin, type CounterStore } from '@/lib/terminal';

/**
 * GET  /api/admin/terminal/readers?store=butcher|depot  → readers registered to that store's Location
 * POST /api/admin/terminal/readers { store, registrationCode?, label?, simulated? }
 *        registrationCode: the code shown on the reader's screen (WisePOS E / S700)
 *        simulated: Stripe TEST MODE only, creates a simulated reader so the flow can be tried without hardware
 */
function storeOf(v: unknown): CounterStore {
    return v === 'depot' ? 'depot' : 'butcher';
}

export async function GET(req: Request) {
    if (!(await requireCounterAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    try {
        const store = storeOf(new URL(req.url).searchParams.get('store'));
        const location = await ensureLocation(store);
        const readers = await getStripe().terminal.readers.list({ location, limit: 20 });
        return NextResponse.json({
            testMode: isTestMode(),
            readers: readers.data.map(r => ({
                id: r.id,
                label: r.label || r.id,
                status: r.status,
                deviceType: r.device_type,
            })),
        });
    } catch (err) {
        console.error('[Terminal readers GET]', err);
        return NextResponse.json({ error: 'Could not load card readers.' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    if (!(await requireCounterAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    try {
        const body = await req.json();
        const store = storeOf(body?.store);
        const location = await ensureLocation(store);
        const label = typeof body?.label === 'string' ? body.label.trim().slice(0, 60) : '';
        const stripe = getStripe();

        const code = body?.simulated && isTestMode() ? 'simulated-wpe' : String(body?.registrationCode ?? '').trim();
        if (!code) return NextResponse.json({ error: 'Enter the registration code shown on the reader.' }, { status: 400 });

        const reader = await stripe.terminal.readers.create({
            registration_code: code,
            location,
            label: label || undefined,
        });
        return NextResponse.json({ ok: true, reader: { id: reader.id, label: reader.label || reader.id } });
    } catch (err) {
        console.error('[Terminal readers POST]', err);
        const message = err instanceof Error ? err.message : 'Could not register the reader.';
        return NextResponse.json({ error: message }, { status: 400 });
    }
}
