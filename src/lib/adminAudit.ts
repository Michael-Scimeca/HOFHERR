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
    const salt = process.env.STAFF_PIN_SALT || 'hofherr-staff-pin-v1';
    return createHash('sha256').update(`${salt}:${pin.trim()}`).digest('hex');
}

/** Read the explicitly clocked-in staff operator from the PIN cookie, or null if not clocked in yet. */
export async function getClockedInStaffActor(): Promise<StaffActor | null> {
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
    return null;
}

/** Read the active counter operator from the staff PIN cookie (or fall back to the signed-in admin). */
export async function getActiveStaffActor(fallbackName?: string | null): Promise<StaffActor> {
    const clockedIn = await getClockedInStaffActor();
    if (clockedIn) return clockedIn;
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
