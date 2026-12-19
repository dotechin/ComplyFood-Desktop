'use client';

import { useEffect, useMemo, useState } from 'react';
import { LogStatus, LogType, type LogEntry } from '@complyfood/shared';
import { apiDelete, apiGet, apiPatch, apiPost } from '../../../lib/api';
import { ActionButton, CheckIcon, CloseIcon, SaveIcon } from '../../../components/icon-button';
import { CLEANING_AREA_FIELD, CLEANING_DATE_FIELD, CleaningSchedule, todayIso, weekStartOf } from './cleaning-schedule';
import { CHECKLIST_DATE_FIELD, CHECKLIST_ITEM_FIELD, HygieneChecklist } from './hygiene-checklist';
import { IncidentLog, type IncidentInput } from './incident-log';
import { logTypeFromSearch } from './log-type-from-search';
import { TEMPERATURE_UNITS, TemperatureLog, type TemperatureUnit } from './temperature-log';

const TYPE_LABELS: Record<LogType, string> = {
  [LogType.TEMPERATURE]: 'Temperature',
  [LogType.CLEANING]: 'Cleaning',
  [LogType.RECEIVING]: 'Goods Receipt',
  [LogType.CHECKLIST]: 'Checklist',
  [LogType.INCIDENT]: 'Incident',
};

// Each tab maps to a sheet of the HACCP European standard package
// (EC 852/2004 & Codex Alimentarius General Principles of Food Hygiene).
const TYPE_STANDARDS: Record<LogType, string> = {
  [LogType.TEMPERATURE]: 'Temperature Log',
  [LogType.CLEANING]: 'Cleaning & Disinfection Schedule',
  [LogType.RECEIVING]: 'Sheet 1 — Goods Receipt prerequisite check',
  [LogType.CHECKLIST]: 'Prerequisite hygiene checklist',
  [LogType.INCIDENT]: 'Corrective Action & Deviation Log',
};

type FieldOption = { value: string; label: string };

type FieldDef = {
  name: string;
  label: string;
  displayLabel?: string;
  type: 'text' | 'textarea' | 'number' | 'select' | 'checkbox';
  placeholder?: string;
  required?: boolean;
  options?: FieldOption[];
  unit?: string;
  help?: string;
  full?: boolean;
};

const FIELD_DEFS: Record<LogType, FieldDef[]> = {
  [LogType.TEMPERATURE]: [
    {
      name: 'target',
      label: 'Target (critical limit)',
      displayLabel: 'Critical limit',
      type: 'select',
      options: [
        { value: 'Chilled ≤ 4°C', label: 'Chilled ≤ 4°C' },
        { value: 'Frozen ≤ -18°C', label: 'Frozen ≤ -18°C' },
        { value: 'Hot holding ≥ 63°C', label: 'Hot holding ≥ 63°C' },
        { value: 'Cooking core ≥ 75°C for 30s', label: 'Cooking ≥ 75°C for 30s' },
      ],
    },
    { name: 'temperature', label: 'Measured temperature', displayLabel: 'Temperature', type: 'number', unit: '°C', placeholder: '4', required: true },
    {
      name: 'corrective',
      label: 'Corrective action / comments',
      displayLabel: 'Corrective action / notes',
      type: 'textarea',
      placeholder: 'If outside the critical limit',
      full: true,
    },
  ],
  [LogType.CLEANING]: [],
  [LogType.RECEIVING]: [
    { name: 'supplier', label: 'Supplier', type: 'text', placeholder: 'e.g. Fresh Dairy Co.', required: true },
    { name: 'product', label: 'Product', type: 'text', placeholder: 'e.g. Pasteurised cream', required: true },
    { name: 'batch', label: 'Batch / lot number', type: 'text', placeholder: 'e.g. LOT-2291' },
    {
      name: 'temperature',
      label: 'Delivery temperature',
      type: 'number',
      unit: '°C',
      placeholder: '4',
      help: 'Chilled ≤ 5°C · Frozen ≤ -18°C',
    },
    {
      name: 'condition',
      label: 'Packaging condition',
      type: 'select',
      options: [
        { value: 'Acceptable', label: 'Acceptable' },
        { value: 'Damaged packaging', label: 'Damaged packaging' },
        { value: 'Rejected', label: 'Rejected' },
      ],
    },
  ],
  [LogType.CHECKLIST]: [],
  [LogType.INCIDENT]: [],
};

