import { NextResponse } from 'next/server';
import { auth } from '@/auth';

export const STAFF_PURCHASE_MESSAGE =
    'Staff and admin accounts cannot place online orders. Sign out of the admin console to order as a customer, or ring the sale up on the Walk-In tab.';

/**
 * Online ordering is for customers only. Returns a 403 response when the signed-in session is a staff,
 * employee or admin session, otherwise null. Set ALLOW_STAFF_PURCHASES=true in .env.local to turn the
 * block off for local testing (never set it in production).
 */
export async function staffPurchaseBlocked(): Promise<NextResponse | null> {
    if (process.env.ALLOW_STAFF_PURCHASES === 'true') return null;
    try {
        const session = await auth();
        if (session?.user?.isAdmin) {
            return NextResponse.json({ error: STAFF_PURCHASE_MESSAGE, code: 'staff_purchase_blocked' }, { status: 403 });
        }
    } catch {
        /* no readable session: treat as a guest customer */
    }
    return null;
}
