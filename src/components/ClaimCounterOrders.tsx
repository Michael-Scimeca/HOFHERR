'use client';

import { useState } from 'react';

type Step = 'idle' | 'code' | 'found' | 'done';

/**
 * "Add my earlier in-store orders". The customer proves they own the phone number with a texted code,
 * sees only a count (no details), then confirms. Nothing is linked before that.
 */
export default function ClaimCounterOrders({ defaultPhone = '' }: { defaultPhone?: string }) {
    const [step, setStep] = useState<Step>('idle');
    const [phone, setPhone] = useState(defaultPhone);
    const [code, setCode] = useState('');
    const [count, setCount] = useState(0);
    const [msg, setMsg] = useState('');
    const [busy, setBusy] = useState(false);

    async function call(body: Record<string, unknown>) {
        setBusy(true);
        setMsg('');
        try {
            const res = await fetch('/api/account/claim-orders', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                setMsg(errData?.error || 'Something went wrong.');
                return null;
            }
            return await res.json().catch(() => ({}));
        } finally {
            setBusy(false);
        }
    }

    const box: React.CSSProperties = { border: '1px solid rgba(128,128,128,.35)', borderRadius: 12, padding: '1rem', margin: '1rem 0' };
    const input: React.CSSProperties = { padding: '0.6rem', borderRadius: 8, border: '1px solid rgba(128,128,128,.5)', marginRight: 8 };

    if (step === 'done') return <div style={box}>{count > 0 ? `Done. ${count} earlier in-store order${count === 1 ? '' : 's'} added to your account.` : 'Your phone is confirmed. No earlier in-store orders were found.'}</div>;

    return (
        <div style={box}>
            <strong>Shopped at the counter before?</strong>
            <p style={{ margin: '0.4rem 0', fontSize: '0.9rem' }}>
                Confirm your phone number with a texted code and we&rsquo;ll add your past in-store orders to your account. Message and data rates may apply.
            </p>
            {step === 'idle' && (
                <>
                    <input style={input} type="tel" inputMode="tel" placeholder="(847) 555-1234" value={phone} onChange={e => setPhone(e.target.value)} aria-label="Phone number" />
                    <button disabled={busy} onClick={async () => { const d = await call({ action: 'start', phone }); if (d) { setStep('code'); if (d.devCode) setMsg(`Dev code: ${d.devCode}`); } }}>Text me a code</button>
                </>
            )}
            {step === 'code' && (
                <>
                    <input style={input} inputMode="numeric" maxLength={6} placeholder="6-digit code" value={code} onChange={e => setCode(e.target.value)} aria-label="Code from text message" />
                    <button disabled={busy} onClick={async () => { const d = await call({ action: 'verify', code }); if (d) { setCount(d.count); setStep(d.count > 0 ? 'found' : 'done'); if (d.count === 0) await call({ action: 'confirm' }); } }}>Check code</button>
                </>
            )}
            {step === 'found' && (
                <>
                    <p style={{ margin: '0.4rem 0' }}>We found <strong>{count}</strong> in-store order{count === 1 ? '' : 's'} with this number. Add {count === 1 ? 'it' : 'them'} to your account?</p>
                    <button disabled={busy} onClick={async () => { const d = await call({ action: 'confirm' }); if (d) { setCount(d.linked); setStep('done'); } }}>Yes, add them</button>{' '}
                    <button disabled={busy} onClick={async () => { await call({ action: 'decline' }); setStep('idle'); }}>No thanks</button>
                </>
            )}
            {msg && <p role="status" style={{ margin: '0.5rem 0 0', fontSize: '0.85rem' }}>{msg}</p>}
        </div>
    );
}
