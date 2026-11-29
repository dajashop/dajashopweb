import { useEffect, useState } from 'react';
import { useStorefront } from '../../localization/StorefrontContext.jsx';

export default function SearchResultFilters({ data, params, onChange, departments }) {
  const { t } = useStorefront();
  const [lastGroups, setLastGroups] = useState([]);
  const groups = data?.filterGroups ?? lastGroups;
  useEffect(() => {
    if (data?.filterGroups) setLastGroups(data.filterGroups);
  }, [data?.filterGroups]);
  const [low, setLow] = useState(params.get('min') || '');
  const [high, setHigh] = useState(params.get('max') || '');
  const min = params.get('min'),
    max = params.get('max');
  useEffect(() => {
    setLow(min || '');
    setHigh(max || '');
  }, [min, max]);
  const selected = params.getAll('filter');
  function toggle(id) {
    const next = new URLSearchParams(params);
    next.delete('filter');
    for (const value of selected.filter((v) => v !== id)) next.append('filter', value);
    if (!selected.includes(id)) next.append('filter', id);
    onChange(next);
  }
  return (
    <details className="search-results__filters">
      <summary>{t('Filteri')}</summary>
      <div className="search-results__filter-controls">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (low !== '' && high !== '' && Number(low) > Number(high)) return;
            const next = new URLSearchParams(params);
            for (const [key, val] of [
              ['min', low],
              ['max', high],
            ])
              val !== '' ? next.set(key, val) : next.delete(key);
            onChange(next);
          }}
        >
          <fieldset>
            <legend>{t('Cena (RSD)')}</legend>
            <label>
              {t('Od')}{' '}
              <input
                type="number"
                min="0"
                max={high || undefined}
                step="0.01"
                value={low}
                onChange={(e) => setLow(e.target.value)}
              />
            </label>
            <label>
              {t('Do')}{' '}
              <input
                type="number"
                min={low || 0}
                step="0.01"
                value={high}
                onChange={(e) => setHigh(e.target.value)}
              />
            </label>
            <button>{t('Primeni')}</button>
          </fieldset>
        </form>
        <label>
          <input
            type="checkbox"
            checked={params.get('stock') === 'yes'}
            onChange={(event) => {
              const next = new URLSearchParams(params);
              if (event.target.checked) next.set('stock', 'yes');
              else next.delete('stock');
              onChange(next);
            }}
          />
          {t('Na stanju')} ({data?.availableCount ?? '…'})
        </label>
        {groups.map((group) => (
          <details key={group.id}>
            <summary>
              {t(group.label)}
              {!params.get('department') &&
                ' · ' + t(departments.find((item) => group.id.startsWith(item.id + ':'))?.label || '')}
            </summary>
            {group.options.map((option) => (
              <label key={option.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(option.id)}
                  onChange={() => toggle(option.id)}
                />
                {t(option.label)} ({option.count})
              </label>
            ))}
          </details>
        ))}
        {Boolean(selected.length || min || max || params.get('stock')) && (
          <button
            type="button"
            onClick={() => {
              const next = new URLSearchParams(params);
              for (const key of ['filter', 'min', 'max', 'stock']) next.delete(key);
              onChange(next);
            }}
          >
            {t('Ukloni sve filtere')}
          </button>
        )}
      </div>
    </details>
  );
}
