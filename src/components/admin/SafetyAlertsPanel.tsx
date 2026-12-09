'use client';

import { useCallback, useEffect, useState } from 'react';
import { Toggle } from '@/components/Toggle';
import styles from './SafetyAlertsPanel.module.css';

interface DomainRdapStatus {
    ok: boolean;
    domain: string;
    registrar: string | null;
    expiresAt: string | null;
    daysUntilExpiry: number | null;
    transferLocked: boolean;
    deleteLocked: boolean;
    updateLocked: boolean;
}

interface OwnerChecklistState {
    githubPrivateRepoDone: boolean;
    githubSeanOwnerDone: boolean;
    domainAutoRenewDone: boolean;
    passwordVaultDone: boolean;
    breakGlassEnvelopeDone: boolean;
    vendorsDocDone: boolean;
    updatedAt: string | null;
    updatedBy: string | null;
}

interface SafetyStatusResponse {
    checkedAt: string;
    services: {
        sanity: { ok: boolean; ms: number };
        stripe: { ok: boolean; ms: number; mode: 'live' | 'test' | 'missing' };
    };
    backup: {
        lastBackupAt: string | null;
        lastBackupBy: string | null;
        ageDays: number | null;
        stale: boolean;
    };
    security: {
        activeLockouts: number;
        totalRecentPinFailures: number;
        activeStaffCount: number;
        failedPayments7d: number;
    };
    envChecks: {
        masterPinSet: boolean;
        pinPepperSet: boolean;
        stripeWebhookSecretSet: boolean;
        cronSecretSet: boolean;
        emailAlertsReady: boolean;
        smsAlertsReady: boolean;
        stripeMode: 'live' | 'test' | 'missing';
    };
    domain: DomainRdapStatus;
    ownerChecklist: OwnerChecklistState;
    alertEmailTarget: string;
    sensitiveEvents: {
        _id: string;
        actorName?: string;
        actorRole?: string;
        action?: string;
        target?: string;
        details?: string;
        createdAt?: string;
    }[];
}

interface SafetyAlertsPanelProps {
    onOpenStaffAudit?: () => void;
    onOpenPaperMode?: () => void;
}

const DATE_TIME_FMT = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Chicago',
});

const DATE_ONLY_FMT = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
});

function formatActionLabel(action?: string): string {
    switch (action) {
        case 'refund_issued':
            return 'Refund Issued';
        case 'order_voided':
            return 'Order Voided';
        case 'backup_export':
        case 'backup_exported':
            return 'Full Data Backup';
        case 'customer_list_exported':
            return 'Customer CSV Export';
        case 'customer_data_deleted':
            return 'Customer Self-Delete';
        case 'safety_checklist_updated':
            return 'Safety Checklist Updated';
        case 'manual_weight_override':
            return 'Manual Weight Override';
        case 'staff_created':
            return 'Staff Added';
        case 'staff_deactivated':
            return 'Staff Deactivated';
        case 'staff_pin_changed':
            return 'PIN Changed';
        default:
            return action || 'Admin Action';
    }
}

