/**
 * Runs the pickup-balance card failures against the real Stripe sandbox.
 *
 *   npx tsx scripts/test-card-failures.ts              run the checks
 *   npx tsx scripts/test-card-failures.ts --show-fail  also show what a failing check looks like
 *
 * It uses Stripe's published test cards and the same charging code the admin dashboard
 * uses (src/lib/chargeOrderBalance.ts). It refuses to run with live keys, and no real
 * money moves.
 */
import path from 'node:path';
import dotenv from 'dotenv';
import Stripe from 'stripe';
import {
    TEST_CARD_PAYMENT_METHODS,
    chargeOffSession,
    type BalanceResult,
    type TestCardKey,
} from '../src/lib/chargeOrderBalance';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true });

const AMOUNT_CENTS = 4310;

interface Check {
    card: TestCardKey;
    label: string;
    cardNumber: string;
    expected: string;
    /** A check that is wrong on purpose, to show what a failure looks like */
    demo?: boolean;
}

const CHECKS: Check[] = [
    { card: 'success', label: 'Approved card', cardNumber: '4242 4242 4242 4242', expected: 'charged' },
    { card: 'card_declined', label: 'Declined card', cardNumber: '4000 0000 0000 0002', expected: 'card_declined' },
    { card: 'insufficient_funds', label: 'Insufficient funds', cardNumber: '4000 0000 0000 9995', expected: 'insufficient_funds' },
    { card: 'expired_card', label: 'Expired card', cardNumber: '4000 0000 0000 0069', expected: 'expired_card' },
    { card: 'authentication_required', label: 'Needs 3D Secure', cardNumber: '4000 0025 0000 3155', expected: 'authentication_required' },
];

// Wrong on purpose: a declined card can never come back "charged"
const DEMO_FAIL: Check = {
    card: 'card_declined',
    label: 'DEMO (wrong on purpose)',
    cardNumber: '4000 0000 0000 0002',
    expected: 'charged',
    demo: true,
};

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const row = (name: string, value: string) => console.log(`    ${name.padEnd(14)}${value}`);

function describeResult(result: BalanceResult): string {
    return result.outcome === 'failed' ? result.failure.kind : result.outcome;
}

async function main() {
    const key = process.env.STRIPE_SECRET_KEY ?? '';
    if (!/^(sk|rk)_test_/.test(key)) {
        console.error('Stopped: STRIPE_SECRET_KEY in .env.local is missing or is not a sandbox (test) key.');
        process.exit(1);
    }
    const stripe = new Stripe(key);
    const runId = Date.now().toString(36);
    const showFail = process.argv.includes('--show-fail');
    const checks = showFail ? [...CHECKS, DEMO_FAIL] : CHECKS;
    const failures: { check: Check; got: string; result: BalanceResult }[] = [];

    console.log('\nPickup balance: card failure checks (Stripe sandbox)');

    for (const [index, check] of checks.entries()) {
        const result = await chargeOffSession(stripe, {
            amountCents: AMOUNT_CENTS,
            paymentMethod: TEST_CARD_PAYMENT_METHODS[check.card],
            description: `Card failure check: ${check.card}`,
            metadata: { kind: 'card_failure_check', run: runId },
            idempotencyKey: `card-failure-check-${runId}-${index}-${check.card}`,
        });
        const got = describeResult(result);
        const pass = got === check.expected;
        if (!pass) failures.push({ check, got, result });

        console.log(`\n${pass ? 'PASS' : 'FAIL'}  ${check.label}`);
        console.log('  Inputs');
        row('card number', check.cardNumber);
        row('Stripe card', TEST_CARD_PAYMENT_METHODS[check.card]);
        row('amount', money(AMOUNT_CENTS));
        row('charge type', 'saved card, customer not present');
        console.log('  Result');
        row('expected', check.expected);
        row('got', got);
        if (result.outcome === 'charged') {
            row('payment id', result.paymentIntentId);
        }
        if (result.outcome === 'failed') {
            row('Stripe code', result.failure.code ?? '(none)');
            row('decline code', result.failure.declineCode ?? '(none)');
            if (result.paymentIntentId) row('payment id', result.paymentIntentId);
            row('staff sees', result.failure.staffMessage);
        }
    }

    const real = failures.filter(f => !f.check.demo);
    const realCount = checks.filter(c => !c.demo).length;

    console.log('\n────────────────────────────────────────');
    if (failures.length > 0) {
        console.log('WHAT FAILED\n');
        for (const { check, got } of failures) {
            console.log(`  ${check.label}`);
            row('input', `card ${check.cardNumber}, ${money(AMOUNT_CENTS)}`);
            row('expected', check.expected);
            row('got', got);
            row('meaning', check.demo
                ? 'Nothing is broken. This check expects the wrong answer so you can see a failure.'
                : 'The site would show staff the wrong result for this card.');
            console.log('');
        }
    }
    console.log(`${realCount - real.length} of ${realCount} checks passed${real.length ? `, ${real.length} FAILED` : ''}.`);
    if (showFail) console.log('(The DEMO check is not counted.)');
    console.log('');
    process.exit(real.length === 0 ? 0 : 1);
}

main().catch(err => {
    console.error('Could not run the checks:', err instanceof Error ? err.message : err);
    process.exit(1);
});
