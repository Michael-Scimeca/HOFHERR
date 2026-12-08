import { NextResponse } from 'next/server';
import { finalizeCardSale, requireCounterAdmin } from '@/lib/terminal';

/** GET /api/admin/terminal/status?orderId=… polled by the counter screen while the customer taps or dips. */
export async function GET(req: Request) {
    if (!(await requireCounterAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    try {
        const orderId = new URL(req.url).searchParams.get('orderId') ?? '';
        if (!orderId) return NextResponse.json({ error: 'Missing order.' }, { status: 400 });
        return NextResponse.json(await finalizeCardSale(orderId));
    } catch (err) {
        console.error('[Terminal status]', err);
        return NextResponse.json({ state: 'error', message: 'Could not check the payment.' }, { status: 500 });
    }
}