type FieldValues = Record<string, string | boolean>;

function emptyValues(defs: FieldDef[]): FieldValues {
  const values: FieldValues = {};
  for (const def of defs) {
    if (def.type === 'checkbox') {
      values[def.name] = false;
    } else if (def.type === 'select') {
      values[def.name] = def.options?.[0]?.value ?? '';
    } else {
      values[def.name] = '';
    }
  }
  return values;
}

function buildFields(defs: FieldDef[], values: FieldValues) {
  const fields: Record<string, unknown> = {};
  for (const def of defs) {
    const raw = values[def.name];
    if (def.type === 'checkbox') {
      fields[def.label] = Boolean(raw);
      continue;
    }
    const str = typeof raw === 'string' ? raw.trim() : '';
    if (!str) {
      if (def.required) {
        throw new Error(`${def.label} is required.`);
      }
      continue;
    }
    fields[def.label] = def.type === 'number' && def.unit ? `${str} ${def.unit}` : str;
  }
  return fields;
}

function formatValue(value: unknown) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function buildLogsPath(filters: { type: string; status: string; dateFrom: string; dateTo: string }) {
  const params = new URLSearchParams();
  if (filters.type) params.set('type', filters.type);
  if (filters.status) params.set('status', filters.status);
  if (filters.dateFrom) params.set('dateFrom', filters.dateFrom);
  if (filters.dateTo) params.set('dateTo', filters.dateTo);
  const query = params.toString();
  return query ? `/logs?${query}` : '/logs';
}

