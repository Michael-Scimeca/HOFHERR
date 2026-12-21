/**
 * SMS marketing consent (TCPA prior express written consent + CTIA / A2P 10DLC
 * opt-in requirements). Marketing texts and order-status texts are different:
 *
 *  • Order-status texts ("your order is weighed and ready") are informational
 *    and only need the number the customer gave for that order.
 *  • Marketing texts need the customer to tick an UNCHECKED box next to the
 *    exact wording below. Log the wording, time and IP with every opt-in.
 *
 * Before sending any marketing text: register the brand + campaign for A2P
 * 10DLC in Twilio, and only send between 9am and 8pm Central.
 */
export const SMS_PROGRAM_NAME = 'Hofherr Meat Co. Text Alerts';
export const SMS_MAX_MESSAGES_PER_MONTH = 4;

/** Show this exact text beside an unchecked checkbox on any SMS signup form. */
export const SMS_MARKETING_CONSENT_TEXT =
    `By checking this box, I agree to receive recurring automated marketing text messages (Italian beef drop ` +
    `alerts, specials, holiday pre-orders and butcher's picks) from Hofherr Meat Co. at the mobile number provided. Consent is not a ` +
    `condition of any purchase. Up to ${SMS_MAX_MESSAGES_PER_MONTH} msgs/month. Msg & data rates may apply. ` +
    `Reply HELP for help, STOP to cancel. See our Terms (hofherrmeatco.com/terms) and Privacy Policy ` +
    `(hofherrmeatco.com/privacy).`;

/** Disclosure for the phone field at checkout (informational order texts only). */
export const SMS_ORDER_UPDATES_DISCLOSURE =
    `We'll text this number about this order only (confirmation, ready-for-pickup and receipt). ` +
    `Msg & data rates may apply. Reply STOP to opt out, HELP for help.`;

export const SMS_WELCOME_MESSAGE =
    `${SMS_PROGRAM_NAME}: You're in! Weekly cut specials, holiday pre-orders & butcher's picks. ` +
    `Up to ${SMS_MAX_MESSAGES_PER_MONTH} msgs/mo. Msg & data rates may apply. Reply HELP for help, STOP to cancel.`;

export const EMAIL_PROGRAM_NAME = 'The Hofherr Weekly Email List';

/**
 * What a subscriber wants to hear about. Stored with the SMS consent record and the email subscriber, so a
 * "the Italian beef is up" text only goes to people who asked for it.
 */
export const ALERT_TOPICS = [
    { id: 'italian-beef', label: 'Italian beef drops at the Depot' },
    { id: 'holiday', label: 'Holiday pre-order openings' },
    { id: 'specials', label: "Weekly specials & butcher's picks" },
    { id: 'delivery', label: 'Local delivery launch' },
] as const;

export type AlertTopicId = (typeof ALERT_TOPICS)[number]['id'];

/** Keeps only known topic ids from a request body. */
export function parseAlertTopics(raw: unknown): AlertTopicId[] {
    if (!Array.isArray(raw)) return [];
    const known = new Set<string>(ALERT_TOPICS.map((t) => t.id));
    return [...new Set(raw.filter((t): t is AlertTopicId => typeof t === 'string' && known.has(t)))];
}

/** Show this exact text beside an unchecked checkbox on any promotional email opt-in. */
export const EMAIL_MARKETING_CONSENT_TEXT =
    `By checking this box, I agree to receive promotional emails (weekly specials, holiday pre-orders ` +
    `and butcher's picks) from Hofherr Meat Co. Consent is not a condition of any purchase. ` +
    `Unsubscribe anytime with one click. See our Privacy Policy (hofherrmeatco.com/privacy).`;
