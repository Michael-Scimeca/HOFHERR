'use client';

import { useEffect, useState } from 'react';
import styles from './SeanForm.module.css';

type Field =
    | { id: string; label: string; kind: 'text' | 'long'; hint?: string }
    | { id: string; label: string; kind: 'choice'; options: string[]; hint?: string };

const SECTIONS: { title: string; fields: Field[] }[] = [
    {
        title: '1. Business basics',
        fields: [
            { id: 'legalName', label: 'Legal business name (as on the tax paperwork)', kind: 'text' },
            { id: 'webAddress', label: 'Web address the shops will use', kind: 'text', hint: 'For example hofherrmeatco.com' },
            { id: 'registrar', label: 'Where the domain is registered, and whose account it is under', kind: 'text' },
            { id: 'ownerEmail', label: 'Best email for account owner notices', kind: 'text' },
            { id: 'ownerPhone', label: 'Best cell number for alerts', kind: 'text' },
        ],
    },
    {
        title: '2. Hours and pickup',
        fields: [
            { id: 'butcherHours', label: 'Butcher Shop (Northfield) pickup hours', kind: 'text' },
            { id: 'depotHours', label: 'The Depot (Winnetka) pickup hours', kind: 'text', hint: 'Now shown as Mon–Fri 10:30 AM–6:00 PM' },
            { id: 'cutoff', label: 'Same-day order cutoff time at each store', kind: 'text', hint: 'Now 1:30 PM at the Depot' },
            { id: 'monday', label: 'This week’s Monday special: name and price', kind: 'text' },
        ],
    },
    {
        title: '3. Policies',
        fields: [
            { id: 'cancelPolicy', label: 'How late can a customer cancel an order?', kind: 'text' },
            { id: 'noShow', label: 'If a customer never picks up, do you keep the deposit?', kind: 'choice', options: ['Yes, keep it', 'No, refund it', 'Not sure yet'] },
            { id: 'priceChange', label: 'Is the final price allowed to differ from the estimate after weighing?', kind: 'choice', options: ['Yes, within the stated limit', 'No, charge the estimate', 'Not sure yet'] },
            { id: 'policyOk', label: 'Have you read and approved the Terms and Privacy wording?', kind: 'choice', options: ['Yes', 'Changes needed', 'Not read yet'] },
            { id: 'policyChanges', label: 'Changes you want to the wording', kind: 'long' },
        ],
    },
    {
        title: '4. Tax and money',
        fields: [
            { id: 'accountant', label: 'Accountant’s name, email and phone', kind: 'text' },
            { id: 'depotPrepared', label: 'Does the Depot’s seating make all of its food prepared food?', kind: 'choice', options: ['Yes, all of it', 'Only some items', 'Ask the accountant'] },
            { id: 'stripeStatus', label: 'Does the business already have a Stripe account?', kind: 'choice', options: ['Yes', 'No, will open one', 'Not sure'] },
            { id: 'attorney', label: 'Attorney’s name, email and phone', kind: 'text' },
        ],
    },
    {
        title: '5. Products',
        fields: [
            { id: 'pricesDone', label: 'Are the prices and in-stock status in the system final?', kind: 'choice', options: ['Yes', 'Some need changes', 'Not checked yet'] },
            { id: 'allergens', label: 'Allergens for house-made products (or where to find the list)', kind: 'long' },
            { id: 'suppliers', label: 'Where the supplier paperwork (farm and grade invoices) is kept', kind: 'text' },
        ],
    },
    {
        title: '6. People',
        fields: [
            { id: 'who', label: 'Who weighs and charges orders at each store', kind: 'long' },
            { id: 'alerts', label: 'Who should get staff alerts (names and cell numbers)', kind: 'long' },
            { id: 'staff', label: 'Staff who need a counter PIN (first name, store, role)', kind: 'long' },
        ],
    },
    {
        title: '7. Equipment',
        fields: [
            { id: 'scaleTare', label: 'Does the counter scale already subtract paper, trays and tubs?', kind: 'choice', options: ['Yes', 'No', 'Not sure'] },
            { id: 'scaleModel', label: 'Scale make and model, and a USB or serial port if it has one', kind: 'text' },
            { id: 'scaleCert', label: 'Date the scale’s certification expires', kind: 'text' },
            { id: 'reader', label: 'Do you want card readers at the counters at launch?', kind: 'choice', options: ['Yes, both stores', 'Online ordering first', 'Not sure'] },
        ],
    },
    {
        title: '8. Anything else',
        fields: [
            { id: 'questions', label: 'Questions for Mikey', kind: 'long' },
            { id: 'concerns', label: 'Anything that worries you about opening online ordering', kind: 'long' },
        ],
    },
];

