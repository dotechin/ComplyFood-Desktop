'use client';

import { useEffect, useState } from 'react';
import { LogStatus, type LogEntry } from '@complyfood/shared';
import { Button, TextField } from '@complyfood/ui';
import { apiGet, apiPatch } from '../../../lib/api';

type Check = LogEntry & { scheduleKey: string | null };
type CheckDraft = { temperature: string; exceptionReason: string; correctiveAction: string };

export default function DailyChecksPage() {
  const [date, setDate] = useState('');
  const [timezone, setTimezone] = useState('');
  const [checks, setChecks] = useState<Check[]>([]);
  const [drafts, setDrafts] = useState<Record<string, CheckDraft>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refresh = async (targetDate: string) => {
    const result = await apiGet<Check[]>(`/logs/daily-checks?date=${encodeURIComponent(targetDate)}`);
    setChecks(result);
    setDrafts((current) => {
      const next = { ...current };
      for (const check of result) {
        next[check.id] ??= { temperature: '', exceptionReason: '', correctiveAction: '' };
      }
      return next;
    });
  };

  useEffect(() => {
    let active = true;
    apiGet<{ date: string; timezone: string }>('/automation/daily-check-date')
      .then(async (result) => {
        if (!active) return;
        setDate(result.date);
        setTimezone(result.timezone);
        await refresh(result.date);
      })
      .catch((err: Error) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  const updateDraft = (id: string, field: keyof CheckDraft, value: string) => {
    setDrafts((current) => ({
      ...current,
      [id]: { ...(current[id] ?? { temperature: '', exceptionReason: '', correctiveAction: '' }), [field]: value },
    }));
  };

  const submit = async (check: Check) => {
    const draft = drafts[check.id];
    setBusy(check.id);
    setError('');
    setMessage('');
    try {
      await apiPatch(`/logs/${check.id}/complete-daily-check`, {
        performed: true,
        temperature: Number(draft.temperature),
        exceptionReason: draft.exceptionReason,
        correctiveAction: draft.correctiveAction,
      });
      await refresh(date);
      setMessage(`${check.fields['Workstation / unit']} check recorded.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record the check');
    } finally {
      setBusy(null);
    }
  };

  const pending = checks.filter((check) => check.status === LogStatus.PENDING);
  const completed = checks.filter((check) => check.status !== LogStatus.PENDING);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Daily Checks</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Only record checks that were actually performed. A check stays pending until someone enters the actual reading and confirms it.
        </p>
        {date && (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect width="18" height="18" x="3" y="4" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            {date} · {timezone}
          </p>
        )}
        {error && (
          <div role="alert" className="mt-4 flex items-center gap-2.5 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-sm text-danger">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" />
            </svg>
            {error}
          </div>
        )}
        {message && (
          <div role="status" className="mt-4 flex items-center gap-2.5 rounded-xl border border-success/20 bg-success/5 px-4 py-3 text-sm text-success">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            {message}
          </div>
        )}
      </header>

      {loading ? (
        <div className="rounded-3xl border border-border/70 bg-card p-6 shadow-card">
          <p role="status" className="text-sm text-muted-foreground">Loading scheduled checks…</p>
        </div>
      ) : (
        <>
          <section aria-labelledby="pending-checks-heading" className="rounded-3xl border border-border/70 bg-card p-6 shadow-card">
            <h2 id="pending-checks-heading" className="mb-5 flex items-center gap-3 text-base font-semibold text-foreground">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-warning/10 text-warning">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" />
                </svg>
              </span>
              Pending and overdue
              <span className="rounded-full bg-warning/10 px-2.5 py-0.5 text-xs font-semibold text-warning">{pending.length}</span>
            </h2>
            {pending.length === 0 && (
              <div className="rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center">
                <p className="text-sm font-medium text-foreground">No pending checks for today.</p>
              </div>
            )}
            <div className="space-y-4">
              {pending.map((check) => {
                const draft = drafts[check.id] ?? { temperature: '', exceptionReason: '', correctiveAction: '' };
                const overdue = String(check.fields.scheduledDate) < date;
                return (
                  <article key={check.id} className="space-y-4 rounded-2xl border border-border/70 bg-muted/40 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-foreground">{check.fields['Workstation / unit']}</h3>
                        <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z" />
                          </svg>
                          Limit: ≤ {check.fields.limit}°C
                        </p>
                      </div>
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                          overdue
                            ? 'bg-danger/10 text-danger ring-danger/20'
                            : 'bg-warning/10 text-warning ring-warning/20'
                        }`}
                      >
                        {overdue ? `Overdue · ${check.fields.scheduledDate}` : 'Pending'}
                      </span>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <TextField
                        id={`temperature-${check.id}`}
                        label="Actual temperature (°C)"
                        type="number"
                        step="0.1"
                        value={draft.temperature}
                        onChange={(event) => updateDraft(check.id, 'temperature', event.target.value)}
                      />
                      <TextField
                        id={`exception-${check.id}`}
                        label="Exception (if applicable)"
                        value={draft.exceptionReason}
                        onChange={(event) => updateDraft(check.id, 'exceptionReason', event.target.value)}
                        maxLength={2000}
                      />
                      <TextField
                        id={`corrective-${check.id}`}
                        label="Corrective action (if applicable)"
                        value={draft.correctiveAction}
                        onChange={(event) => updateDraft(check.id, 'correctiveAction', event.target.value)}
                        maxLength={2000}
                      />
                    </div>
                    <Button
                      disabled={busy === check.id || !draft.temperature.trim()}
                      onClick={() => void submit(check)}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                      {busy === check.id ? 'Saving…' : 'Confirm check performed'}
                    </Button>
                  </article>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="completed-checks-heading" className="rounded-3xl border border-border/70 bg-card p-6 shadow-card">
            <h2 id="completed-checks-heading" className="mb-5 flex items-center gap-3 text-base font-semibold text-foreground">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-success/10 text-success">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              Completed recently
              <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-foreground">{completed.length}</span>
            </h2>
            {completed.length === 0 && (
              <div className="rounded-2xl border border-dashed border-border bg-muted/30 px-4 py-8 text-center">
                <p className="text-sm font-medium text-foreground">No checks confirmed recently</p>
                <p className="mt-1 text-xs text-muted-foreground">No checks have been confirmed in the last seven days.</p>
              </div>
            )}
            <div className="space-y-3">
              {completed.map((check) => (
                <article
                  key={check.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-muted/40 p-4"
                >
                  <div className="min-w-0">
                    <h3 className="font-semibold text-foreground">{check.fields['Workstation / unit']}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {check.fields.temperature}°C · confirmed {check.submittedAt ? new Date(check.submittedAt).toLocaleString() : ''}
                      {check.submittedBy ? ` · user ${check.submittedBy}` : ''}
                    </p>
                    {check.exceptionReason && <p className="mt-1 text-sm text-danger">Exception: {check.exceptionReason}</p>}
                    {check.fields['Corrective action'] && (
                      <p className="mt-1 text-sm text-muted-foreground">Corrective action: {check.fields['Corrective action']}</p>
                    )}
                  </div>
                  <span className="inline-flex rounded-full bg-success/10 px-2.5 py-1 text-xs font-semibold text-success ring-1 ring-inset ring-success/20">
                    {String(check.fields.scheduledDate) < date ? `Completed late · ${check.fields.scheduledDate}` : 'Completed'}
                  </span>
                </article>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