function readingStamp(date = new Date()) {
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${time} (${date.getHours() < 12 ? 'AM' : 'PM'})`;
}

function defaultTarget(unit: string, units: TemperatureUnit[]) {
  return units.find((option) => option.value === unit)?.category === 'freezer'
    ? 'Frozen ≤ -18°C'
    : 'Chilled ≤ 4°C';
}

const FIELD_CLASSES = 'w-full rounded-xl border border-input bg-card px-3 py-2 text-sm text-foreground';

export default function LogsPage() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeType, setActiveType] = useState<LogType>(LogType.TEMPERATURE);
  const [filterStatus, setFilterStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [temperatureUnits, setTemperatureUnits] = useState<TemperatureUnit[]>(() =>
    [...TEMPERATURE_UNITS].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' })),
  );
  const [openingDays, setOpeningDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [temperatureUnit, setTemperatureUnit] = useState<string>(() =>
    [...TEMPERATURE_UNITS].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))[0].value,
  );
  const [temperatureYear, setTemperatureYear] = useState(new Date().getFullYear());
  const [cleaningWeek, setCleaningWeek] = useState(() => weekStartOf(new Date()));
  const [cleaningBusy, setCleaningBusy] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<FieldValues>(() => emptyValues(FIELD_DEFS[LogType.TEMPERATURE]));
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [cleaningMessage, setCleaningMessage] = useState('');

  const activeDefs = FIELD_DEFS[activeType];
  const hasEntryList = activeType === LogType.RECEIVING;
  const isTickSheet = activeType === LogType.CLEANING || activeType === LogType.CHECKLIST;
  const selectedTemperatureUnit = temperatureUnits.some((option) => option.value === temperatureUnit)
    ? temperatureUnit
    : temperatureUnits[0].value;

  useEffect(() => {
    let active = true;
    apiGet<{ units: TemperatureUnit[]; openingDays: number[] }>('/automation/temperature-settings')
      .then((settings) => {
        if (!active) return;
        if (settings.units.length) {
          const sorted = [...settings.units].sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }));
          setTemperatureUnits(sorted);
          setTemperatureUnit(sorted[0].value);
          setFormValues((prev) => ({ ...prev, target: defaultTarget(sorted[0].value, sorted) }));
        }
        setOpeningDays(settings.openingDays);
      })
      .catch((err: Error) => active && setError(err.message));
    return () => { active = false; };
  }, []);

  const filters = useMemo(
    () => (hasEntryList
      ? { type: activeType, status: filterStatus, dateFrom, dateTo }
      : { type: activeType, status: '', dateFrom: '', dateTo: '' }),
    [activeType, dateFrom, dateTo, filterStatus, hasEntryList],
  );

  const refreshLogs = async () => {
    const entries = await apiGet<LogEntry[]>(buildLogsPath(filters));
    setLogs(entries);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);

    const loadLogs = async () => {
      try {
        setError('');
        const entries = await apiGet<LogEntry[]>(buildLogsPath(filters));
        if (active) {
          setLogs(entries);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load logs');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void loadLogs();

    return () => {
      active = false;
    };
  }, [filters]);

  const selectType = (type: LogType) => {
    setActiveType(type);
    setLogs([]);
    setFormValues(
      type === LogType.TEMPERATURE
        ? { ...emptyValues(FIELD_DEFS[type]), target: defaultTarget(selectedTemperatureUnit, temperatureUnits) }
        : emptyValues(FIELD_DEFS[type]),
    );
    setError('');
    setMessage('');
    setCleaningMessage('');
  };

  useEffect(() => {
    const requestedType = logTypeFromSearch(window.location.search);
    if (!requestedType) return;
    setActiveType(requestedType);
    setFormValues(
      requestedType === LogType.TEMPERATURE
        ? { ...emptyValues(FIELD_DEFS[requestedType]), target: defaultTarget(TEMPERATURE_UNITS[0].value, TEMPERATURE_UNITS) }
        : emptyValues(FIELD_DEFS[requestedType]),
    );
  }, []);

  useEffect(() => {
    setFormValues((prev) => ({ ...prev, target: defaultTarget(selectedTemperatureUnit, temperatureUnits) }));
  }, [selectedTemperatureUnit, temperatureUnits]);

  const selectTemperatureUnit = (unit: string) => {
    setTemperatureUnit(unit);
    setFormValues((prev) => ({ ...prev, target: defaultTarget(unit, temperatureUnits) }));
  };

  const setFieldValue = (name: string, value: string | boolean) => {
    setFormValues((prev) => ({ ...prev, [name]: value }));
  };

  const run = async (
    action: () => Promise<void>,
    success: string,
    failure: string,
    setSuccessMessage: (value: string) => void = setMessage,
  ) => {
    try {
      setError('');
      setSuccessMessage('');
      await action();
      await refreshLogs();
      setSuccessMessage(success);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
      return false;
    }
  };

  const createLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const created = await run(
      async () => {
        const fields = buildFields(activeDefs, formValues);
        await apiPost<LogEntry>('/logs', {
          type: activeType,
          fields:
            activeType === LogType.TEMPERATURE
              ? { Reading: readingStamp(), 'Workstation / unit': selectedTemperatureUnit, ...fields }
              : fields,
        });
      },
      `${TYPE_LABELS[activeType]} entry created.`,
      'Unable to create log entry',
    );
    if (created) {
      setFormValues(
        activeType === LogType.TEMPERATURE
          ? { ...emptyValues(activeDefs), target: defaultTarget(selectedTemperatureUnit, temperatureUnits) }
          : emptyValues(activeDefs),
      );
    }
    setSaving(false);
  };

  const createIncident = async (fields: IncidentInput) => {
    if (!fields['Description of deviation / problem'].trim()) {
      setError('Describe the deviation or problem.');
      return false;
    }
    setSaving(true);
    const trimmed = Object.fromEntries(
      Object.entries(fields)
        .map(([key, value]) => [key, value.trim()])
        .filter(([, value]) => value),
    );
    const created = await run(
      async () => {
        await apiPost<LogEntry>('/logs', { type: LogType.INCIDENT, fields: trimmed });
      },
      'Deviation recorded.',
      'Unable to record the deviation',
    );
    setSaving(false);
    return created;
  };

  const sheetFields = (type: LogType) =>
    type === LogType.CHECKLIST
      ? { row: CHECKLIST_ITEM_FIELD, date: CHECKLIST_DATE_FIELD, noun: 'checklist item' }
      : { row: CLEANING_AREA_FIELD, date: CLEANING_DATE_FIELD, noun: 'cleaning check' };

  const tickSheet = async (type: LogType, row: string, date: string) => {
    const fields = sheetFields(type);
    setCleaningBusy(`${row}|${date}`);
    await run(
      async () => {
        await apiPost<LogEntry>('/logs', { type, fields: { [fields.row]: row, [fields.date]: date } });
      },
      `${row} marked as done.`,
      `Unable to save the ${fields.noun}`,
      setCleaningMessage,
    );
    setCleaningBusy(null);
  };

  const undoSheet = async (entry: LogEntry) => {
    const fields = sheetFields(entry.type);
    setCleaningBusy(`${entry.fields[fields.row]}|${entry.fields[fields.date]}`);
    await run(
      () => apiDelete(`/logs/${entry.id}`),
      `${fields.noun[0].toUpperCase()}${fields.noun.slice(1)} removed.`,
      `Unable to remove the ${fields.noun}`,
      setCleaningMessage,
    );
    setCleaningBusy(null);
  };

  const confirmLog = (id: string) =>
    void run(() => apiPatch<LogEntry>(`/logs/${id}/confirm`, {}).then(() => undefined), 'Log entry confirmed.', 'Unable to confirm log entry');

  const cancelLog = (id: string) =>
    void run(() => apiDelete(`/logs/${id}`), 'Pending entry cancelled.', 'Unable to cancel log entry');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">Daily Logs</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Record and review temperature, cleaning, goods receipt, checklist and incident logs.
        </p>
        {error && (
          <div role="alert" className="mt-4 flex items-center gap-2.5 rounded-xl border border-danger/20 bg-danger/5 px-4 py-3 text-sm text-danger">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" />
            </svg>
            {error}
          </div>
        )}
        {message && !isTickSheet && (
          <div role="status" className="mt-4 flex items-center gap-2.5 rounded-xl border border-success/20 bg-success/5 px-4 py-3 text-sm text-success">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            {message}
          </div>
        )}
      </div>

      <div className="rounded-3xl border border-border/70 bg-card p-2 shadow-card">
        <nav className="flex flex-wrap gap-1" aria-label="Log categories">
          {Object.values(LogType).map((type) => {
            const isActive = type === activeType;
            return (
              <button
                key={type}
                type="button"
                onClick={() => selectType(type)}
                aria-current={isActive ? 'page' : undefined}
                className={`rounded-2xl px-4 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {TYPE_LABELS[type]}
              </button>
            );
          })}
        </nav>
      </div>

      {activeType === LogType.TEMPERATURE && (
        <TemperatureLog
          units={temperatureUnits}
          unit={selectedTemperatureUnit}
          year={temperatureYear}
          openingDays={openingDays}
          onUnitChange={selectTemperatureUnit}
          onYearChange={setTemperatureYear}
        />
      )}

      {!hasEntryList && activeType !== LogType.TEMPERATURE && loading && (
        <p role="status" className="sr-only">Loading…</p>
      )}

      {isTickSheet && (
        <>
          {activeType === LogType.CLEANING ? (
            <CleaningSchedule
              logs={logs}
              weekStart={cleaningWeek}
              today={todayIso()}
              busyKey={cleaningBusy}
              onWeekChange={setCleaningWeek}
              onTick={(area, date) => void tickSheet(LogType.CLEANING, area, date)}
              onUndo={(entry) => void undoSheet(entry)}
            />
          ) : (
            <HygieneChecklist
              logs={logs}
              weekStart={cleaningWeek}
              today={todayIso()}
              busyKey={cleaningBusy}
              onWeekChange={setCleaningWeek}
              onTick={(check, date) => void tickSheet(LogType.CHECKLIST, check, date)}
              onUndo={(entry) => void undoSheet(entry)}
            />
          )}
          <p role="status" aria-live="polite" aria-atomic="true" className="h-5 overflow-hidden text-sm leading-5 text-transparent">
            {cleaningMessage}
          </p>
        </>
      )}

      {activeType === LogType.INCIDENT && (
        <IncidentLog logs={logs} saving={saving} onCreate={createIncident} onConfirm={confirmLog} onCancel={cancelLog} />
      )}

      {activeDefs.length > 0 && (
        <form onSubmit={createLog} className="space-y-5 rounded-3xl border border-border/70 bg-card p-6 shadow-card">
          <div>
            <h2 className="text-xl font-semibold text-foreground">
              {activeType === LogType.TEMPERATURE ? 'Record a reading' : `New ${TYPE_LABELS[activeType].toLowerCase()} entry`}
            </h2>
            {activeType !== LogType.TEMPERATURE && <p className="mt-1.5 text-sm text-muted-foreground">{TYPE_STANDARDS[activeType]}</p>}
          </div>

          <div className="flex flex-wrap items-end gap-4">
            <div className="grid flex-1 gap-4 md:grid-cols-3">
              {activeDefs.map((def) => {
                const fieldId = `field-${def.name}`;
                const isFull = def.full || def.type === 'textarea';

                if (def.type === 'checkbox') {
                  return (
                    <label
                      key={def.name}
                      htmlFor={fieldId}
                      className={`flex items-center gap-2 text-sm font-medium text-foreground ${activeType === LogType.CHECKLIST ? 'col-span-full justify-center' : ''}`}
                    >
                      <input
                        id={fieldId}
                        type="checkbox"
                        checked={Boolean(formValues[def.name])}
                        onChange={(e) => setFieldValue(def.name, e.target.checked)}
                        className="h-4 w-4 rounded border-input text-primary focus:ring-primary"
                      />
                      {def.displayLabel ?? def.label}
                    </label>
                  );
                }

                return (
                  <div key={def.name} className={isFull ? 'md:col-span-3' : ''}>
                    <label htmlFor={fieldId} className="mb-1 block text-sm font-medium text-foreground">
                      {def.displayLabel ?? def.label}
                      {def.required && <span className="ml-0.5 text-danger">*</span>}
                    </label>

                    {def.type === 'textarea' && (
                      <textarea
                        id={fieldId}
                        value={String(formValues[def.name] ?? '')}
                        onChange={(e) => setFieldValue(def.name, e.target.value)}
                        placeholder={def.placeholder}
                        className={`h-16 ${FIELD_CLASSES}`}
                      />
                    )}

                    {def.type === 'select' && (
                      <select
                        id={fieldId}
                        value={String(formValues[def.name] ?? '')}
                        onChange={(e) => setFieldValue(def.name, e.target.value)}
                        className={FIELD_CLASSES}
                      >
                        {!def.options?.some((option) => option.value === '') && (
                          <option value="">Select an option</option>
                        )}
                        {def.options?.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    )}

                    {(def.type === 'text' || def.type === 'number') && (
                      <div className="relative">
                        <input
                          id={fieldId}
                          type={def.type === 'number' ? 'number' : 'text'}
                          step={def.type === 'number' ? 'any' : undefined}
                          value={String(formValues[def.name] ?? '')}
                          onChange={(e) => setFieldValue(def.name, e.target.value)}
                          placeholder={def.placeholder}
                          className={`${FIELD_CLASSES} ${def.unit ? 'pr-12' : ''}`}
                        />
                        {def.unit && (
                          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                            {def.unit}
                          </span>
                        )}
                      </div>
                    )}

                    {def.help && <p className="mt-1 text-xs text-muted-foreground">{def.help}</p>}
                  </div>
                );
              })}
            </div>
            <div className={activeType === LogType.TEMPERATURE || activeType === LogType.CHECKLIST ? 'basis-full flex justify-center' : ''}>
              <ActionButton
                type="submit"
                variant="primary"
                icon={<SaveIcon />}
                label={activeType === LogType.TEMPERATURE ? 'Save reading' : `Create ${TYPE_LABELS[activeType].toLowerCase()} entry`}
                busy={saving}
                busyLabel="Saving…"
              />
            </div>
          </div>
        </form>
      )}

      {hasEntryList && (
        <>
          <div className="grid gap-4 rounded-3xl border border-border/70 bg-card p-6 shadow-card md:grid-cols-3">
            <div>
              <label htmlFor="filterStatus" className="mb-1 block text-sm font-medium text-foreground">
                Status
              </label>
              <select id="filterStatus" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={FIELD_CLASSES}>
                <option value="">All statuses</option>
                {Object.values(LogStatus)
                  .filter((status) => status !== LogStatus.OVERRIDDEN)
                  .map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label htmlFor="dateFrom" className="mb-1 block text-sm font-medium text-foreground">
                From
              </label>
              <input id="dateFrom" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={FIELD_CLASSES} />
            </div>
            <div>
              <label htmlFor="dateTo" className="mb-1 block text-sm font-medium text-foreground">
                To
              </label>
              <input id="dateTo" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={FIELD_CLASSES} />
            </div>
          </div>

          {loading ? (
            <p role="status" className="sr-only">Loading…</p>
          ) : (
            <div className="space-y-4">
              {logs.map((log) => (
                <div key={log.id} className="rounded-2xl border border-border/70 bg-muted/40 p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-semibold text-foreground">{TYPE_LABELS[log.type as LogType] ?? log.type}</h2>
                      <p className="text-xs text-muted-foreground">
                        {new Date(log.createdAt).toLocaleString()} · {log.status}
                        {log.isException ? ' · exception mode' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {log.isException && (
                        <span className="rounded-full bg-warning/10 px-2 py-1 text-xs font-medium text-warning">
                          Exception
                        </span>
                      )}
                      {log.status === LogStatus.PENDING && (
                        <>
                          <ActionButton icon={<CheckIcon />} label="Confirm" onClick={() => confirmLog(log.id)} />
                          <ActionButton icon={<CloseIcon />} label="Cancel entry" variant="danger" onClick={() => cancelLog(log.id)} />
                        </>
                      )}
                    </div>
                  </div>

                  <dl className="mt-4 grid gap-2 rounded-xl border border-border/70 bg-card p-4 text-sm">
                    {Object.entries(log.fields ?? {}).map(([key, value]) => (
                      <div key={key} className="grid gap-1 md:grid-cols-[180px_1fr]">
                        <dt className="font-medium text-foreground">{key}</dt>
                        <dd className="text-muted-foreground">{formatValue(value)}</dd>
                      </div>
                    ))}
                    {Object.keys(log.fields ?? {}).length === 0 && <p className="text-muted-foreground">No fields recorded.</p>}
                    {log.occurredAt && (
                      <div className="grid gap-1 md:grid-cols-[180px_1fr]">
                        <dt className="font-medium text-foreground">Occurred at</dt>
                        <dd className="text-muted-foreground">{new Date(log.occurredAt).toLocaleString()}</dd>
                      </div>
                    )}
                    {log.measuredAt && (
                      <div className="grid gap-1 md:grid-cols-[180px_1fr]">
                        <dt className="font-medium text-foreground">Measured at</dt>
                        <dd className="text-muted-foreground">{new Date(log.measuredAt).toLocaleString()}</dd>
                      </div>
                    )}
                    {log.exceptionReason && (
                      <div className="grid gap-1 md:grid-cols-[180px_1fr]">
                        <dt className="font-medium text-foreground">Exception reason</dt>
                        <dd className="text-muted-foreground">{log.exceptionReason}</dd>
                      </div>
                    )}
                  </dl>
                </div>
              ))}

              {logs.length === 0 && (
                <div className="rounded-3xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground shadow-card">
                  No {TYPE_LABELS[activeType].toLowerCase()} entries match the selected filters.
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
