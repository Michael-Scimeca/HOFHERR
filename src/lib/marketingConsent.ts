import { adminClient } from '@/sanity/adminClient';
import { normalizePhone } from '@/lib/phone';
import { normalizeEmail, subscriberDocId, suppressionDocId } from '@/lib/unsubscribe';
import {
    EMAIL_MARKETING_CONSENT_TEXT,
    EMAIL_PROGRAM_NAME,
    SMS_MARKETING_CONSENT_TEXT,
    SMS_PROGRAM_NAME,
} from '@/lib/smsConsent';

export interface RecordMarketingOptInParams {
    email?: string;
    phone?: string;
    name?: string;
    smsOptIn?: boolean;
    emailOptIn?: boolean;
    source: string;
    ip?: string;
    recordedBy?: string;
}

/**
 * Records explicit, unchecked-box marketing consent proof (timestamp, exact wording shown,
 * source, and optional IP / staff actor) for SMS and/or Email marketing lists.
 *
 * Never called for transactional order numbers unless the customer explicitly checked
 * the separate marketing opt-in box.
 */
export async function recordMarketingOptIn(params: RecordMarketingOptInParams): Promise<{
    smsRecorded: boolean;
    emailRecorded: boolean;
}> {
    const nowIso = new Date().toISOString();
    const cleanName = typeof params.name === 'string' ? params.name.trim().slice(0, 80) : undefined;
    const tasks: Promise<unknown>[] = [];
    let smsRecorded = false;
    let emailRecorded = false;

    if (params.smsOptIn === true && params.phone) {
        const digits = normalizePhone(params.phone);
        if (digits.length === 10) {
            const e164 = `+1${digits}`;
            smsRecorded = true;
            tasks.push(
                adminClient.create({
                    _type: 'smsConsent',
                    phone: e164,
                    phoneNormalized: digits,
                    ...(cleanName ? { name: cleanName } : {}),
                    program: SMS_PROGRAM_NAME,
                    consentText: SMS_MARKETING_CONSENT_TEXT,
                    consentedAt: nowIso,
                    source: params.source,
                    ...(params.ip ? { ip: params.ip } : {}),
                    ...(params.recordedBy ? { recordedBy: params.recordedBy } : {}),
                })
            );
        }
    }

    if (params.emailOptIn === true && params.email && params.email.includes('@')) {
        const cleanEmail = normalizeEmail(params.email);
        emailRecorded = true;
        tasks.push(
            adminClient.createOrReplace({
                _id: subscriberDocId(cleanEmail),
                _type: 'newsletterSubscriber',
                email: cleanEmail,
                ...(cleanName ? { name: cleanName } : {}),
                program: EMAIL_PROGRAM_NAME,
                subscribedAt: nowIso,
                consentedAt: nowIso,
                consentText: EMAIL_MARKETING_CONSENT_TEXT,
                source: params.source,
                ...(params.ip ? { ip: params.ip } : {}),
                ...(params.recordedBy ? { recordedBy: params.recordedBy } : {}),
            }),
            adminClient.delete(suppressionDocId(cleanEmail)).catch(() => undefined)
        );
    }

    if (tasks.length > 0) {
        await Promise.allSettled(tasks);
    }

    return { smsRecorded, emailRecorded };
}
