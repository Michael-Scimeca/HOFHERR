'use client';

import { useState, type FormEvent } from 'react';
import type { Stripe, Appearance } from '@stripe/stripe-js';
import { Elements, ExpressCheckoutElement, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import styles from './checkout.module.css';

interface StripePaymentElementBoxProps {
    stripePromise: Promise<Stripe | null>;
    clientSecret: string;
    intentType: 'payment' | 'setup';
    depositAmount: number;
    estimatedTotalFormatted: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
    onBack: () => void;
}

const HOFHERR_STRIPE_APPEARANCE: Appearance = {
    theme: 'night',
    variables: {
        colorPrimary: '#cc0e1d',
        colorBackground: '#141416',
        colorText: '#f5f0e8',
        colorTextSecondary: '#a3a3a3',
        colorTextPlaceholder: '#66625c',
        colorDanger: '#f87171',
        borderRadius: '8px',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        spacingUnit: '4px',
    },
    rules: {
        '.Input': {
            backgroundColor: '#141416',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: 'none',
        },
        '.Input:focus': {
            border: '1px solid #b8985a',
            boxShadow: '0 0 0 2px rgba(184, 152, 90, 0.22)',
        },
        '.Tab': {
            backgroundColor: '#111113',
            border: '1px solid rgba(255, 255, 255, 0.12)',
        },
        '.Tab--selected': {
            backgroundColor: '#1a1514',
            border: '1px solid #b8985a',
            color: '#f5f0e8',
        },
        '.Label': {
            color: '#b8b2a8',
            fontWeight: '600',
            fontSize: '12px',
            textTransform: 'uppercase',
            letterSpacing: '0.06em',
        },
    },
};

function InnerPaymentForm({
    intentType,
    depositAmount,
    estimatedTotalFormatted,
    customerName,
    customerEmail,
    customerPhone,
}: {
    intentType: 'payment' | 'setup';
    depositAmount: number;
    estimatedTotalFormatted: string;
    customerName?: string;
    customerEmail?: string;
    customerPhone?: string;
}) {
    const stripe = useStripe();
    const elements = useElements();
    const [submitting, setSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [expressAvailable, setExpressAvailable] = useState(false);

    const confirmWithStripe = async () => {
        if (!stripe || !elements || submitting) return;
        setSubmitting(true);
        setErrorMessage(null);

        const returnUrl = `${window.location.origin}/order/success`;

        try {
            const result =
                intentType === 'payment'
                    ? await stripe.confirmPayment({
                          elements,
                          confirmParams: { return_url: returnUrl },
                      })
                    : await stripe.confirmSetup({
                          elements,
                          confirmParams: { return_url: returnUrl },
                      });

            if (result.error) {
                setErrorMessage(result.error.message || 'Your card could not be processed. Please check your details.');
            }
        } catch (err) {
            setErrorMessage(err instanceof Error ? err.message : 'Your card could not be processed.');
        } finally {
            setSubmitting(false);
        }
    };

    const handlePaySubmit = async (e: FormEvent) => {
        e.preventDefault();
        await confirmWithStripe();
    };

    const isUpfrontDeposit = intentType === 'payment' && depositAmount > 0;
    const buttonLabel = isUpfrontDeposit
        ? `Pay $${depositAmount.toFixed(2)} Order Deposit`
        : intentType === 'payment'
          ? 'Authorize Temporary Card Hold'
          : 'Save Card & Reserve Order ($0 Reserved Today)';

    const normalizedPhone = (() => {
        const digits = (customerPhone || '').replace(/\D/g, '');
        if (digits.length === 10) return `+1${digits}`;
        if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
        return customerPhone || undefined;
    })();

    return (
        <form onSubmit={handlePaySubmit} className={styles.paymentElementForm}>
            <div className={styles.paymentElementSummary}>
                <div>
                    <div className={styles.paymentElementTitle}>
                        {isUpfrontDeposit
                            ? `Order Deposit (Applied to Your Order) — $${depositAmount.toFixed(2)}`
                            : intentType === 'payment'
                              ? 'Temporary Card Authorization Hold'
                              : 'Card Saved on File — $0.00 Reserved Today'}
                    </div>
                    <p className={styles.paymentElementDesc}>
                        {isUpfrontDeposit
                            ? `100% applied toward your pickup ticket (est. ${estimatedTotalFormatted}). Remaining balance charged after weighing.`
                            : intentType === 'payment'
                              ? `Places a temporary authorization hold up to your capped max total (reduces available credit until released). Only the exact scale-weighed total (est. ${estimatedTotalFormatted}) is charged at pickup; your bank may take 3–7 business days to release any unused hold.`
                              : `No funds are held today. Your card is securely saved with Stripe and charged the exact scale-weighed total (est. ${estimatedTotalFormatted}) at pickup.`}
                    </p>
                </div>
            </div>

            <div className={expressAvailable ? styles.expressWrap : styles.expressWrapHidden}>
                {expressAvailable && <span className={styles.expressLabel}>Express Checkout · Apple Pay &amp; Google Pay</span>}
                <ExpressCheckoutElement
                    options={{
                        buttonType: {
                            applePay: 'order',
                            googlePay: 'order',
                        },
                        buttonTheme: {
                            applePay: 'white-outline',
                            googlePay: 'white',
                        },
                        wallets: {
                            applePay: 'auto',
                            googlePay: 'auto',
                        },
                    }}
                    onReady={({ availablePaymentMethods }) => {
                        setExpressAvailable(Boolean(availablePaymentMethods));
                    }}
                    onConfirm={async () => {
                        await confirmWithStripe();
                    }}
                />
            </div>

            {expressAvailable && <div className={styles.expressDivider}>Or pay with card</div>}

            <PaymentElement
                options={{
                    layout: 'tabs',
                    defaultValues: {
                        billingDetails: {
                            name: customerName || undefined,
                            email: customerEmail || undefined,
                            phone: normalizedPhone,
                        },
                    },
                    wallets: {
                        applePay: 'never',
                        googlePay: 'never',
                    },
                }}
            />

            {errorMessage && (
                <div className={styles.stripeErrorBanner} role="alert">
                    {errorMessage}
                </div>
            )}

            <button
                type="submit"
                className={styles.submitBtn}
                disabled={!stripe || !elements || submitting}
            >
                {submitting ? 'Processing with Stripe…' : buttonLabel}
            </button>
        </form>
    );
}

export default function StripePaymentElementBox({
    stripePromise,
    clientSecret,
    intentType,
    depositAmount,
    estimatedTotalFormatted,
    customerName,
    customerEmail,
    customerPhone,
    onBack,
}: StripePaymentElementBoxProps) {
    return (
        <div className={styles.embeddedStripeWrap}>
            <div className={styles.embeddedStripeHeader}>
                <button type="button" className={styles.embeddedBackBtn} onClick={onBack}>
                    ← Edit Order Details
                </button>
                <span className={styles.embeddedSecureNote}>
                    🔒 Encrypted by Stripe · Card never touches our server
                </span>
            </div>
            <div className={styles.paymentElementCard}>
                <Elements
                    stripe={stripePromise}
                    options={{
                        clientSecret,
                        appearance: HOFHERR_STRIPE_APPEARANCE,
                    }}
                >
                    <InnerPaymentForm
                        intentType={intentType}
                        depositAmount={depositAmount}
                        estimatedTotalFormatted={estimatedTotalFormatted}
                        customerName={customerName}
                        customerEmail={customerEmail}
                        customerPhone={customerPhone}
                    />
                </Elements>
            </div>
        </div>
    );
}

