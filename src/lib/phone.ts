/**
 * Normalizes any US phone string to its last 10 digits for reliable profile matching
 * across online checkout, walk-in POS orders, and account registration.
 */
export function normalizePhone(raw: unknown): string {
    if (typeof raw !== 'string') return '';
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('1')) {
        return digits.slice(1);
    }
    return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function formatPhoneDisplay(digits: string): string {
    const clean = normalizePhone(digits);
    if (clean.length !== 10) return digits;
    return `(${clean.slice(0, 3)}) ${clean.slice(3, 6)}-${clean.slice(6)}`;
}

/** Progressive US dash formatting while typing or on blur: 847-508-9516 */
export function formatPhoneDashes(raw: string): string {
    const digits = raw.replace(/\D/g, '').replace(/^1(?=\d{10})/, '').slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
}