const STORAGE_KEY = 'hofherr-sean-form-v1';

export default function SeanForm() {
    const [values, setValues] = useState<Record<string, string>>({});
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const saved = JSON.parse(raw) as Record<string, string>;
                queueMicrotask(() => setValues(saved));
            }
        } catch {
            // ignore storage errors
        }
    }, []);

    const setValue = (id: string, v: string) => {
        const next = { ...values, [id]: v };
        setValues(next);
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
            // ignore storage errors
        }
    };

    const answers = () =>
        SECTIONS.map(
            section =>
                `${section.title}\n` +
                section.fields.map(f => `${f.label}\n  ${values[f.id]?.trim() || '(blank)'}`).join('\n')
        ).join('\n\n');

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(answers());
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            // clipboard unavailable
        }
    };

    const filled = SECTIONS.flatMap(s => s.fields).filter(f => values[f.id]?.trim()).length;
    const total = SECTIONS.flatMap(s => s.fields).length;

    return (
        <form className={styles.form} onSubmit={e => e.preventDefault()}>
            <p className={styles.warn}>
                Do not type passwords, full card or bank numbers, or Social Security numbers here. Say where they are
                kept instead. Answers are saved in this browser only, so use Copy answers or Print to send them to
                Mikey.
            </p>
            <p className={styles.count}>
                {filled} of {total} answered
            </p>
            {SECTIONS.map(section => (
                <fieldset key={section.title} className={styles.group}>
                    <legend className={styles.legend}>{section.title}</legend>
                    {section.fields.map(f => (
                        <div key={f.id} className={styles.field}>
                            <label htmlFor={`sean-${f.id}`} className={styles.label}>
                                {f.label}
                            </label>
                            {f.hint && <span className={styles.hint}>{f.hint}</span>}
                            {f.kind === 'choice' ? (
                                <select
                                    id={`sean-${f.id}`}
                                    className={styles.input}
                                    value={values[f.id] ?? ''}
                                    onChange={e => setValue(f.id, e.target.value)}
                                >
                                    <option value="">Choose…</option>
                                    {f.options.map(o => (
                                        <option key={o} value={o}>
                                            {o}
                                        </option>
                                    ))}
                                </select>
                            ) : f.kind === 'long' ? (
                                <textarea
                                    id={`sean-${f.id}`}
                                    className={styles.input}
                                    rows={3}
                                    value={values[f.id] ?? ''}
                                    onChange={e => setValue(f.id, e.target.value)}
                                />
                            ) : (
                                <input
                                    id={`sean-${f.id}`}
                                    type="text"
                                    className={styles.input}
                                    value={values[f.id] ?? ''}
                                    onChange={e => setValue(f.id, e.target.value)}
                                />
                            )}
                        </div>
                    ))}
                </fieldset>
            ))}
            <div className={styles.actions}>
                <button type="button" className={styles.btn} onClick={copy}>
                    {copied ? 'Copied' : 'Copy answers'}
                </button>
                <button type="button" className={styles.btn} onClick={() => window.print()}>
                    Print
                </button>
            </div>
        </form>
    );
}
