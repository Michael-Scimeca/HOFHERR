import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { getActiveStaffActor, logAdminAudit } from '@/lib/adminAudit';

function csvCell(val: unknown): string {
    const raw = String(val ?? '');
    // Neutralize CSV formula injection (=, +, -, @, tab, CR)
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
    try {
        const session = await auth();

        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        if (!session.user.isAdmin) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        // Full customer directory browsing & CSV exports are restricted to Owner and Manager roles.
        // Cashiers and butchers use the logged single-customer counter lookup (/api/admin/instore-order) instead.
        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        if (actor.role !== 'owner' && actor.role !== 'manager') {
            return NextResponse.json(
                { error: 'Manager or Owner role required to access or export the customer directory.' },
                { status: 403 }
            );
        }

        const { searchParams } = new URL(request.url);
        const format = searchParams.get('format');

        if (format === 'csv') {
            const rows = await adminClient.fetch<
                Array<{
                    name?: string;
                    email?: string;
                    phone?: string;
                    createdAt?: string;
                    favoriteCut?: string;
                    newsletter?: boolean;
                    smsMarketingOptIn?: boolean;
                }>
            >(
                `*[_type == "customer" && !defined(deletedAt)] | order(_createdAt desc) {
                    name,
                    email,
                    phone,
                    "createdAt": _createdAt,
                    favoriteCut,
                    newsletter,
                    smsMarketingOptIn
                }`
            );

            const list = Array.isArray(rows) ? rows : [];
            const header = ['Name', 'Email', 'Phone', 'Joined', 'Favorite Cut', 'Email Opt-In', 'SMS Opt-In'];
            const csvLines = [
                header.join(','),
                ...list.map(r =>
                    [
                        csvCell(r.name || ''),
                        csvCell(r.email || ''),
                        csvCell(r.phone || ''),
                        csvCell(r.createdAt ? r.createdAt.slice(0, 10) : ''),
                        csvCell(r.favoriteCut || ''),
                        csvCell(r.newsletter ? 'Yes' : 'No'),
                        csvCell(r.smsMarketingOptIn ? 'Yes' : 'No'),
                    ].join(',')
                ),
            ];
            const dateStamp = new Date().toISOString().slice(0, 10);

            await logAdminAudit({
                actor,
                action: 'customer_list_exported',
                target: `hofherr-customers-${dateStamp}.csv`,
                details: `Manager/Owner CSV export (${list.length} customer records)`,
            });

            return new NextResponse(csvLines.join('\r\n'), {
                status: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="hofherr-customers-${dateStamp}.csv"`,
                    'Cache-Control': 'no-store',
                },
            });
        }

        const page = parseInt(searchParams.get('page') || '1', 10);
        const limit = parseInt(searchParams.get('limit') || '50', 10);
        const query = searchParams.get('query') || '';

        const start = (page - 1) * limit;
        const end = start + limit - 1;

        // Use parameterized queries to prevent GROQ injection
        const hasQuery = !!query;
        const baseFilter = hasQuery
            ? `*[_type == "customer" && !defined(deletedAt) && (name match $q || email match $q || phone match $q)]`
            : `*[_type == "customer" && !defined(deletedAt)]`;
        const params = hasQuery ? { q: `*${query}*` } : {};

        const [users, total] = await Promise.all([
            adminClient.fetch(
                `${baseFilter} | order(_createdAt desc) [$start..$end] {
                    _id,
                    name,
                    email,
                    phone,
                    "hasPassword": defined(password),
                    "createdAt": _createdAt,
                    address
                }`,
                { ...params, start, end }
            ),
            adminClient.fetch(`count(${baseFilter})`, params),
        ]);

        return NextResponse.json({ users, total });
    } catch (error: unknown) {
        console.error('Customer fetch error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
