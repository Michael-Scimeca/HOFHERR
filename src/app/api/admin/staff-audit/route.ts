import { after, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { adminClient } from '@/sanity/adminClient';
import { auth } from '@/auth';
import { isGodModeActive } from '@/lib/godMode';
import {
    createStaffInviteToken,
    getActiveStaffActor,
    getClockedInStaffActor,
    hashStaffPin,
    staffPinHashCandidates,
    logAdminAudit,
    STAFF_ACTOR_COOKIE,
    type StaffRole,
} from '@/lib/adminAudit';
import { getBaseUrl } from '@/lib/getBaseUrl';
import { clearPinFailures, lockedResponseBody, pinLockMinutesLeft, recordPinFailure } from '@/lib/pinThrottle';

const VALID_ROLES = new Set<StaffRole>(['owner', 'manager', 'butcher', 'cashier']);

interface StaffDoc {
    _id: string;
    name: string;
    username?: string;
    role: StaffRole;
    store?: string;
    active?: boolean;
    photoUrl?: string;
    createdAt?: string;
}

interface ActiveStaffAuthRow extends StaffDoc {
    pinHash?: string;
}

// Short 60s server-side cache of active staff PIN hashes so tapping the 4th PIN digit unlocks
// in ~15ms instead of waiting on a remote Sanity roundtrip every single shift/unlock.
const STAFF_CACHE_TTL_MS = 60 * 1000;
let cachedActiveStaff: { rows: ActiveStaffAuthRow[]; fetchedAt: number } | null = null;

async function getActiveStaffForPinLookup(): Promise<ActiveStaffAuthRow[]> {
    const now = Date.now();
    if (cachedActiveStaff && now - cachedActiveStaff.fetchedAt < STAFF_CACHE_TTL_MS) {
        return cachedActiveStaff.rows;
    }
    const rows = await adminClient.fetch<ActiveStaffAuthRow[]>(
        `*[_type == "staffMember" && active != false]{ _id, name, username, role, store, photoUrl, pinHash }`
    );
    const list = Array.isArray(rows) ? rows : [];
    cachedActiveStaff = { rows: list, fetchedAt: now };
    return list;
}

function invalidateActiveStaffCache() {
    cachedActiveStaff = null;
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
        const [staff, logs, completedOrders, activeActor] = await Promise.all([
            adminClient.fetch<StaffDoc[]>(
                `*[_type == "staffMember"] | order(createdAt asc) { _id, name, username, role, store, active, photoUrl, createdAt }`
            ),
            adminClient.fetch<AuditLogDoc[]>(
                `*[_type == "adminAuditLog"] | order(createdAt desc) [0...60] { _id, actorName, actorRole, action, target, details, createdAt }`
            ),
            adminClient.fetch<
                {
                    _id: string;
                    orderNumber?: string;
                    total?: number;
                    weighedData?: { finalTotal?: number };
                    metadata?: {
                        customer_name?: string;
                        store_id?: string;
                        completed_by?: string;
                        completed_at?: string;
                    };
                    customer?: { name?: string };
                }[]
            >(
                `*[_type == "order" && status == "completed"] | order(coalesce(metadata.completed_at, createdAt) desc) [0...40] {
                    _id,
                    orderNumber,
                    total,
                    weighedData { finalTotal },
                    metadata { customer_name, store_id, completed_by, completed_at },
                    customer->{ name }
                }`
            ),
            getActiveStaffActor(session?.user?.name || session?.user?.email),
        ]);

        return NextResponse.json({
            activeActor,
            staff: Array.isArray(staff) ? staff : [],
            logs: Array.isArray(logs) ? logs : [],
            completedOrders: Array.isArray(completedOrders) ? completedOrders : [],
        });
    } catch (err) {
        console.error('[staff-audit GET] Error:', err);
        return NextResponse.json({ error: 'Failed to load staff & audit log' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const [session, cookieStore] = await Promise.all([auth(), cookies()]);
    const requestHost = req.headers.get('x-forwarded-host') || req.headers.get('host');
    const isDevGodBypass = isGodModeActive(requestHost, cookieStore.get('hofherr_god_mode')?.value);

    if (!session?.user?.isAdmin && !isDevGodBypass) {
        return NextResponse.json(
            { error: 'Admin session required — please sign in at /admin/login first.' },
            { status: 403 }
        );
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

    // Lightweight pre-warm fired when StaffPinLockScreen mounts so the 4th digit unlocks instantaneously
    if (action === 'warmup') {
        await Promise.all([pinLockMinutesLeft(req), getActiveStaffForPinLookup()]);
        return NextResponse.json({ ok: true });
    }

    if (action === 'create_staff') {
        const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
        const rawUsername = typeof (body as { username?: unknown }).username === 'string'
            ? String((body as { username?: unknown }).username)
            : name.split(/\s+/)[0] || '';
        const username = rawUsername
            .toLowerCase()
            .replace(/[^a-z0-9._-]/g, '')
            .slice(0, 32);
        const role = typeof body.role === 'string' && VALID_ROLES.has(body.role as StaffRole) ? (body.role as StaffRole) : 'butcher';
        const store = typeof body.store === 'string' ? body.store.trim() : 'all';
        const pin = typeof body.pin === 'string' ? body.pin.replace(/\D/g, '') : '';

        if (!name || !username) {
            return NextResponse.json({ error: 'Staff name and username are required' }, { status: 400 });
        }
        if (pin.length < 4 || pin.length > 6) {
            return NextResponse.json({ error: 'PIN must be 4 to 6 digits' }, { status: 400 });
        }

        const pinHash = hashStaffPin(pin);
        const pinHashes = staffPinHashCandidates(pin);
        const [existingPin, existingUser] = await Promise.all([
            adminClient.fetch<{ _id: string } | null>(
                `*[_type == "staffMember" && pinHash in $pinHashes][0]{ _id }`,
                { pinHashes }
            ),
            adminClient.fetch<{ _id: string } | null>(
                `*[_type == "staffMember" && lower(username) == $username][0]{ _id }`,
                { username }
            ),
        ]);
        if (existingUser) {
            return NextResponse.json({ error: `Username "@${username}" is already taken.` }, { status: 409 });
        }
        if (existingPin) {
            return NextResponse.json({ error: 'That PIN is already assigned to another staff member.' }, { status: 409 });
        }

        const created = await adminClient.create({
            _type: 'staffMember',
            name,
            username,
            role,
            store,
            pinHash,
            active: true,
            createdAt: new Date().toISOString(),
        });
        invalidateActiveStaffCache();

        const actor = await getActiveStaffActor(session?.user?.name || session?.user?.email);
        await logAdminAudit({
            actor,
            action: 'staff_created',
            target: `${name} (@${username})`,
            details: `Added @${username} (${role})`,
        });

        return NextResponse.json({
            success: true,
            staff: {
                _id: created._id,
                name,
                username,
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

        // Fast cached lock check + cached staff lookup (~15ms when warm!)
        const masterPin = (process.env.MASTER_STAFF_PIN || '').replace(/\D/g, '');
        const pinHashes = staffPinHashCandidates(pin);
        const pinHashSet = new Set(pinHashes);
        const [lockedFor, staffRows] = await Promise.all([
            pinLockMinutesLeft(req),
            getActiveStaffForPinLookup(),
        ]);
        if (lockedFor > 0) {
            return NextResponse.json(lockedResponseBody(lockedFor), { status: 429 });
        }
        const matched = staffRows.find(s => Boolean(s.pinHash && pinHashSet.has(s.pinHash))) ?? null;
        const actor: { name: string; role: StaffRole } | null = matched
            ? { name: matched.name, role: matched.role }
            : masterPin.length >= 4 && pin === masterPin
              ? { name: 'Master Owner', role: 'owner' }
              : null;

        if (!actor) {
            await recordPinFailure(req);
            return NextResponse.json({ error: 'Invalid staff PIN' }, { status: 401 });
        }

        // Non-blocking post-unlock housekeeping (runs reliably after HTTP response is sent)
        after(async () => {
            const tasks: Promise<unknown>[] = [
                clearPinFailures(req),
                logAdminAudit({
                    actor,
                    action: 'staff_pin_switch',
                    target: actor.name,
                    details: `Clocked in at counter as ${actor.role}`,
                }),
            ];
            if (matched && matched.pinHash !== pinHashes[0]) {
                tasks.push(
                    adminClient.patch(matched._id).set({ pinHash: pinHashes[0] }).commit().catch(() => {})
                );
            }
            await Promise.allSettled(tasks);
        });

        const photoUrl = matched?.photoUrl || (matched && /\bsean\b/i.test(matched.name) ? '/assets/sean-avatar.jpg' : undefined);
        const res = NextResponse.json({ success: true, activeActor: { ...actor, ...(photoUrl ? { photoUrl } : {}) } });
        res.cookies.set(STAFF_ACTOR_COOKIE, JSON.stringify(actor), {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: 60 * 60 * 12,
        });
        return res;
    }

    if (action === 'create_invite_link') {
        const actor = await getActiveStaffActor(session?.user?.name || session?.user?.email);
        if (actor.role !== 'owner' && actor.role !== 'manager') {
            return NextResponse.json(
                { error: 'Owner or Manager role required to generate an employee sign-up link.' },
                { status: 403 }
            );
        }
        const token = createStaffInviteToken(`${actor.name} (${actor.role})`);
        const url = `${getBaseUrl()}/admin/signup?invite=${encodeURIComponent(token)}`;
        return NextResponse.json({ success: true, url });
    }

    if (action === 'lock_register') {
        const res = NextResponse.json({ success: true });
        res.cookies.set(STAFF_ACTOR_COOKIE, '', {
            httpOnly: true,
            sameSite: 'lax',
            secure: process.env.NODE_ENV === 'production',
            path: '/',
            maxAge: 0,
        });
        return res;
    }

    if (action === 'manual_weight_override') {
        const pin = typeof body.pin === 'string' ? body.pin.replace(/\D/g, '') : '';
        const reason = typeof (body as { reason?: unknown }).reason === 'string'
            ? String((body as { reason?: unknown }).reason).trim().slice(0, 200)
            : '';
        const orderNumber = typeof (body as { orderNumber?: unknown }).orderNumber === 'string'
            ? String((body as { orderNumber?: unknown }).orderNumber).trim().slice(0, 40)
            : '';

        if (!reason) {
            return NextResponse.json({ error: 'A reason is required for manual weight entry.' }, { status: 400 });
        }

        // If already clocked in via the Staff PIN lock screen, no second PIN is needed
        const clockedIn = await getClockedInStaffActor();
        let actor = clockedIn ?? (await getActiveStaffActor(session?.user?.name || session?.user?.email));
        if (!clockedIn) {
            const staffCount = await adminClient.fetch<number>(
                `count(*[_type == "staffMember" && active != false])`
            );
            if (staffCount > 0) {
                if (pin.length < 4 || pin.length > 6) {
                    return NextResponse.json(
                        { error: 'Enter your 4–6 digit staff PIN to unlock manual weight entry.' },
                        { status: 400 }
                    );
                }
                const lockedFor = await pinLockMinutesLeft(req);
                if (lockedFor > 0) {
                    return NextResponse.json(lockedResponseBody(lockedFor), { status: 429 });
                }
                const pinHashes = staffPinHashCandidates(pin);
                const matched = await adminClient.fetch<(StaffDoc & { pinHash?: string }) | null>(
                    `*[_type == "staffMember" && pinHash in $pinHashes && active != false][0]{ _id, name, role, pinHash }`,
                    { pinHashes }
                );
                if (matched && matched.pinHash !== pinHashes[0]) {
                    adminClient.patch(matched._id).set({ pinHash: pinHashes[0] }).commit().catch(() => {});
                }
                if (!matched) {
                    await recordPinFailure(req);
                    return NextResponse.json({ error: 'Invalid staff PIN.' }, { status: 401 });
                }
                await clearPinFailures(req);
                actor = { name: matched.name, role: matched.role };
            }
        }

        await logAdminAudit({
            actor,
            action: 'manual_weight_override',
            target: orderNumber ? `Order #${orderNumber}` : 'Counter Scale',
            details: `Manual weight unlocked — Reason: ${reason}`,
        });

        return NextResponse.json({
            success: true,
            actor,
            reason,
        });
    }

    if (action === 'log_closeout') {
        const summary =
            typeof (body as { summary?: unknown }).summary === 'string'
                ? String((body as { summary?: unknown }).summary).trim().slice(0, 400)
                : '';
        const storeLabel = typeof body.store === 'string' ? body.store : 'all';
        const actor = await getActiveStaffActor(session?.user?.name || session?.user?.email);
        await logAdminAudit({
            actor,
            action: 'closeout_logged',
            target: `Close-Out (${storeLabel})`,
            details: summary || 'End-of-day close-out logged',
        });
        return NextResponse.json({ success: true });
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
        invalidateActiveStaffCache();
        const actor = await getActiveStaffActor(session?.user?.name || session?.user?.email);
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
