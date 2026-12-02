import { qualityFields, waitingRanges } from '../utils/workforce';

const status = [
  ['all', 'Svi, uključujući obrisane'],
  ['pending', 'Na proveri'],
  ['changes_requested', 'Na doradi'],
  ['approved', 'Odobreni'],
  ['deleted', 'Obrisani'],
];
const qualityModes = [['missing','Nedostaje'],['present','Popunjeno']];
const payment = [
  ['credited', 'Obračunata'],
  ['uncredited', 'Neobračunata'],
];
const completeness = [
  ['complete', 'Kompletni'],
  ['incomplete', 'Nepotpuni'],
];
const sorts = [
  ['priority', 'Prednost doradi'],
  ['created', 'Vreme unosa'],
  ['updated', 'Poslednja izmena'],
  ['name', 'Naziv'],
  ['sku', 'Šifra'],
  ['brand', 'Brend'],
  ['status', 'Status kontrole'],
  ['fee', 'Naknada'],
  ['missing', 'Broj nedostataka'],
];
const fieldClass = 'min-w-0 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-900';
const hourLabel = (hour) => String(hour).padStart(2, '0') + ':00';
const hours = Array.from({ length: 24 }, (_, h) => [String(h), hourLabel(h)]);
const endHours = hours.map(([h]) => [h, hourLabel(Number(h) + 1)]);
const labelFor = (items, value) => items.find(([key]) => key === value)?.[1] || value;

