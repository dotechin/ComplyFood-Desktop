'use client';

import { useState } from 'react';
import { LogType, type SimpleHaccpProfile, type SimpleHaccpToday } from '@complyfood/shared';
import { apiPatch, apiPost } from '../../../lib/api';

const FIELD_CLASSES = 'w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground';
const DISPOSITIONS = ['N/A', 'Retained', 'Reworked', 'Discarded'];

function formatDateTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function TodayPanel({
  today,
  profile,
  onChanged,
}: {
  today: SimpleHaccpToday;
  profile: SimpleHaccpProfile | null;
  onChanged: () => Promise<void>;
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [description, setDescription] = useState('');
  const [correction, setCorrection] = useState('');
  const [disposition, setDisposition] = useState('N/A');
  const [preventative, setPreventative] = useState('');
  const [deviationBusy, setDeviationBusy] = useState(false);
  const [deviationMessage, setDeviationMessage] = useState('');

  const allChecked = today.checks.every((check) => checked[check.key]);

  const confirm = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiPost('/simple-haccp/confirm', {
        date: today.date,
        checks: today.checks.filter((check) => checked[check.key]).map((check) => check.key),
        note,
      });
      setChecked({});
      setNote('');
      await onChanged();
      setMessage('Today\'s check is recorded. Thank you.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record the daily check');
    } finally {
      setBusy(false);
    }
  };

  const recordDeviation = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setDeviationMessage('');
    const desc = description.trim();
    const corr = correction.trim();
    if (!desc) {
      setError('Describe the problem.');
      return;
    }
    if (!corr) {
      setError('Describe what you did immediately to correct the problem.');
      return;
    }
    setDeviationBusy(true);
    try {
      const created = await apiPost<{ id: string }>('/logs', {
        type: LogType.INCIDENT,
        fields: {
          'Simple HACCP': 'Deviation',
          Date: today.date,
          'Description of deviation / problem': desc,
          'Immediate correction taken': corr,
          'Product disposition': disposition,
          ...(preventative.trim() ? { 'Preventative action to avoid repeat': preventative.trim() } : {}),
        },
      });
      await apiPatch(`/logs/${created.id}/confirm`, {});
      setDescription('');
      setCorrection('');
      setDisposition('N/A');
      setPreventative('');
      await onChanged();
      setDeviationMessage('Deviation recorded with the correction you entered.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record the deviation');
    } finally {
      setDeviationBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Daily self-check — {today.date}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Tick each check only after you have really done it. The app records your confirmation, who confirmed it and when.
            </p>
          </div>
          {profile ? (
            <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{profile.asl}</span>
          ) : null}
        </div>

        {!profile ? (
          <p className="mt-4 rounded-md border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            Complete Setup first to build your simplified plan and daily check.
          </p>
        ) : today.confirmed ? (
          <div className="mt-4 rounded-md border border-success/30 bg-success/5 p-4">
            <p className="font-medium text-success">Today&apos;s check is recorded</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Confirmed {formatDateTime(today.confirmed.submittedAt)}.
            </p>
            <ul className="mt-3 space-y-1 text-sm text-foreground">
              {today.confirmed.checks.map((label) => (
                <li key={label} className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-0.5 text-success">✓</span>
                  <span>{label}</span>
                </li>
              ))}
            </ul>
            {today.confirmed.note ? (
              <p className="mt-2 text-sm text-muted-foreground">Note: {today.confirmed.note}</p>
            ) : null}
            <p className="mt-3 text-xs text-muted-foreground">
              If something goes wrong later today, record a problem below.
            </p>
          </div>
        ) : (
          <form onSubmit={confirm} className="mt-4 space-y-4">
            <ul className="space-y-3">
              {today.checks.map((check) => (
                <li key={check.key}>
                  <label className="flex items-start gap-3 rounded-md border border-border bg-muted/30 p-3">
                    <input
                      type="checkbox"
                      checked={Boolean(checked[check.key])}
                      onChange={(event) => setChecked((current) => ({ ...current, [check.key]: event.target.checked }))}
                      className="mt-1 h-4 w-4 rounded border-input text-primary focus:ring-primary"
                    />
                    <span>
                      <span className="block text-sm font-medium text-foreground">{check.label}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{check.hint}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <label className="block text-sm font-medium text-foreground">
              Optional note
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={2000}
                className="mt-1 h-20 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground"
                placeholder="For example: delivery arrived at 8:00, or a unit was checked after defrosting"
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={busy || !allChecked}
                className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
              >
                {busy ? 'Saving…' : 'Confirm today\'s check'}
              </button>
              {!allChecked ? (
                <p className="text-sm text-muted-foreground">Tick every check to confirm. If a check failed, record a deviation below.</p>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">
              The app does not invent temperature readings or fill in results. It only records what you confirm.
            </p>
            {message ? <p role="status" className="text-sm text-success">{message}</p> : null}
          </form>
        )}
        {error ? <p role="alert" className="mt-3 text-sm text-danger">{error}</p> : null}
      </section>

      <section className="rounded-lg border border-border bg-card p-5 shadow-card">
        <h2 className="text-lg font-semibold text-foreground">Record a problem or deviation</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Use this when something is outside its limit or a hygiene rule was not met. Record what happened, what you did and what happened to the food.
        </p>
        <form onSubmit={recordDeviation} className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="block text-sm font-medium text-foreground md:col-span-2">
            Description of deviation / problem *
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={2000}
              required
              className={`mt-1 ${FIELD_CLASSES}`}
              placeholder="For example: kitchen fridge showed 8°C this morning"
            />
          </label>
          <label className="block text-sm font-medium text-foreground md:col-span-2">
            Immediate correction taken *
            <input
              value={correction}
              onChange={(event) => setCorrection(event.target.value)}
              maxLength={2000}
              required
              className={`mt-1 ${FIELD_CLASSES}`}
              placeholder="For example: moved food to the working fridge, called technician"
            />
          </label>
          <label className="block text-sm font-medium text-foreground">
            Food disposition
            <select
              value={disposition}
              onChange={(event) => setDisposition(event.target.value)}
              className={`mt-1 ${FIELD_CLASSES}`}
            >
              {DISPOSITIONS.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-foreground">
            Prevention (optional)
            <input
              value={preventative}
              onChange={(event) => setPreventative(event.target.value)}
              maxLength={2000}
              className={`mt-1 ${FIELD_CLASSES}`}
              placeholder="How to avoid a repeat"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3 md:col-span-2">
            <button
              type="submit"
              disabled={deviationBusy}
              className="h-10 rounded-md border border-danger/40 bg-card px-4 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-60"
            >
              {deviationBusy ? 'Saving…' : 'Save deviation'}
            </button>
            {deviationMessage ? <p role="status" className="text-sm text-success">{deviationMessage}</p> : null}
          </div>
        </form>
        {today.recentDeviations.length > 0 ? (
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-foreground">Recent deviations</h3>
            <ul className="mt-2 space-y-2">
              {today.recentDeviations.map((deviation) => (
                <li key={deviation.id} className="rounded-md border border-border bg-muted/30 p-3 text-sm">
                  <p className="font-medium text-foreground">
                    {String(deviation.fields['Description of deviation / problem'] ?? 'Deviation')}
                  </p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(deviation.createdAt)}</p>
                  {deviation.fields['Immediate correction taken'] ? (
                    <p className="mt-1 text-muted-foreground">Correction: {String(deviation.fields['Immediate correction taken'])}</p>
                  ) : null}
                </li>
              ))}
            </ul>
            <a href="/logs?type=incident" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">
              Open all deviations
            </a>
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">No deviations recorded.</p>
        )}
      </section>

      {today.recentConfirmations.length > 0 ? (
        <section className="rounded-lg border border-border bg-card p-5 shadow-card">
          <h2 className="text-sm font-semibold text-foreground">Recent daily confirmations</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {today.recentConfirmations.map((item) => (
              <li key={item.id} className="rounded-full bg-success/10 px-3 py-1 text-xs font-medium text-success">
                {item.date}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