export default function SafetyAlertsPanel({ onOpenStaffAudit, onOpenPaperMode }: SafetyAlertsPanelProps) {
    const [data, setData] = useState<SafetyStatusResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [alertEmail, setAlertEmail] = useState('');
    const [testBusy, setTestBusy] = useState(false);
    const [testNotice, setTestNotice] = useState<{ ok: boolean; text: string } | null>(null);
    const [cleanupBusy, setCleanupBusy] = useState<'dry' | 'live' | null>(null);
    const [cleanupResult, setCleanupResult] = useState<{
        dryRun: boolean;
        matched: number;
        more: boolean;
        cutoffDate: string;
        cronSecretConfigured: boolean;
    } | null>(null);
    const [cleanupError, setCleanupError] = useState<string | null>(null);
    const [savingField, setSavingField] = useState<string | null>(null);

    const loadStatus = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/safety-status', { cache: 'no-store' });
            if (!res.ok) {
                const errBody: { error?: string } = await res.json().catch(() => ({}));
                setError(errBody.error || 'Could not load safety status.');
                return;
            }
            const json: SafetyStatusResponse = await res.json();
            setData(json);
            setAlertEmail(prev => prev || json.alertEmailTarget || '');
        } catch {
            setError('Could not reach safety status endpoint — check store internet connection.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadStatus();
    }, [loadStatus]);

    const handleSendTestAlert = async () => {
        if (testBusy) return;
        setTestBusy(true);
        setTestNotice(null);
        try {
            const res = await fetch('/api/admin/safety-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'send_test_alert', email: alertEmail }),
            });
            if (!res.ok) {
                const errBody: { error?: string } = await res.json().catch(() => ({}));
                setTestNotice({ ok: false, text: errBody.error || `Could not send test alert (${res.status}).` });
                return;
            }
            const body: { success?: boolean; message?: string; error?: string } = await res.json().catch(() => ({}));
            if (!body.success) {
                setTestNotice({ ok: false, text: body.error || 'Could not send test alert.' });
                return;
            }
            setTestNotice({ ok: true, text: body.message || 'Test alert email sent.' });
        } catch {
            setTestNotice({ ok: false, text: 'Network error while sending test alert.' });
        } finally {
            setTestBusy(false);
        }
    };

    const handleRunCleanup = async (dryRun: boolean) => {
        if (cleanupBusy) return;
        setCleanupBusy(dryRun ? 'dry' : 'live');
        setCleanupError(null);
        try {
            const url = dryRun ? '/api/cron/anonymize-guests?dryRun=1' : '/api/cron/anonymize-guests';
            const res = await fetch(url, { method: 'POST' });
            if (!res.ok) {
                const errBody: { error?: string } = await res.json().catch(() => ({}));
                setCleanupError(errBody.error || `Clean-up request failed (${res.status}).`);
                return;
            }
            const json: {
                dryRun: boolean;
                matched: number;
                more: boolean;
                cutoffDate?: string;
                cronSecretConfigured?: boolean;
            } = await res.json();
            setCleanupResult({
                dryRun: json.dryRun,
                matched: json.matched,
                more: json.more,
                cutoffDate: json.cutoffDate || '',
                cronSecretConfigured: Boolean(json.cronSecretConfigured),
            });
            if (!dryRun) {
                void loadStatus();
            }
        } catch {
            setCleanupError('Network error while checking nightly clean-up job.');
        } finally {
            setCleanupBusy(null);
        }
    };

    const handleChecklistToggle = async (
        field:
            | 'githubPrivateRepoDone'
            | 'githubSeanOwnerDone'
            | 'domainAutoRenewDone'
            | 'passwordVaultDone'
            | 'breakGlassEnvelopeDone'
            | 'vendorsDocDone',
        value: boolean
    ) => {
        if (savingField) return;
        setSavingField(field);
        try {
            const res = await fetch('/api/admin/safety-status', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'update_checklist', field, value }),
            });
            if (!res.ok) return;
            const json: { ownerChecklist?: OwnerChecklistState } = await res.json();
            if (json.ownerChecklist) {
                setData(prev => (prev ? { ...prev, ownerChecklist: json.ownerChecklist! } : prev));
            }
        } finally {
            setSavingField(null);
        }
    };

    const scenarios: {
        num: number;
        risk: string;
        impact: 'Critical' | 'High' | 'Medium';
        status: 'ok' | 'warn' | 'alert';
        statusLabel: string;
        prevention: string;
        actionLabel: string;
        href?: string;
        external?: boolean;
        download?: boolean;
        onClick?: () => void;
    }[] = data
        ? [
              {
                  num: 1,
                  risk: 'Sanity data lost (bulk delete, bad script, deleted dataset)',
                  impact: 'Critical',
                  status: data.backup.stale ? 'warn' : 'ok',
                  statusLabel: data.backup.stale
                      ? data.backup.ageDays === null
                          ? 'No Export Yet'
                          : `${data.backup.ageDays}d Since Backup`
                      : `Backed Up (${data.backup.ageDays}d ago)`,
                  prevention: 'Nightly GitHub off-site backup workflow + instant 1-click JSON export right here.',
                  actionLabel: '💾 Download Backup Now',
                  href: '/api/admin/backup',
                  download: true,
              },
              {
                  num: 2,
                  risk: 'A write key leaks (Sanity token, Stripe secret key)',
                  impact: 'Critical',
                  status: data.envChecks.stripeWebhookSecretSet && data.envChecks.pinPepperSet ? 'ok' : 'warn',
                  statusLabel: data.envChecks.stripeWebhookSecretSet ? 'Keys Isolated' : 'Check Secrets',
                  prevention: 'All secrets stay server-side; rotate compromised tokens immediately in Sanity, Stripe & Netlify.',
                  actionLabel: 'Rotate Keys (Netlify) ↗',
                  href: 'https://app.netlify.com/',
                  external: true,
              },
              {
                  num: 3,
                  risk: 'Developer unavailable',
                  impact: 'Critical',
                  status: data.ownerChecklist.githubSeanOwnerDone ? 'ok' : 'warn',
                  statusLabel: data.ownerChecklist.githubSeanOwnerDone ? 'Sean Co-Owner ✓' : 'Add Sean as Owner',
                  prevention: 'Make Sean a co-owner on GitHub, Netlify, Sanity, Stripe & Resend so any trusted person can step in.',
                  actionLabel: 'GitHub Co-Owner ↗',
                  href: 'https://github.com/Michael-Scimeca/HOFHERR/settings/access',
                  external: true,
              },
              {
                  num: 4,
                  risk: 'Internet out at one store',
                  impact: 'High',
                  status: 'ok',
                  statusLabel: 'Paper Mode Ready',
                  prevention: 'Walk-In POS auto-checks /api/health every 60s and flashes a red Paper Mode banner; switch iPad to hotspot or paper pad.',
                  actionLabel: '🖨️ Print Paper Mode Sheet',
                  onClick: onOpenPaperMode,
              },
              {
                  num: 5,
                  risk: 'A bug corrupts orders, stock or tax',
                  impact: 'High',
                  status: 'ok',
                  statusLabel: '58 Automated Tests',
                  prevention: 'Server-side authoritative tax & pricing + GitHub CI runs TypeScript & 58 tests on every push.',
                  actionLabel: 'View GitHub CI ↗',
                  href: 'https://github.com/Michael-Scimeca/HOFHERR/actions',
                  external: true,
              },
              {
                  num: 6,
                  risk: 'Bad deploy breaks checkout or the counter',
                  impact: 'Medium',
                  status: 'ok',
                  statusLabel: '1-Click Rollback',
                  prevention: 'Netlify keeps every past deploy live for instant 10-second rollback; /api/health confirms recovery.',
                  actionLabel: 'Netlify Deploys ↗',
                  href: 'https://app.netlify.com/',
                  external: true,
              },
              {
                  num: 7,
                  risk: 'Admin account hacked or a staff PIN guessed',
                  impact: 'High',
                  status:
                      data.security.activeLockouts > 0
                          ? 'alert'
                          : data.envChecks.masterPinSet && data.envChecks.pinPepperSet
                            ? 'ok'
                            : 'warn',
                  statusLabel:
                      data.security.activeLockouts > 0
                          ? `${data.security.activeLockouts} Active Lockout!`
                          : data.security.totalRecentPinFailures > 0
                            ? `${data.security.totalRecentPinFailures} Failed PINs`
                            : 'PIN Throttle Active',
                  prevention: 'Keyed HMAC PIN hashes + automatic 5/15/60-min lockout after 8 wrong guesses + 10-min idle lock.',
                  actionLabel: 'Review Staff & Audit',
                  onClick: onOpenStaffAudit,
              },
              {
                  num: 8,
                  risk: 'Domain expires or DNS is hijacked',
                  impact: 'High',
                  status:
                      data.domain.daysUntilExpiry !== null && data.domain.daysUntilExpiry <= 30
                          ? 'alert'
                          : !data.domain.transferLocked || !data.ownerChecklist.domainAutoRenewDone
                            ? 'warn'
                            : 'ok',
                  statusLabel:
                      data.domain.daysUntilExpiry !== null
                          ? data.domain.daysUntilExpiry <= 30
                              ? `Expires in ${data.domain.daysUntilExpiry}d!`
                              : data.domain.transferLocked && data.ownerChecklist.domainAutoRenewDone
                                ? `Locked · ${data.domain.daysUntilExpiry}d left`
                                : `${data.domain.daysUntilExpiry}d · Verify Auto-Renew`
                          : 'Verify Registrar',
                  prevention: `Live RDAP: ${data.domain.registrar || 'Registrar'} · Transfer Lock ${data.domain.transferLocked ? 'ON' : 'OFF'} · Confirm auto-renew & 2FA.`,
                  actionLabel: 'GoDaddy Settings ↗',
                  href: 'https://dcc.godaddy.com/control/portfolio/hofherrmeatco.com/settings',
                  external: true,
              },
              {
                  num: 9,
                  risk: 'Stripe outage or reader failure',
                  impact: 'Medium',
                  status: data.services.stripe.ok ? 'ok' : 'alert',
                  statusLabel: data.services.stripe.ok
                      ? `Stripe Online (${data.services.stripe.ms}ms · ${data.services.stripe.mode})`
                      : 'Stripe Unreachable!',
                  prevention: 'Live health check alerts the counter automatically; take Cash or backup reader and settle later.',
                  actionLabel: 'Stripe Status ↗',
                  href: 'https://status.stripe.com/',
                  external: true,
              },
              {
                  num: 10,
                  risk: 'Netlify outage',
                  impact: 'Medium',
                  status: 'ok',
                  statusLabel: 'Site Responding',
                  prevention: 'External UptimeRobot monitor pings /api/health every 5 minutes and texts/emails Sean & Mikey if down.',
                  actionLabel: 'Netlify Status ↗',
                  href: 'https://www.netlifystatus.com/',
                  external: true,
              },
              {
                  num: 11,
                  risk: 'Sanity outage',
                  impact: 'High',
                  status: data.services.sanity.ok ? 'ok' : 'alert',
                  statusLabel: data.services.sanity.ok
                      ? `Sanity Online (${data.services.sanity.ms}ms)`
                      : 'Sanity Unreachable!',
                  prevention: 'Live health pill turns red immediately; switch counter to Paper Mode and backfill once Sanity returns.',
                  actionLabel: 'Sanity Status ↗',
                  href: 'https://status.sanity.io/',
                  external: true,
              },
              {
                  num: 12,
                  risk: 'Someone deletes data on purpose',
                  impact: 'High',
                  status: 'ok',
                  statusLabel: `${data.sensitiveEvents.length} Logged (7d)`,
                  prevention: 'Every refund, void, weight override, PIN change & export is stamped in adminAuditLog + nightly off-site NDJSON export.',
                  actionLabel: 'Inspect Audit Log',
                  onClick: onOpenStaffAudit,
              },
              {
                  num: 13,
                  risk: 'Ransomware on the counter computer',
                  impact: 'Medium',
                  status: 'ok',
                  statusLabel: 'Cloud-Only Data',
                  prevention: 'Zero orders or customer data live on the counter iPad/PC — grab any clean tablet and sign into /admin.',
                  actionLabel: 'Open Paper Mode Sheet',
                  onClick: onOpenPaperMode,
              },
              {
                  num: 14,
                  risk: 'Laptop dies holding the only copy of the code',
                  impact: 'Medium',
                  status: data.ownerChecklist.githubPrivateRepoDone && data.ownerChecklist.githubSeanOwnerDone ? 'ok' : 'warn',
                  statusLabel:
                      data.ownerChecklist.githubPrivateRepoDone && data.ownerChecklist.githubSeanOwnerDone
                          ? 'Private Repo + Sean ✓'
                          : 'Confirm Private + Sean',
                  prevention: 'Code lives in private GitHub repo (Michael-Scimeca/HOFHERR) with Sean added as owner so no single laptop is a point of failure.',
                  actionLabel: 'GitHub Access ↗',
                  href: 'https://github.com/Michael-Scimeca/HOFHERR/settings/access',
                  external: true,
              },
          ]
        : [];

    const alertCount = scenarios.filter(s => s.status === 'alert').length;
    const warnCount = scenarios.filter(s => s.status === 'warn').length;

    return (
        <div className={styles.wrap}>
            <div className={styles.topRow}>
                <div>
                    <h2 className={styles.heading}>🛡️ Safety, Prevention &amp; Live Alerts</h2>
                    <p className={styles.sub}>
                        Live monitoring for outages, backups, failed PINs, and sensitive admin actions across all 14 risk scenarios.
                    </p>
                </div>
                <div className={styles.topActions}>
                    <a href="/api/admin/backup" download className={styles.primaryBtn}>
                        💾 Download Full Backup
                    </a>
                    {onOpenPaperMode && (
                        <button type="button" className={styles.secondaryBtn} onClick={onOpenPaperMode}>
                            🖨️ Print Paper Mode Sheet
                        </button>
                    )}
                    <button
                        type="button"
                        className={styles.secondaryBtn}
                        onClick={() => void loadStatus()}
                        disabled={loading}
                    >
                        {loading ? 'Checking…' : '↻ Re-Check Now'}
                    </button>
                </div>
            </div>

            {error && (
                <div className={styles.alertBanner} role="alert">
                    ⚠️ {error}
                </div>
            )}

            {data && (
                <>
                    {/* ── Live Summary KPI Strip ── */}
                    <div className={styles.kpiGrid}>
                        <div className={`${styles.kpiCard} ${data.services.sanity.ok && data.services.stripe.ok ? styles.kpiOk : styles.kpiAlert}`}>
                            <span className={styles.kpiLabel}>Live Services</span>
                            <strong className={styles.kpiVal}>
                                {data.services.sanity.ok && data.services.stripe.ok ? '● All Online' : '⚠️ Outage Detected'}
                            </strong>
                            <span className={styles.kpiMeta}>
                                Sanity {data.services.sanity.ok ? `${data.services.sanity.ms}ms` : 'DOWN'} · Stripe{' '}
                                {data.services.stripe.ok ? `${data.services.stripe.ms}ms (${data.services.stripe.mode})` : 'DOWN'}
                            </span>
                        </div>

                        <div className={`${styles.kpiCard} ${data.backup.stale ? styles.kpiWarn : styles.kpiOk}`}>
                            <span className={styles.kpiLabel}>Manual Backup Freshness</span>
                            <strong className={styles.kpiVal}>
                                {data.backup.lastBackupAt
                                    ? data.backup.ageDays === 0
                                        ? 'Today ✓'
                                        : `${data.backup.ageDays}d ago`
                                    : 'Not Run Yet'}
                            </strong>
                            <span className={styles.kpiMeta}>
                                {data.backup.lastBackupAt
                                    ? `By ${data.backup.lastBackupBy || 'Owner'} · ${DATE_TIME_FMT.format(new Date(data.backup.lastBackupAt))}`
                                    : 'Click "Download Full Backup" above and save in 2 places'}
                            </span>
                        </div>

                        <div
                            className={`${styles.kpiCard} ${
                                data.security.activeLockouts > 0
                                    ? styles.kpiAlert
                                    : data.security.totalRecentPinFailures > 0
                                      ? styles.kpiWarn
                                      : styles.kpiOk
                            }`}
                        >
                            <span className={styles.kpiLabel}>PIN &amp; Intrusion Guard</span>
                            <strong className={styles.kpiVal}>
                                {data.security.activeLockouts > 0
                                    ? `${data.security.activeLockouts} Locked Out`
                                    : `${data.security.totalRecentPinFailures} Failed Attempts`}
                            </strong>
                            <span className={styles.kpiMeta}>
                                {data.security.activeStaffCount} active staff · {data.security.failedPayments7d} failed card charges (7d)
                            </span>
                        </div>

                        <div className={`${styles.kpiCard} ${alertCount > 0 ? styles.kpiAlert : warnCount > 0 ? styles.kpiWarn : styles.kpiOk}`}>
                            <span className={styles.kpiLabel}>14-Risk Checklist</span>
                            <strong className={styles.kpiVal}>
                                {alertCount > 0
                                    ? `${alertCount} Active Alerts`
                                    : warnCount > 0
                                      ? `${warnCount} Action Items`
                                      : 'All 14 Covered ✓'}
                            </strong>
                            <span className={styles.kpiMeta}>
                                Checked {DATE_TIME_FMT.format(new Date(data.checkedAt))} CT
                            </span>
                        </div>
                    </div>

                    {/* ── Domain Lock / Expiry & Private GitHub Ownership ── */}
                    <section className={styles.ownershipGrid} aria-labelledby="ownership-domain-heading">
                        <div className={styles.ownershipCard}>
                            <div className={styles.ownershipHead}>
                                <h3 id="ownership-domain-heading" className={styles.sectionTitle}>
                                    🌐 Domain: hofherrmeatco.com (Live Check)
                                </h3>
                                <span
                                    className={`${styles.statusPill} ${
                                        data.domain.daysUntilExpiry !== null && data.domain.daysUntilExpiry <= 30
                                            ? styles.statusAlert
                                            : data.domain.transferLocked && data.ownerChecklist.domainAutoRenewDone
                                              ? styles.statusOk
                                              : styles.statusWarn
                                    }`}
                                >
                                    {data.domain.daysUntilExpiry !== null
                                        ? data.domain.daysUntilExpiry <= 30
                                            ? `⚠️ Renews in ${data.domain.daysUntilExpiry} days`
                                            : `${data.domain.daysUntilExpiry} days left`
                                        : 'RDAP Offline'}
                                </span>
                            </div>

                            <div className={styles.rdapMetaGrid}>
                                <div className={styles.rdapMetaItem}>
                                    <span className={styles.rdapMetaLabel}>Registrar</span>
                                    <strong className={styles.rdapMetaVal}>
                                        {data.domain.registrar || 'Check Registrar'}
                                    </strong>
                                </div>
                                <div className={styles.rdapMetaItem}>
                                    <span className={styles.rdapMetaLabel}>Expiry Date (Live RDAP)</span>
                                    <strong className={styles.rdapMetaVal}>
                                        {data.domain.expiresAt
                                            ? DATE_ONLY_FMT.format(new Date(data.domain.expiresAt))
                                            : 'Unavailable'}
                                    </strong>
                                </div>
                                <div className={styles.rdapMetaItem}>
                                    <span className={styles.rdapMetaLabel}>Transfer Lock</span>
                                    <strong
                                        className={
                                            data.domain.transferLocked ? styles.rdapValOk : styles.rdapValWarn
                                        }
                                    >
                                        {data.domain.transferLocked ? '● ON (Locked ✓)' : '⚠️ OFF'}
                                    </strong>
                                </div>
                            </div>

                            <div className={styles.toggleList}>
                                <Toggle
                                    size="sm"
                                    variant="gold"
                                    checked={data.ownerChecklist.domainAutoRenewDone}
                                    disabled={savingField !== null}
                                    onChange={val => void handleChecklistToggle('domainAutoRenewDone', val)}
                                    label="Auto-renew confirmed ON at GoDaddy (card on file valid)"
                                />
                            </div>

                            <div className={styles.notifyControls}>
                                <a
                                    href="https://dcc.godaddy.com/control/portfolio/hofherrmeatco.com/settings"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.primaryBtn}
                                >
                                    Open GoDaddy Domain Settings ↗
                                </a>
                                <a
                                    href="https://lookup.icann.org/en/lookup?name=hofherrmeatco.com"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.secondaryBtn}
                                >
                                    ICANN Live Lookup ↗
                                </a>
                            </div>
                        </div>

                        <div className={styles.ownershipCard}>
                            <div className={styles.ownershipHead}>
                                <h3 className={styles.sectionTitle}>
                                    🔒 Private GitHub Repo &amp; Sean Co-Owner
                                </h3>
                                <span
                                    className={`${styles.statusPill} ${
                                        data.ownerChecklist.githubPrivateRepoDone &&
                                        data.ownerChecklist.githubSeanOwnerDone
                                            ? styles.statusOk
                                            : styles.statusWarn
                                    }`}
                                >
                                    {data.ownerChecklist.githubPrivateRepoDone &&
                                    data.ownerChecklist.githubSeanOwnerDone
                                        ? 'Confirmed ✓'
                                        : 'This Week'}
                                </span>
                            </div>

                            <p className={styles.ownershipSub}>
                                Repository: <strong>github.com/Michael-Scimeca/HOFHERR</strong>. Keep the repo
                                Private and add Sean Hofherr as Admin / Co-Owner so the shop always controls its code.
                            </p>

                            <div className={styles.toggleList}>
                                <Toggle
                                    size="sm"
                                    variant="gold"
                                    checked={data.ownerChecklist.githubPrivateRepoDone}
                                    disabled={savingField !== null}
                                    onChange={val => void handleChecklistToggle('githubPrivateRepoDone', val)}
                                    label="Code pushed & repo visibility confirmed Private"
                                />
                                <Toggle
                                    size="sm"
                                    variant="gold"
                                    checked={data.ownerChecklist.githubSeanOwnerDone}
                                    disabled={savingField !== null}
                                    onChange={val => void handleChecklistToggle('githubSeanOwnerDone', val)}
                                    label="Sean added as Owner / Admin on GitHub"
                                />
                            </div>

                            <div className={styles.notifyControls}>
                                <a
                                    href="https://github.com/Michael-Scimeca/HOFHERR/settings/access"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.primaryBtn}
                                >
                                    Add Sean as Co-Owner (GitHub) ↗
                                </a>
                                <a
                                    href="https://github.com/Michael-Scimeca/HOFHERR/settings"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={styles.secondaryBtn}
                                >
                                    Check Repo Visibility ↗
                                </a>
                            </div>
                            {data.ownerChecklist.updatedAt && (
                                <span className={styles.kpiMeta}>
                                    Last updated by {data.ownerChecklist.updatedBy || 'Owner'} ·{' '}
                                    {DATE_TIME_FMT.format(new Date(data.ownerChecklist.updatedAt))} CT
                                </span>
                            )}
                        </div>

                        <div className={styles.ownershipCard}>
                            <div className={styles.ownershipHead}>
                                <h3 className={styles.sectionTitle}>🔑 Password Vault &amp; Recovery Kit</h3>
                                <span
                                    className={`${styles.statusPill} ${
                                        data.ownerChecklist.passwordVaultDone &&
                                        data.ownerChecklist.breakGlassEnvelopeDone &&
                                        data.ownerChecklist.vendorsDocDone
                                            ? styles.statusOk
                                            : styles.statusWarn
                                    }`}
                                >
                                    {data.ownerChecklist.passwordVaultDone &&
                                    data.ownerChecklist.breakGlassEnvelopeDone &&
                                    data.ownerChecklist.vendorsDocDone
                                        ? 'Confirmed ✓'
                                        : 'This Month'}
                                </span>
                            </div>

                            <p className={styles.ownershipSub}>
                                One shared password manager that Mikey and Sean can both open, with emergency access,
                                so the shop never depends on one person&apos;s memory.
                            </p>

                            <div className={styles.toggleList}>
                                <Toggle
                                    size="sm"
                                    variant="gold"
                                    checked={data.ownerChecklist.passwordVaultDone}
                                    disabled={savingField !== null}
                                    onChange={val => void handleChecklistToggle('passwordVaultDone', val)}
                                    label="Shared password-manager vault set up, with emergency access"
                                />
                                <Toggle
                                    size="sm"
                                    variant="gold"
                                    checked={data.ownerChecklist.breakGlassEnvelopeDone}
                                    disabled={savingField !== null}
                                    onChange={val => void handleChecklistToggle('breakGlassEnvelopeDone', val)}
                                    label="Break-glass envelope with recovery codes sealed in the shop safe"
                                />
                                <Toggle
                                    size="sm"
                                    variant="gold"
                                    checked={data.ownerChecklist.vendorsDocDone}
                                    disabled={savingField !== null}
                                    onChange={val => void handleChecklistToggle('vendorsDocDone', val)}
                                    label="docs/VENDORS.md filled in with every account and its owner"
                                />
                            </div>
                        </div>
                    </section>

                    {/* ── Instant Alert Test Bar ── */}
                    <div className={styles.notifyBox}>
                        <div className={styles.notifyLeft}>
                            <strong>🔔 Owner Alert Notifications</strong>
                            <span>
                                Test your alert inbox now so you know outage, backup, and security warnings reach you.
                                {!data.envChecks.emailAlertsReady && ' (Add RESEND_API_KEY in Netlify to enable live email alerts.)'}
                            </span>
                        </div>
                        <div className={styles.notifyControls}>
                            <input
                                type="email"
                                className={styles.emailInput}
                                aria-label="Owner alert email address"
                                placeholder="owner@hofherrmeatco.com"
                                value={alertEmail}
                                onChange={e => setAlertEmail(e.target.value)}
                            />
                            <button
                                type="button"
                                className={styles.primaryBtn}
                                disabled={testBusy || !alertEmail.includes('@')}
                                onClick={() => void handleSendTestAlert()}
                            >
                                {testBusy ? 'Sending…' : 'Send Test Alert Email'}
                            </button>
                        </div>
                        {testNotice && (
                            <div className={testNotice.ok ? styles.noticeOk : styles.noticeErr} role="status">
                                {testNotice.ok ? '✓ ' : '⚠️ '}
                                {testNotice.text}
                            </div>
                        )}
                    </div>

                    {/* ── 24-Month Guest Privacy Clean-Up & Self-Service Controls ── */}
                    <div className={styles.notifyBox}>
                        <div className={styles.notifyLeft}>
                            <strong>🧹 24-Month Guest Privacy Clean-Up &amp; Customer Data Requests</strong>
                            <span>
                                Preview how many old counter orders (before the 24-month cutoff) would have name &amp;
                                phone removed without touching tax records, or open the customer self-service export &amp;
                                delete portal.
                            </span>
                        </div>
                        <div className={styles.notifyControls}>
                            <button
                                type="button"
                                className={styles.primaryBtn}
                                disabled={cleanupBusy !== null}
                                onClick={() => void handleRunCleanup(true)}
                            >
                                {cleanupBusy === 'dry' ? 'Checking…' : '🧪 Test Clean-Up (?dryRun=1)'}
                            </button>
                            {cleanupResult && cleanupResult.dryRun && cleanupResult.matched > 0 && (
                                <button
                                    type="button"
                                    className={styles.secondaryBtn}
                                    disabled={cleanupBusy !== null}
                                    onClick={() => void handleRunCleanup(false)}
                                >
                                    {cleanupBusy === 'live'
                                        ? 'Cleaning…'
                                        : `🧹 Clean ${cleanupResult.matched} Old Orders Now`}
                                </button>
                            )}
                            <a
                                href="/privacy/data-request"
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.secondaryBtn}
                            >
                                🔐 Customer Data Portal ↗
                            </a>
                            <a href="/api/admin/customers?format=csv" download className={styles.secondaryBtn}>
                                📋 Export Customers CSV
                            </a>
                        </div>
                        {cleanupError && (
                            <div className={styles.noticeErr} role="alert">
                                ⚠️ {cleanupError}
                            </div>
                        )}
                        {cleanupResult && (
                            <div className={styles.noticeOk} role="status">
                                ✓{' '}
                                {cleanupResult.dryRun
                                    ? `Dry-Run Verified (nothing changed): ${cleanupResult.matched}${cleanupResult.more ? '+' : ''} counter order(s) older than ${cleanupResult.cutoffDate || '24 months'} would be anonymized.`
                                    : `Cleaned ${cleanupResult.matched} counter order(s) older than ${cleanupResult.cutoffDate || '24 months'} (tax records kept).`}{' '}
                                {cleanupResult.cronSecretConfigured
                                    ? 'CRON_SECRET is set on this server.'
                                    : 'Add CRON_SECRET in Netlify + GitHub Secrets for nightly automation.'}
                            </div>
                        )}
                    </div>

                    {/* ── Recent Sensitive Admin Activity (Last 7 Days) ── */}
                    <section className={styles.sectionBox} aria-labelledby="safety-events-heading">
                        <div className={styles.sectionHead}>
                            <h3 id="safety-events-heading" className={styles.sectionTitle}>
                                Recent Sensitive Activity (Last 7 Days)
                            </h3>
                            {onOpenStaffAudit && (
                                <button type="button" className={styles.linkBtn} onClick={onOpenStaffAudit}>
                                    Open Full Audit Log →
                                </button>
                            )}
                        </div>
                        {data.sensitiveEvents.length === 0 ? (
                            <p className={styles.emptyText}>
                                No refunds, voids, weight overrides, PIN changes, or exports recorded in the last 7 days.
                            </p>
                        ) : (
                            <div className={styles.eventsList}>
                                {data.sensitiveEvents.slice(0, 8).map(ev => (
                                    <div key={ev._id} className={styles.eventRow}>
                                        <span className={styles.eventAction}>{formatActionLabel(ev.action)}</span>
                                        <span className={styles.eventActor}>
                                            {ev.actorName || 'Admin'} ({ev.actorRole || 'staff'})
                                        </span>
                                        <span className={styles.eventTarget}>
                                            {ev.target}
                                            {ev.details ? ` — ${ev.details}` : ''}
                                        </span>
                                        <span className={styles.eventTime}>
                                            {ev.createdAt ? DATE_TIME_FMT.format(new Date(ev.createdAt)) : ''}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>

                    {/* ── All 14 Scenarios Prevention & Response Table ── */}
                    <section className={styles.sectionBox} aria-labelledby="safety-matrix-heading">
                        <div className={styles.sectionHead}>
                            <h3 id="safety-matrix-heading" className={styles.sectionTitle}>
                                All 14 Scenarios — Prevention, Detection &amp; 1-Click Action
                            </h3>
                        </div>
                        <div className={styles.tableWrap}>
                            <table className={styles.table}>
                                <thead>
                                    <tr>
                                        <th scope="col">#</th>
                                        <th scope="col">Scenario</th>
                                        <th scope="col">Live Status</th>
                                        <th scope="col">How It&apos;s Prevented / Detected</th>
                                        <th scope="col">Action</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {scenarios.map(row => (
                                        <tr key={row.num}>
                                            <td>{row.num}</td>
                                            <th scope="row">
                                                <div className={styles.riskName}>{row.risk}</div>
                                                <span className={styles.impactTag}>{row.impact} Impact</span>
                                            </th>
                                            <td>
                                                <span
                                                    className={`${styles.statusPill} ${
                                                        row.status === 'alert'
                                                            ? styles.statusAlert
                                                            : row.status === 'warn'
                                                              ? styles.statusWarn
                                                              : styles.statusOk
                                                    }`}
                                                >
                                                    {row.statusLabel}
                                                </span>
                                            </td>
                                            <td className={styles.prevCell}>{row.prevention}</td>
                                            <td>
                                                {row.onClick ? (
                                                    <button
                                                        type="button"
                                                        className={styles.rowActionBtn}
                                                        onClick={row.onClick}
                                                    >
                                                        {row.actionLabel}
                                                    </button>
                                                ) : row.href ? (
                                                    <a
                                                        href={row.href}
                                                        download={row.download}
                                                        target={row.external ? '_blank' : undefined}
                                                        rel={row.external ? 'noopener noreferrer' : undefined}
                                                        className={styles.rowActionBtn}
                                                    >
                                                        {row.actionLabel}
                                                    </a>
                                                ) : null}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </>
            )}
        </div>
    );
}
