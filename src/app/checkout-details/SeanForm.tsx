'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import styles from './SeanForm.module.css';
import { ALL_FIELDS, SECTIONS, type Field } from './seanFormData';

const STORAGE_KEY = 'hofherr-sean-form-v1';

export default function SeanForm() {
    const [values, setValues] = useState<Record<string, string>>({});
    const [activeIdx, setActiveIdx] = useState(0);
    const [copied, setCopied] = useState(false);
    const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
    const [sentAt, setSentAt] = useState<string | null>(null);
    const saveTimer = useRef<number | null>(null);
    const latest = useRef<Record<string, string>>({});

    const saveToSite = async (answers: Record<string, string>, submit: boolean) => {
        setSaveState('saving');
        try {
            const res = await fetch('/api/sean-form', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ answers, submit }),
            });
            if (!res.ok) throw new Error('save failed');
            const data = (await res.json()) as { submittedAt?: string };
            setSaveState('saved');
            if (submit) setSentAt(data.submittedAt ?? new Date().toISOString());
            return true;
        } catch {
            setSaveState('error');
            return false;
        }
    };

    useEffect(() => {
        try {
            const raw = window.localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const saved = JSON.parse(raw) as Record<string, string>;
                latest.current = saved;
                queueMicrotask(() => setValues(saved));
            }
        } catch {
            // ignore storage errors
        }
        // Also pick up what is saved on the site, so answers follow Sean to another device.
        fetch('/api/sean-form')
            .then(r => (r.ok ? r.json() : null))
            .then((data: { answers?: Record<string, string>; submittedAt?: string | null } | null) => {
                if (!data) return;
                if (data.submittedAt) setSentAt(data.submittedAt);
                if (data.answers && Object.keys(data.answers).length) {
                    const merged = { ...data.answers, ...latest.current };
                    latest.current = merged;
                    setValues(merged);
                }
            })
            .catch(() => {});
        return () => {
            if (saveTimer.current) window.clearTimeout(saveTimer.current);
        };
    }, []);

    const setValue = (id: string, v: string) => {
        const next = { ...values, [id]: v };
        setValues(next);
        latest.current = next;
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        saveTimer.current = window.setTimeout(() => {
            void saveToSite(latest.current, false);
        }, 1500);
        try {
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
            // ignore storage errors
        }
    };

    const toggleChoice = (id: string, option: string) => {
        setValue(id, values[id] === option ? '' : option);
    };

    const buildAnswersText = () =>
        SECTIONS.map(
            section =>
                `${section.title}\n` +
                section.fields.map(f => `${f.label}\n  ${values[f.id]?.trim() || '(blank)'}`).join('\n')
        ).join('\n\n');

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(buildAnswersText());
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            // clipboard unavailable
        }
    };

    const sendToMikey = async () => {
        if (saveTimer.current) window.clearTimeout(saveTimer.current);
        await saveToSite(latest.current, true);
    };

    const saveLabel =
        saveState === 'saving'
            ? 'Saving…'
            : saveState === 'saved'
              ? '✓ Saved on the site'
              : saveState === 'error'
                ? 'Couldn’t save to the site. Your answers are still kept on this device.'
                : 'Saves automatically as you type';

    const countSection = (fields: Field[]) => fields.filter(f => Boolean(values[f.id]?.trim())).length;
    const filled = countSection(ALL_FIELDS);
    const total = ALL_FIELDS.length;
    const pct = Math.round((filled / total) * 100);
    const progressStyle = { '--progress': `${pct}%` } as CSSProperties;

    const activeSection = SECTIONS[activeIdx];
    const activeFilled = countSection(activeSection.fields);

    return (
        <>
            <div className={styles.shell}>
                <aside className={styles.sidebar} aria-label="Form sections">
                    <div className={styles.sidebarTop}>
                        <div className={styles.progressBox}>
                            <div className={styles.progressHeader}>
                                <h3 className={styles.sidebarHeading}>Sean&apos;s Checklist</h3>
                                <p className={styles.count}>
                                    {filled} / {total}
                                </p>
                            </div>
                            <div className={styles.progressTrack} aria-hidden="true">
                                <div className={styles.progressFill} style={progressStyle} />
                            </div>
                        </div>

                        <nav className={styles.navList} aria-label="Jump to section">
                            {SECTIONS.map((sec, idx) => {
                                const secFilled = countSection(sec.fields);
                                const isComplete = secFilled === sec.fields.length;
                                const isActive = idx === activeIdx;
                                return (
                                    <button
                                        key={sec.id}
                                        type="button"
                                        aria-current={isActive ? 'step' : undefined}
                                        className={`${styles.navItem} ${isActive ? styles.navItemActive : ''}`}
                                        onClick={() => setActiveIdx(idx)}
                                    >
                                        <span className={styles.navLabel}>
                                            <span aria-hidden="true">{sec.icon}</span>
                                            <span>{sec.short}</span>
                                        </span>
                                        <span
                                            className={`${styles.navBadge} ${isComplete ? styles.navBadgeDone : ''}`}
                                        >
                                            {isComplete ? '✓' : `${secFilled}/${sec.fields.length}`}
                                        </span>
                                    </button>
                                );
                            })}
                        </nav>
                    </div>

                    <div className={styles.sidebarActions}>
                        <button
                            type="button"
                            className={styles.btnSend}
                            onClick={sendToMikey}
                            disabled={saveState === 'saving'}
                        >
                            {saveState === 'saving'
                                ? 'Sending…'
                                : sentAt
                                  ? '✓ Sent — Send Update'
                                  : '📨 Send to Mikey'}
                        </button>
                        <button type="button" className={styles.btnPrimary} onClick={copy}>
                            {copied ? '✓ Copied for Mikey!' : '📋 Copy All Answers'}
                        </button>
                        <button type="button" className={styles.btnSecondary} onClick={() => window.print()}>
                            🖨️ Print Sheet
                        </button>
                    </div>
                </aside>

                <div className={styles.main}>
                    <div className={styles.mainScroll}>
                        <p className={styles.warn}>
                            <span aria-hidden="true">🔒</span>
                            <span>
                                Do not type passwords, full card or bank numbers, or Social Security numbers here. Say
                                where they are kept instead. Answers <strong>save automatically on the site</strong> as
                                you type — tap <strong>Send to Mikey</strong> anytime to notify him.
                            </span>
                        </p>

                        <div className={styles.sectionHeader}>
                            <h3 className={styles.sectionTitle}>
                                <span aria-hidden="true">{activeSection.icon} </span>
                                {activeSection.title}
                            </h3>
                            <span className={styles.sectionCount}>
                                {activeFilled} of {activeSection.fields.length} filled
                            </span>
                        </div>

                        {activeSection.note && (
                            <p className={styles.sectionNote}>
                                <span aria-hidden="true">👤</span>
                                <span>{activeSection.note}</span>
                            </p>
                        )}

                        <div className={styles.grid}>
                            {activeSection.fields.map(f => {
                                const isFull = f.kind === 'long' || f.kind === 'choice';
                                const val = values[f.id] ?? '';
                                return (
                                    <div
                                        key={f.id}
                                        className={`${styles.field} ${isFull ? styles.fieldFull : ''}`}
                                    >
                                        {f.kind === 'choice' ? (
                                            <span id={`sean-${f.id}-label`} className={styles.label}>
                                                {f.label}
                                            </span>
                                        ) : (
                                            <label htmlFor={`sean-${f.id}`} className={styles.label}>
                                                {f.label}
                                            </label>
                                        )}
                                        {f.hint && <span className={styles.hint}>{f.hint}</span>}

                                        {f.kind === 'choice' ? (
                                            <div
                                                className={styles.choiceGroup}
                                                role="group"
                                                aria-labelledby={`sean-${f.id}-label`}
                                            >
                                                {f.options.map(option => {
                                                    const selected = val === option;
                                                    return (
                                                        <button
                                                            key={option}
                                                            type="button"
                                                            aria-pressed={selected}
                                                            className={`${styles.choicePill} ${
                                                                selected ? styles.choicePillActive : ''
                                                            }`}
                                                            onClick={() => toggleChoice(f.id, option)}
                                                        >
                                                            {selected ? `✓ ${option}` : option}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        ) : f.kind === 'long' ? (
                                            <textarea
                                                id={`sean-${f.id}`}
                                                className={styles.input}
                                                rows={3}
                                                placeholder={f.placeholder}
                                                value={val}
                                                onChange={e => setValue(f.id, e.target.value)}
                                            />
                                        ) : (
                                            <input
                                                id={`sean-${f.id}`}
                                                type="text"
                                                className={styles.input}
                                                placeholder={f.placeholder}
                                                value={val}
                                                onChange={e => setValue(f.id, e.target.value)}
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className={styles.footer}>
                        <button
                            type="button"
                            className={styles.navBtn}
                            disabled={activeIdx === 0}
                            onClick={() => setActiveIdx(idx => Math.max(0, idx - 1))}
                        >
                            ← Previous
                        </button>
                        <span className={styles.footerStep}>
                            Section {activeIdx + 1} of {SECTIONS.length} · {saveLabel}
                            {sentAt ? ' · Sent to Mikey' : ''}
                        </span>
                        {activeIdx < SECTIONS.length - 1 ? (
                            <button
                                type="button"
                                className={styles.navBtnNext}
                                onClick={() => setActiveIdx(idx => Math.min(SECTIONS.length - 1, idx + 1))}
                            >
                                Next: {SECTIONS[activeIdx + 1].short} →
                            </button>
                        ) : (
                            <button type="button" className={styles.navBtnNext} onClick={sendToMikey} disabled={saveState === 'saving'}>
                                {saveState === 'saving' ? 'Sending…' : sentAt ? '✓ Sent. Send again' : 'Send to Mikey'}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Print-only full sheet so printing includes every section */}
            <div className={styles.printSheet} aria-hidden="true">
                <h2 className={styles.printTitle}>Hofherr Meat Co. — Form for Sean</h2>
                <p className={styles.printNote}>
                    {filled} of {total} answered · Do not write passwords, full card/bank numbers, or SSNs here.
                </p>
                {SECTIONS.map(section => (
                    <div key={section.id} className={styles.printSection}>
                        <h3 className={styles.printSectionTitle}>{section.title}</h3>
                        {section.fields.map(f => (
                            <p key={f.id} className={styles.printRow}>
                                {f.label}:{' '}
                                <span className={styles.printAnswer}>{values[f.id]?.trim() || '_______________'}</span>
                            </p>
                        ))}
                    </div>
                ))}
            </div>
        </>
    );
}
