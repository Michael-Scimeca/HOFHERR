import { NextResponse } from 'next/server';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import {
    getActiveStaffActor,
    hashStaffPin,
    logAdminAudit,
    STAFF_ACTOR_COOKIE,
    type StaffRole,
} from '@/lib/adminAudit';

const VALID_ROLES = new Set<StaffRole>(['owner', 'manager', 'butcher', 'cashier']);

interface StaffDoc {
    _id: string;
    name: string;
    role: StaffRole;
    store?: string;
    active?: boolean;
    createdAt?: string;
}

interface AuditLogDoc {
    _id: string;
    actorName: string;
    actorRole: StaffRole;
    action: string;
    target: string;
    details?: string;
    createdAt: string;
}

export async function GET() {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    try {
        const [staff, logs, activeActor] = await Promise.all([
            adminClient.fetch<StaffDoc[]>(
                `*[_type == "staffMember"] | order(createdAt asc) { _id, name, role, store, active, createdAt }`
            ),
            adminClient.fetch<AuditLogDoc[]>(
                `*[_type == "adminAuditLog"] | order(createdAt desc) [0...60] { _id, actorName, actorRole, action, target, details, createdAt }`
            ),
            getActiveStaffActor(session.user.name || session.user.email),
        ]);

        return NextResponse.json({
            activeActor,
            staff: Array.isArray(staff) ? staff : [],
            logs: Array.isArray(logs) ? logs : [],
        });
    } catch (err) {
        console.error('[staff-audit GET] Error:', err);
        return NextResponse.json({ error: 'Failed to load staff & audit log' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const session = await auth();
    if (!session?.user?.isAdmin) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    let body: {
        action?: unknown;
        name?: unknown;
        role?: unknown;
        store?: unknown;
        pin?: unknown;
        staffId?: unknown;
    };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }

    const action = typeof body.action === 'string' ? body.action : '';

    if (action === 'create_staff') {
        const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
        const role = typeof body.role === 'string' && VALID_ROLES.has(body.role as StaffRole) ? (body.role as StaffRole) : 'butcher';
        const store = typeof body.store === 'string' ? body.store.trim() : 'all';
        const pin = typeof body.pin === 'string' ? body.pin.replace(/\D/g, '') : '';

        if (!name) {
            return NextResponse.json({ error: 'Staff name is required' }, { status: 400 });
        }
        if (pin.length < 4 || pin.length > 6) {
            return NextResponse.json({ error: 'PIN must be 4 to 6 digits' }, { status: 400 });
        }

        const pinHash = hashStaffPin(pin);
        const existingPin = await adminClient.fetch<{ _id: string } | null>(
            `*[_type == "staffMember" && pinHash == $pinHash][0]{ _id }`,
            { pinHash }
        );
        if (existingPin) {
            return NextResponse.json({ error: 'That PIN is already assigned to another staff member.' }, { status: 409 });
        }

        const created = await adminClient.create({
            _type: 'staffMember',
            name,
            role,
            store,
            pinHash,
            active: true,
            createdAt: new Date().toISOString(),
        });

        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        await logAdminAudit({
            actor,
            action: 'staff_created',
            target: name,
            details: `Added ${name} (${role})`,
        });

        return NextResponse.json({
            success: true,
            staff: {
                _id: created._id,
                name,
                role,
                store,
                active: true,
                createdAt: created.createdAt,
            },
        });
    }

    if (action === 'verify_pin') {
        const pin = typeof body.pin === 'string' ? body.pin.replace(/\D/g, '') : '';
        if (pin.length < 4 || pin.length > 6) {
            return NextResponse.json({ error: 'Enter a 4–6 digit staff PIN' }, { status: 400 });
        }

        const pinHash = hashStaffPin(pin);
        const matched = await adminClient.fetch<StaffDoc | null>(
            `*[_type == "staffMember" && pinHash == $pinHash && active != false][0]{ _id, name, role, store }`,
            { pinHash }
        );
        if (!matched) {
            return NextResponse.json({ error: 'Invalid staff PIN' }, { status: 401 });
        }

        const actor = { name: matched.name, role: matched.role };
        await logAdminAudit({
            actor,
            action: 'staff_pin_switch',
            target: matched.name,
            details: `Clocked in at counter as ${matched.role}`,
        });

        const res = NextResponse.json({ success: true, activeActor: actor });
        res.cookies.set(STAFF_ACTOR_COOKIE, JSON.stringify(actor), {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: 60 * 60 * 12,
        });
        return res;
    }

    if (action === 'delete_staff') {
        const staffId = typeof body.staffId === 'string' ? body.staffId : '';
        if (!staffId) {
            return NextResponse.json({ error: 'staffId required' }, { status: 400 });
        }
        const doc = await adminClient.fetch<StaffDoc | null>(
            `*[_type == "staffMember" && _id == $id][0]{ _id, name, role }`,
            { id: staffId }
        );
        await adminClient.delete(staffId);
        const actor = await getActiveStaffActor(session.user.name || session.user.email);
        await logAdminAudit({
            actor,
            action: 'staff_removed',
            target: doc?.name || staffId,
            details: doc ? `Removed ${doc.name} (${doc.role})` : 'Removed staff member',
        });
        return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
