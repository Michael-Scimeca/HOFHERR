import type { Metadata } from 'next';
import Link from 'next/link';
import { adminClient } from '@/sanity/adminClient';
import { SECTIONS } from '../seanFormData';
import styles from './answers.module.css';

export const metadata: Metadata = {
    title: 'Sean’s answers | Hofherr Meat Co.',
    robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

const FORMAT = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    dateStyle: 'medium',
    timeStyle: 'short',
});

export default async function SeanAnswersPage() {
    let doc: { answersJson?: string; updatedAt?: string; submittedAt?: string } | null = null;
    let failed = false;
    try {
        doc = await adminClient.fetch(`*[_id == "seanFormAnswers"][0]{answersJson, updatedAt, submittedAt}`);
    } catch {
        failed = true;
    }
    let answers: Record<string, string> = {};
    try {
        answers = doc?.answersJson ? JSON.parse(doc.answersJson) : {};
    } catch {
        answers = {};
    }
    const all = SECTIONS.flatMap(s => s.fields);
    const filled = all.filter(f => answers[f.id]?.trim()).length;

    return (
        <main className={styles.page}>
            <Link href="/checkout-details" className={styles.back}>
                ← Back to checkout details
            </Link>
            <h1 className={styles.title}>Sean&apos;s answers</h1>

            {failed ? (
                <p className={styles.status}>Couldn’t load the answers right now. Try refreshing.</p>
            ) : !doc ? (
                <p className={styles.status}>Nothing yet. Answers show up here as Sean types them.</p>
            ) : (
                <p className={styles.status}>
                    {filled} of {all.length} answered.{' '}
                    {doc.submittedAt ? (
                        <strong>Sent by Sean {FORMAT.format(new Date(doc.submittedAt))}.</strong>
                    ) : (
                        <strong>Not sent yet, still a draft.</strong>
                    )}{' '}
                    {doc.updatedAt && <span>Last saved {FORMAT.format(new Date(doc.updatedAt))}.</span>}
                </p>
            )}

            {SECTIONS.map(section => (
                <section key={section.id} className={styles.section}>
                    <h2 className={styles.sectionTitle}>{section.title}</h2>
                    <dl className={styles.list}>
                        {section.fields.map(f => {
                            const value = answers[f.id]?.trim();
                            return (
                                <div key={f.id} className={styles.row}>
                                    <dt className={styles.question}>{f.label}</dt>
                                    <dd className={value ? styles.answer : styles.blank}>{value || 'Not answered'}</dd>
                                </div>
                            );
                        })}
                    </dl>
                </section>
            ))}
        </main>
    );
}
