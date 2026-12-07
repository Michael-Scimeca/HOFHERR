import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { adminClient } from '@/sanity/adminClient';

export type StaffRole = 'owner' | 'manager' | 'butcher' | 'cashier';

export interface StaffActor {
    name: string;
    role: StaffRole;
}

export const STAFF_ACTOR_COOKIE = 'hofherr_staff_actor';

export function hashStaffPin(pin: string): string {
    const salt = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'hofherr-staff-pin-salt';
    return createHash('sha256').update(`${salt}:${pin.trim()}`).digest('hex');
}

/** Read the active counter operator from the staff PIN cookie (or fall back to the signed-in admin). */
export async function getActiveStaffActor(fallbackName?: string | null): Promise<StaffActor> {
    try {
        const cookieStore = await cookies();
        const raw = cookieStore.get(STAFF_ACTOR_COOKIE)?.value;
        if (raw) {
            const parsed = JSON.parse(raw) as { name?: string; role?: StaffRole };
            if (parsed.name && parsed.role) {
                return { name: parsed.name, role: parsed.role };
            }
        }
    } catch {
        // ignore malformed cookie
    }
    return { name: fallbackName || 'Admin', role: 'owner' };
}

/** Write an immutable audit entry to Sanity (`_type: "adminAuditLog"`). Never throws. */
export async function logAdminAudit(params: {
    actor: StaffActor;
    action: string;
    target: string;
    details?: string;
}): Promise<void> {
    try {
        await adminClient.create({
            _type: 'adminAuditLog',
            actorName: params.actor.name,
            actorRole: params.actor.role,
            action: params.action,
            target: params.target,
            details: params.details || '',
            createdAt: new Date().toISOString(),
        });
    } catch (err) {
        console.error('[adminAudit] Failed to record audit entry:', err);
    }
}
