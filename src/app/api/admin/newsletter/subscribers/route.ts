import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';

/**
 * GET /api/admin/newsletter/subscribers
 * People who joined the email list from the website without creating an account.
 * (Account holders who ticked "newsletter" come from the customer list instead.)
 */
export async function GET() {
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (!session.user.isAdmin) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        const subscribers = await adminClient.fetch<
            { _id: string; name?: string; email: string; createdAt?: string }[]
        >(
            `*[_type == "newsletterSubscriber" && defined(email)] | order(subscribedAt desc) [0..999] {
                _id, name, email, "createdAt": coalesce(subscribedAt, _createdAt)
            }`
        );
        return NextResponse.json({ subscribers: subscribers ?? [] });
    } catch (err) {
        console.error('[admin/newsletter/subscribers] Error:', err);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
