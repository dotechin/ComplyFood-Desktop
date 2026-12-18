'use client';

import { useCallback, useEffect, useState } from 'react';
import type { SimpleHaccpPlan, SimpleHaccpProfile, SimpleHaccpToday } from '@complyfood/shared';
import { apiDownload, apiGet } from '../../../lib/api';
import { SetupForm } from './setup-form';
import { TodayPanel } from './today-panel';

type Tab = 'today' | 'plan' | 'setup';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'plan', label: 'Self-control plan' },
  { id: 'setup', label: 'Setup' },
];

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function SimpleHaccpPage() {
  const [profile, setProfile] = useState<SimpleHaccpProfile | null>(null);
  const [today, setToday] = useState<SimpleHaccpToday | null>(null);
  const [plan, setPlan] = useState<SimpleHaccpPlan | null>(null);
  const [date] = useState(() => localDateString());
  const [tab, setTab] = useState<Tab>('today');
  const [loading, setLoading] = useState(true);
  const [planLoading, setPlanLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadToday = useCallback(async () => {
    setToday(await apiGet<SimpleHaccpToday>(`/simple-haccp/today?date=${date}`));
  }, [date]);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiGet<SimpleHaccpProfile | null>('/simple-haccp/profile'),
      apiGet<SimpleHaccpToday>(`/simple-haccp/today?date=${date}`),
    ])
      .then(([loadedProfile, loadedToday]) => {
        if (!active) return;
        setProfile(loadedProfile);
        setToday(loadedToday);
        if (!loadedProfile) setTab('setup');
      })
      .catch((err: Error) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [date]);

  useEffect(() => {
    if (tab !== 'plan' || !profile || plan) return;
    let active = true;
    setPlanLoading(true);
    apiGet<SimpleHaccpPlan>('/simple-haccp/plan')
      .then((loaded) => active && setPlan(loaded))
      .catch((err: Error) => active && setError(err.message))
      .finally(() => active && setPlanLoading(false));
    return () => { active = false; };
  }, [tab, profile, plan]);

  const handleSaved = async (saved: SimpleHaccpProfile) => {
    setProfile(saved);
    setPlan(null);
    setError('');
    setMessage('Simple HACCP setup saved.');
    window.dispatchEvent(new Event('complyfood:mode-changed'));
    await loadToday();
    setTab('today');
  };

  const downloadPack = () => {
    setError('');
    apiDownload('/simple-haccp/pack/pdf', 'simple-haccp-inspection-pack.pdf')
      .catch((err: Error) => setError(err.message));
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <h1 className="text-2xl font-bold text-foreground">Simple HACCP</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Simplified self-control for a small bar or caffetteria. Built around EU Commission Notice 2022/C 355/01 and your local ASL.
        </p>
        {profile ? (
          <p className="mt-1 text-sm text-muted-foreground">
            {profile.businessType} · {profile.asl}
            {profile.servesPastries ? ' · pastries' : ''}
            {profile.servesKitchenDishes ? ' · small kitchen dishes' : ''}
          </p>
        ) : null}
        <p className="mt-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-xs text-muted-foreground">
          This plan is a practical template, not an ASL approval. Ask {profile?.asl ?? 'your ASL'} before you rely on exception-only records.
        </p>
        {error ? <p role="alert" className="mt-3 rounded-md bg-danger/5 p-3 text-sm text-danger">{error}</p> : null}
        {message ? <p role="status" className="mt-3 rounded-md bg-success/5 p-3 text-sm text-success">{message}</p> : null}
        <div className="mt-4 border-b border-border">
          <nav className="-mb-px flex flex-wrap gap-1" aria-label="Simple HACCP sections">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-current={tab === item.id ? 'page' : undefined}
                className={`border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                  tab === item.id
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      </div>

      {loading ? (
        <p role="status" className="text-sm text-muted-foreground">Loading Simple HACCP…</p>
      ) : (
        <>
          {tab === 'today' && today ? (
            <TodayPanel today={today} profile={profile} onChanged={loadToday} />
          ) : null}

          {tab === 'setup' ? (
            <SetupForm profile={profile} onSaved={handleSaved} />
          ) : null}

          {tab === 'plan' ? (
            <section className="space-y-5">
              {planLoading || !plan ? (
                <p role="status" className="text-sm text-muted-foreground">
                  {profile ? 'Loading plan…' : 'Complete Setup first to build your plan.'}
                </p>
              ) : (
                <>
                  <div className="rounded-lg border border-border bg-card p-5 shadow-card">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Simplified self-control plan</p>
                        <h2 className="mt-1 text-xl font-bold text-foreground">{plan.title}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">{plan.subtitle}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Generated {new Date(plan.generatedAt).toLocaleString()}. The inspection pack also includes your daily confirmations and deviations.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 print:hidden">
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="h-10 rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-muted"
                        >
                          Print plan
                        </button>
                        <button
                          type="button"
                          onClick={downloadPack}
                          className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
                        >
                          Download inspection pack (PDF)
                        </button>
                      </div>
                    </div>
                  </div>
                  {plan.sections.map((section) => (
                    <section key={section.key} className="rounded-lg border border-border bg-card p-5 shadow-card">
                      <h3 className="text-base font-semibold text-foreground">{section.title}</h3>
                      <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
                        {section.items.map((item, index) => (
                          <li key={`${section.key}-${index}`} className="flex items-start gap-2">
                            <span aria-hidden="true" className="text-primary">•</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                  <p className="rounded-md border border-warning/40 bg-warning/5 p-4 text-sm text-muted-foreground">
                    {plan.disclaimer}
                  </p>
                </>
              )}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
