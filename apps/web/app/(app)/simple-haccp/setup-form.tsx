'use client';

import { useState } from 'react';
import {
  SIMPLE_HACCP_BUSINESS_TYPES,
  SIMPLE_HACCP_DEFAULT_ASL,
  SIMPLE_HACCP_DEFAULT_APPLIANCES,
  type SimpleHaccpAppliance,
  type SimpleHaccpApplianceCategory,
  type SimpleHaccpProfile,
} from '@complyfood/shared';
import { apiPatch } from '../../../lib/api';

const FIELD_CLASSES = 'w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground';
const CATEGORY_OPTIONS: Array<{ value: SimpleHaccpApplianceCategory; label: string }> = [
  { value: 'fridge', label: 'Fridge (chilled)' },
  { value: 'freezer', label: 'Freezer (frozen)' },
  { value: 'other', label: 'Other unit' },
];

type EditableAppliance = { name: string; category: SimpleHaccpApplianceCategory; limit: string };

function initialAppliances(profile: SimpleHaccpProfile | null): EditableAppliance[] {
  const source = profile?.appliances ?? SIMPLE_HACCP_DEFAULT_APPLIANCES;
  return source.map((appliance) => ({
    name: appliance.name,
    category: appliance.category,
    limit: appliance.limit === null || appliance.limit === undefined ? '' : String(appliance.limit),
  }));
}

export function SetupForm({
  profile,
  onSaved,
}: {
  profile: SimpleHaccpProfile | null;
  onSaved: (profile: SimpleHaccpProfile) => Promise<void> | void;
}) {
  const [businessType, setBusinessType] = useState(profile?.businessType ?? 'Bar / Caffetteria');
  const [asl, setAsl] = useState(profile?.asl ?? SIMPLE_HACCP_DEFAULT_ASL);
  const [responsiblePerson, setResponsiblePerson] = useState(profile?.responsiblePerson ?? '');
  const [servesPastries, setServesPastries] = useState(profile?.servesPastries ?? true);
  const [servesKitchenDishes, setServesKitchenDishes] = useState(profile?.servesKitchenDishes ?? false);
  const [notes, setNotes] = useState(profile?.notes ?? '');
  const [appliances, setAppliances] = useState<EditableAppliance[]>(() => initialAppliances(profile));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const businessTypes = SIMPLE_HACCP_BUSINESS_TYPES.includes(businessType)
    ? SIMPLE_HACCP_BUSINESS_TYPES
    : [businessType, ...SIMPLE_HACCP_BUSINESS_TYPES];

  const updateAppliance = (index: number, patch: Partial<EditableAppliance>) => {
    setAppliances((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const trimmedType = businessType.trim();
    if (trimmedType.length < 2) {
      setError('Choose or write a business type.');
      return;
    }
    const payloadAppliances: SimpleHaccpAppliance[] = [];
    for (const [index, appliance] of appliances.entries()) {
      const name = appliance.name.trim();
      if (!name) {
        setError(`Appliance ${index + 1} needs a name. Remove it or write a name.`);
        return;
      }
      if (appliance.category === 'other') {
        payloadAppliances.push({ name, category: 'other', limit: null });
      } else {
        const limit = Number(appliance.limit);
        if (appliance.limit.trim() === '' || !Number.isFinite(limit)) {
          setError(`Enter a temperature limit for ${name}.`);
          return;
        }
        payloadAppliances.push({ name, category: appliance.category, limit });
      }
    }
    setSaving(true);
    try {
      const saved = await apiPatch<SimpleHaccpProfile>('/simple-haccp/profile', {
        businessType: trimmedType,
        asl: asl.trim() || SIMPLE_HACCP_DEFAULT_ASL,
        responsiblePerson: responsiblePerson.trim() || undefined,
        servesPastries,
        servesKitchenDishes,
        notes: notes.trim() || undefined,
        appliances: payloadAppliances,
      });
      await onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save the setup');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-5 rounded-lg border border-border bg-card p-5 shadow-card">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Simple HACCP setup</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Answer these short questions. The app builds a short self-control plan and a daily check for your business.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-medium text-foreground">
          Business type
          <select
            value={businessType}
            onChange={(event) => setBusinessType(event.target.value)}
            className={`mt-1 ${FIELD_CLASSES}`}
          >
            {businessTypes.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-foreground">
          Competent ASL
          <input
            value={asl}
            onChange={(event) => setAsl(event.target.value)}
            maxLength={160}
            className={`mt-1 ${FIELD_CLASSES}`}
            placeholder="ASL Lanciano Vasto Chieti"
          />
        </label>
        <label className="block text-sm font-medium text-foreground">
          Responsible person
          <input
            value={responsiblePerson}
            onChange={(event) => setResponsiblePerson(event.target.value)}
            maxLength={120}
            className={`mt-1 ${FIELD_CLASSES}`}
            placeholder="Name of the owner or person in charge"
          />
        </label>
        <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
          <label className="flex items-start gap-2 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              checked={servesPastries}
              onChange={(event) => setServesPastries(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-input text-primary focus:ring-primary"
            />
            <span>
              Serves pastries and baked goods
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">Adds the pastry display check and cleaning step.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              checked={servesKitchenDishes}
              onChange={(event) => setServesKitchenDishes(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-input text-primary focus:ring-primary"
            />
            <span>
              Serves small kitchen dishes (pasta, panini)
              <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                Switch this on when you start serving them. The plan and daily check update automatically.
              </span>
            </span>
          </label>
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-foreground">Cold units you check each opening day</legend>
        <p className="text-xs text-muted-foreground">
          Starting limits are chilled 4°C and frozen -18°C. Change them to match your own unit labels and thermometer.
        </p>
        {appliances.map((appliance, index) => (
          <div key={`${index}-${appliance.category}`} className="grid gap-2 sm:grid-cols-[1fr_170px_120px_auto]">
            <input
              aria-label="Appliance name"
              value={appliance.name}
              maxLength={80}
              onChange={(event) => updateAppliance(index, { name: event.target.value })}
              className="h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground"
              placeholder="For example: Bar fridge"
            />
            <select
              aria-label="Appliance category"
              value={appliance.category}
              onChange={(event) => {
                const category = event.target.value as SimpleHaccpApplianceCategory;
                updateAppliance(index, { category, limit: category === 'other' ? '' : appliance.limit || (category === 'freezer' ? '-18' : '4') });
              }}
              className="h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground"
            >
              {CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
            <input
              aria-label="Temperature limit °C"
              type="number"
              step="0.1"
              value={appliance.limit}
              disabled={appliance.category === 'other'}
              onChange={(event) => updateAppliance(index, { limit: event.target.value })}
              className="h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground disabled:opacity-50"
              placeholder="°C"
            />
            <button
              type="button"
              onClick={() => setAppliances((current) => current.filter((_, itemIndex) => itemIndex !== index))}
              className="h-10 rounded-md border border-border px-3 text-sm text-foreground"
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setAppliances((current) => [...current, { name: '', category: 'fridge', limit: '4' }])}
          className="h-10 rounded-md border border-border px-3 text-sm text-foreground"
        >
          Add cold unit
        </button>
      </fieldset>

      <label className="block text-sm font-medium text-foreground">
        Notes for your plan (optional)
        <textarea
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={2000}
          className="mt-1 h-20 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground"
          placeholder="For example: main suppliers, cleaning products, menu items"
        />
      </label>

      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      <button
        type="submit"
        disabled={saving}
        className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
      >
        {saving ? 'Saving…' : 'Save setup'}
      </button>
    </form>
  );
}
