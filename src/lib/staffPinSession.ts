export interface StaffPinOperator {
    name: string;
    role: string;
    /** Face photo shown in the navbar while this person is clocked in. */
    photoUrl?: string;
}

interface StoredPinSession {
    actor: StaffPinOperator;
    lastActivityAt: number;
}

const STORAGE_KEY = 'hofherr_staff_pin_session_v1';
const CHANGE_EVENT = 'hofherr:staff-pin-session-change';
export const STAFF_PIN_IDLE_LOCK_MS = 10 * 60 * 1000; // 10 minutes sliding idle timeout

let cachedRaw: string | null = null;
let cachedActor: StaffPinOperator | null = null;
let lastTouchMs = 0;

function notifyListeners() {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(CHANGE_EVENT));
    }
}

export function subscribeStaffPinSession(callback: () => void): () => void {
    if (typeof window === 'undefined') return () => undefined;
    window.addEventListener(CHANGE_EVENT, callback);
    window.addEventListener('storage', callback);
    return () => {
        window.removeEventListener(CHANGE_EVENT, callback);
        window.removeEventListener('storage', callback);
    };
}

export function getServerStaffPinSnapshot(): StaffPinOperator | null {
    return null;
}

export function getClientStaffPinSnapshot(): StaffPinOperator | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.sessionStorage.getItem(STORAGE_KEY);
        if (!raw) {
            cachedRaw = null;
            cachedActor = null;
            return null;
        }
        const parsed = JSON.parse(raw) as StoredPinSession;
        if (!parsed?.actor?.name || !parsed?.lastActivityAt) {
            window.sessionStorage.removeItem(STORAGE_KEY);
            cachedRaw = null;
            cachedActor = null;
            return null;
        }
        if (Date.now() - parsed.lastActivityAt >= STAFF_PIN_IDLE_LOCK_MS) {
            window.sessionStorage.removeItem(STORAGE_KEY);
            cachedRaw = null;
            cachedActor = null;
            return null;
        }
        if (raw === cachedRaw && cachedActor) {
            return cachedActor;
        }
        cachedRaw = raw;
        cachedActor = parsed.actor;
        return cachedActor;
    } catch {
        return null;
    }
}

export function saveStaffPinSession(actor: StaffPinOperator): void {
    if (typeof window === 'undefined') return;
    try {
        const payload: StoredPinSession = { actor, lastActivityAt: Date.now() };
        const raw = JSON.stringify(payload);
        window.sessionStorage.setItem(STORAGE_KEY, raw);
        cachedRaw = raw;
        cachedActor = actor;
        lastTouchMs = payload.lastActivityAt;
        notifyListeners();
    } catch {
        // ignore storage errors
    }
}

export function touchStaffPinActivity(): void {
    if (typeof window === 'undefined') return;
    const now = Date.now();
    if (now - lastTouchMs < 15_000) return; // throttle writes to once per 15s
    try {
        const raw = window.sessionStorage.getItem(STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as StoredPinSession;
        if (!parsed?.actor?.name) return;
        if (now - parsed.lastActivityAt >= STAFF_PIN_IDLE_LOCK_MS) {
            clearStaffPinSession();
            return;
        }
        const updated: StoredPinSession = { actor: parsed.actor, lastActivityAt: now };
        const nextRaw = JSON.stringify(updated);
        window.sessionStorage.setItem(STORAGE_KEY, nextRaw);
        cachedRaw = nextRaw;
        cachedActor = parsed.actor;
        lastTouchMs = now;
    } catch {
        // ignore storage errors
    }
}

export function isStaffPinIdleExpired(): boolean {
    if (typeof window === 'undefined') return false;
    try {
        const raw = window.sessionStorage.getItem(STORAGE_KEY);
        if (!raw) return true;
        const parsed = JSON.parse(raw) as StoredPinSession;
        return !parsed?.lastActivityAt || Date.now() - parsed.lastActivityAt >= STAFF_PIN_IDLE_LOCK_MS;
    } catch {
        return true;
    }
}

export function clearStaffPinSession(): void {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.removeItem(STORAGE_KEY);
        cachedRaw = null;
        cachedActor = null;
        notifyListeners();
    } catch {
        // ignore storage errors
    }
}