function Field({ label, children }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-neutral-600">
      {label}
      {children}
    </label>
  );
}
function Select({ label, value, options, onChange, empty }) {
  return (
    <Field label={label}>
      <select className={fieldClass} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {empty && <option value="">{empty}</option>}
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}
export default function WorkforceProductFilters({ filters, onChange, departments, brands, categories }) {
  const set = (key, value) => {
    const next = { ...filters, [key]: value };
    if (key === 'waiting') delete next.asOf;
    if (['from', 'to', 'dateField'].includes(key)) {
      delete next.periodStart;
      delete next.periodEnd;
    }
    if (key === 'sort') next.direction = ['name', 'sku', 'brand', 'status'].includes(value) ? 'asc' : 'desc';
    if (key === 'from' && value && next.to && value > next.to) next.to = value;
    if (key === 'to' && value && next.from && value < next.from) next.from = value;
    if (
      key === 'hourFrom' &&
      value !== '' &&
      next.hourTo != null &&
      next.hourTo !== '' &&
      Number(value) > Number(next.hourTo)
    )
      next.hourTo = value;
    if (
      key === 'hourTo' &&
      value !== '' &&
      next.hourFrom != null &&
      next.hourFrom !== '' &&
      Number(value) < Number(next.hourFrom)
    )
      next.hourFrom = value;
    onChange(next);
  };
  const missing = filters.missing || [];
  const present = filters.present || [];
  const setQuality = (key, mode) => {
    const without = (keys) => keys.filter(item => item !== key);
    onChange({...filters,
      missing: mode === 'missing' ? [...without(missing),key] : without(missing),
      present: mode === 'present' ? [...without(present),key] : without(present)
    });
  };
  const facets = {
    department: ['Odeljenje', departments],
    brand: ['Brend', brands],
    category: ['Kategorija', categories],
  };
  const chips = [];
  const chip = (key, label, clear = () => set(key, '')) =>
    chips.push(
      <button
        type="button"
        key={key}
        className="rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-900 hover:bg-emerald-100"
        aria-label={`Ukloni filter · ${label}`}
        onClick={clear}
      >
        {label} ×
      </button>,
    );
  if (filters.search) chip('search', 'Pretraga · ' + filters.search);
  if (filters.status) chip('status', labelFor(status, filters.status));
  if (filters.completeness) chip('completeness', labelFor(completeness, filters.completeness));
  for (const key of missing)
    chip('missing-' + key, 'Nedostaje · ' + labelFor(qualityFields, key), () => setQuality(key, ''));
  for (const key of present)
    chip('present-' + key, 'Popunjeno · ' + labelFor(qualityFields, key), () => setQuality(key, ''));
  for (const [key, [label]] of Object.entries(facets))
    if (filters[key]) chip(key, label + ' · ' + filters[key]);
  if (filters.payment) chip('payment', 'Naknada · ' + labelFor(payment, filters.payment));
  if (filters.returned) chip('returned', 'Ranije vraćani');
  if (filters.waiting) chip('waiting', 'Čekanje · ' + labelFor(waitingRanges, filters.waiting));
  if (filters.productId) chip('productId', filters.productName || 'Izabrani artikal');
  if (filters.periodStart)
    chip('rolling', 'Unosi u poslednjih 30 dana', () =>
      onChange({ ...filters, periodStart: '', periodEnd: '' }),
    );
  const hasHours = [filters.hourFrom, filters.hourTo].some((value) => value != null && value !== '');
  if (filters.from || filters.to || hasHours) {
    const range =
      filters.from && filters.to
        ? filters.from === filters.to
          ? filters.from
          : filters.from + ' – ' + filters.to
        : filters.from
          ? 'od ' + filters.from
          : filters.to
            ? 'do ' + filters.to
            : '';
    const time = hasHours
      ? `${hourLabel(Number(filters.hourFrom || 0))}–${hourLabel(filters.hourTo == null || filters.hourTo === '' ? 24 : Number(filters.hourTo) + 1)}`
      : '';
    chip(
      'period',
      [filters.dateField === 'updated' ? 'Izmena' : 'Unos', range, time].filter(Boolean).join(' · '),
      () => onChange({ ...filters, from: '', to: '', hourFrom: '', hourTo: '' }),
    );
  }
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <Field label="Pretraga">
          <input
            type="search"
            maxLength={300}
            className={fieldClass}
            placeholder="Naziv, šifra, GTIN ili brend"
            value={filters.search || ''}
            onChange={(e) => set('search', e.target.value)}
          />
        </Field>
        <Select
          label="Status kontrole"
          empty="Svi neobrisani"
          options={status}
          value={filters.status}
          onChange={(v) => set('status', v)}
        />
        <Select
          label="Sortiraj po"
          options={sorts}
          value={filters.sort || 'priority'}
          onChange={(v) => set('sort', v)}
        />
        <Select
          label="Redosled"
          options={
            filters.sort === 'priority' || !filters.sort
              ? [
                  ['desc', 'Dorada prvo'],
                  ['asc', 'Dorada poslednja'],
                ]
              : [
                  ['asc', 'Rastući ↑'],
                  ['desc', 'Opadajući ↓'],
                ]
          }
          value={filters.direction || 'desc'}
          onChange={(v) => set('direction', v)}
        />
      </div>
      <details className="rounded-xl border border-neutral-200 px-3 py-2">
        <summary className="cursor-pointer text-sm font-semibold">Dodatni filteri</summary>
        <div className="my-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(facets).map(([key, [label, rows]]) => {
            const names = [
              ...new Set([...rows.map((r) => r.name), 'Neraspoređeno', filters[key]].filter(Boolean)),
            ].sort((a, b) => a.localeCompare(b, 'sr'));
            return (
              <Select
                key={key}
                label={label}
                empty="Sve vrednosti"
                options={names.map((name) => [name, name])}
                value={filters[key]}
                onChange={(v) => set(key, v)}
              />
            );
          })}
          <Select
            label="Kompletnost"
            empty="Svi artikli"
            options={completeness}
            value={filters.completeness}
            onChange={(v) => set('completeness', v)}
          />
          <Select
            label="Naknada"
            empty="Svi obračuni"
            options={payment}
            value={filters.payment}
            onChange={(v) => set('payment', v)}
          />
          <Select
            label="Istorija dorade"
            empty="Svi artikli"
            options={[['yes', 'Ranije vraćani']]}
            value={filters.returned}
            onChange={(v) => set('returned', v)}
          />
          <Select
            label="Čekanje na proveru ili doradu"
            empty="Sva trajanja"
            options={waitingRanges}
            value={filters.waiting}
            onChange={(v) => set('waiting', v)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Select
            label="Vremenski filter"
            options={[
              ['created', 'Vreme unosa'],
              ['updated', 'Vreme poslednje izmene'],
            ]}
            value={filters.dateField || 'created'}
            onChange={(v) => set('dateField', v)}
          />
          <Field label="Od datuma">
            <input
              type="date"
              className={fieldClass}
              value={filters.from || ''}
              onChange={(e) => set('from', e.target.value)}
            />
          </Field>
          <Field label="Do datuma">
            <input
              type="date"
              className={fieldClass}
              value={filters.to || ''}
              onChange={(e) => set('to', e.target.value)}
            />
          </Field>
          <Select
            label="Od sata"
            empty="Od početka dana"
            options={hours}
            value={filters.hourFrom}
            onChange={(v) => set('hourFrom', v)}
          />
          <Select
            label="Do sata"
            empty="Do kraja dana"
            options={endHours}
            value={filters.hourTo}
            onChange={(v) => set('hourTo', v)}
          />
        </div>
        <fieldset className="mt-4">
          <legend className="text-xs font-semibold text-neutral-600">Podaci na artiklu</legend>
          <div className="my-2 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {qualityFields.map(([key,label]) => <Select key={key} label={label} empty="Svi"
              value={missing.includes(key) ? 'missing' : present.includes(key) ? 'present' : ''}
              options={qualityModes} onChange={mode => setQuality(key,mode)} />)}
          </div>
        </fieldset>
      </details>
      {(chips.length > 0 || filters.sort || filters.direction) && (
        <div className="flex flex-wrap items-center gap-2">
          {chips}
          <button type="button" className="px-2 text-xs font-semibold underline" onClick={() => onChange({})}>
            Poništi sve
          </button>
        </div>
      )}
    </div>
  );
}
