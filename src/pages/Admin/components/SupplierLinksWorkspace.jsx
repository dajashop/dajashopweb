import {
  AlertCircle,
  Check,
  Ban,
  CirclePause,
  Link2Off,
  PackageCheck,
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  ListFilter,
  PackageMinus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Store,
  X,
} from 'lucide-react';
import { AdminTableSkeleton } from '../../../components/AdminSkeleton.jsx';
import { CODES, NAMES, STATUS, confirmedStock, countdown, date, number } from './supplierLinkDisplay';
import './SupplierLinksWorkspace.css';

const AVAILABILITY = {
  any: 'Ima kod bar jednog dobavljača',
  none: 'Nema kod nijednog dobavljača',
  other: 'Ima kod drugog dobavljača',
  no_confirmed_stock: 'Nigde nije potvrđeno da ima',
};
const AVAILABILITY_HELP = {
  any: 'Bar jedan povezani dobavljač sa uključenom proverom ima artikal na stanju.',
  none: 'Svaki povezani dobavljač mora imati uključenu proveru i potvrđeno da artikla nema.',
  other: 'Bar jedan drugi dobavljač za isti artikal ima uključenu proveru i potvrđenu zalihu.',
  no_confirmed_stock:
    'Nijedan dobavljač sa uključenom proverom nema potvrđenu zalihu. Obuhvata i neproverene artikle i nestale stranice.',
};
const STOCK = { in_stock: 'Na stanju', out_of_stock: 'Nema na stanju', unknown: 'Stanje nepoznato' };
const VISIBILITY = { visible: 'Vidljiv na sajtu', hidden: 'Sakriven sa sajta' };
const AGE = { never: 'Bez prve provere', last_day: 'U poslednja 24 sata', older_week: 'Pre više od 7 dana' };
const SCHEDULE = {
  next_day: 'U naredna 24 sata',
  overdue: 'Termin je prošao',
  unscheduled: 'Bez zakazanog termina',
};
const COUNT = { single: 'Jedan dobavljač', multiple: 'Dva ili više dobavljača' };
const PRICE = { known: 'Cena je zabeležena', unknown: 'Bez zabeležene cene' };
const METRIC_LABELS = {
  active: 'Aktivni linkovi',
  disabled: 'Isključeni linkovi',
  unverified: 'Bez potvrde provere',
  problems: 'Linkovi sa problemom',
  confirmations: 'Čekaju potvrdu',
  initial: 'Čekaju prvu proveru',
  running: 'Provere u toku',
  in_stock: 'Potvrđeno na stanju',
  out_of_stock: 'Potvrđeno bez zaliha',
  near_cycle_limit: 'Na 8 ili 9 ciklusa bez zaliha',
  cycle_limit: 'Isključeni na 10/10',
  recent_access: 'Greške pristupa u 2 h',
};
const LABELS = {
  metric: 'Pregled',
  brandId: 'Brend',
  departmentId: 'Odeljenje',
  visibility: 'Vidljivost',
  stock: 'Stanje kod dobavljača',
  availability: 'Dostupnost artikla',
  status: 'Status provere',
  checkAge: 'Poslednji pokušaj',
  schedule: 'Naredni termin',
  linkCount: 'Broj dobavljača',
  price: 'Dobavljačka cena',
};
const VIEWS = [
  {
    label: 'Vidljivi bez zaliha',
    Icon: PackageMinus,
    values: { visibility: 'visible', availability: 'none' },
  },
  { label: 'Sakriveni na stanju', Icon: EyeOff, values: { visibility: 'hidden', availability: 'any' } },
  { label: 'Nema kod nijednog dobavljača', Icon: PackageMinus, values: { availability: 'none' } },
  {
    label: 'Vidljivi bez potvrđene zalihe',
    Icon: CircleHelp,
    values: { visibility: 'visible', availability: 'no_confirmed_stock' },
  },
  { label: 'Ima kod drugog', Icon: Store, values: { availability: 'other' } },
  { label: 'Bez prve provere', Icon: CalendarClock, values: { checkAge: 'never' } },
  { label: 'Treba pažnju', Icon: AlertCircle, values: { attention: 'true' } },
  { label: 'Pred isključenjem · 8–9/10', Icon: CalendarClock, values: { metric: 'near_cycle_limit' } },
  { label: 'Isključeni na 10/10', Icon: CirclePause, values: { metric: 'cycle_limit' } },
];
const VIEW_KEYS = [
  'metric',
  'visibility',
  'stock',
  'availability',
  'status',
  'checkAge',
  'schedule',
  'attention',
  'price',
  'linkCount',
];
const EMPTY = [];
const PLURALS = new Intl.PluralRules('sr');
const LINK_NOUN = { one: 'link', few: 'linka', other: 'linkova' };
const asOptions = (items) => Object.fromEntries((items ?? EMPTY).map((item) => [item.id, item.name]));

function LinkFilters({ criteria, facets, onFilter, onReset, search, onSearch, brands, departments }) {
  const selectedProviders = criteria.providers?.split(',') ?? EMPTY;
  const options = {
    metric: METRIC_LABELS,
    brandId: asOptions(brands),
    departmentId: asOptions(departments),
    stock: STOCK,
    visibility: VISIBILITY,
    availability: AVAILABILITY,
    status: STATUS,
    checkAge: AGE,
    schedule: SCHEDULE,
    linkCount: COUNT,
    price: PRICE,
  };
  const toggleProvider = (code) => {
    const next = selectedProviders.includes(code)
      ? selectedProviders.filter((key) => key !== code)
      : [...selectedProviders, code];
    onFilter({ providers: CODES.filter((key) => next.includes(key)).join(',') });
  };
  const tags = [];
  if (search) tags.push({ label: 'Pretraga', value: search, clear: () => onSearch('') });
  selectedProviders.forEach((code) =>
    tags.push({ label: 'Dobavljač', value: NAMES[code], clear: () => toggleProvider(code) }),
  );
  for (const [key, label] of Object.entries(LABELS)) {
    if (criteria[key])
      tags.push({
        label,
        value: options[key][criteria[key]] || criteria[key],
        clear: () => onFilter({ [key]: '' }),
      });
  }
  if (criteria.attention) tags.push({ value: 'Treba pažnju', clear: () => onFilter({ attention: '' }) });
  const field = (key, all) => (
    <label className="sl-field" key={key}>
      <span>{LABELS[key]}</span>
      <select value={criteria[key] || ''} onChange={(event) => onFilter({ [key]: event.target.value })}>
        <option value="">{all}</option>
        {Object.entries(options[key])
          .filter(([value]) => value === criteria[key] || !facets?.[key] || facets[key].includes(value))
          .map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
      </select>
    </label>
  );
  return (
    <div className="sl-filters">
      <div className="sl-views" role="group" aria-label="Brzi filteri">
        <span className="sl-caption">
          <ListFilter size={16} /> Brzi filteri
        </span>
        <div className="sl-options">
          {VIEWS.map((view) => {
            const { label, Icon, values } = view;
            const active = VIEW_KEYS.every((key) => criteria[key] === values[key]);
            return (
              <button
                key={label}
                type="button"
                data-view={
                  values.availability ||
                  values.checkAge ||
                  values.metric ||
                  (values.attention ? 'attention' : undefined)
                }
                className="sl-view"
                aria-pressed={active}
                onClick={() =>
                  onFilter(Object.fromEntries(VIEW_KEYS.map((key) => [key, active ? '' : values[key]])))
                }
              >
                <Icon size={15} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="sl-searchline">
        <label className="sl-field sl-search">
          <span>Pretraga artikala</span>
          <span className="sl-searchbox">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Pretraga linkova"
              value={search}
              maxLength={240}
              placeholder="Naziv artikla ili URL dobavljača"
              onChange={(event) => onSearch(event.target.value)}
            />
          </span>
        </label>
        {field('brandId', 'Svi brendovi')}
        {field('departmentId', 'Sva odeljenja')}
      </div>
      <fieldset className="sl-providers">
        <legend>
          Dobavljači <span>Možeš izabrati više</span>
        </legend>
        <div className="sl-options">
          <button
            type="button"
            className="sl-provider"
            aria-pressed={!selectedProviders.length}
            onClick={() => onFilter({ providers: '' })}
          >
            Svi
          </button>
          {CODES.map((code) => (
            <label key={code} className="sl-provider">
              <input
                type="checkbox"
                checked={selectedProviders.includes(code)}
                onChange={() => toggleProvider(code)}
              />{' '}
              {NAMES[code]}
            </label>
          ))}
        </div>
      </fieldset>
      <details className="sl-filter-drawer">
        <summary>
          <SlidersHorizontal size={18} /> Filteri dostupnosti i provera <ChevronDown size={16} />
        </summary>
        <div className="sl-mainfields">
          {field('visibility', 'Svi artikli')}
          {field('stock', 'Sva stanja')}
          {field('availability', 'Svi povezani dobavljači')}
        </div>
        {criteria.availability && (
          <p className="sl-filter-note">{AVAILABILITY_HELP[criteria.availability]}</p>
        )}
        <div className="sl-more">
          <div className="sl-advanced">
            <fieldset>
              <legend>Provere i raspored</legend>
              <div>
                {field('status', 'Svi statusi')}
                {field('checkAge', 'Bilo kada')}
                {field('schedule', 'Svi termini')}
              </div>
            </fieldset>
            <fieldset>
              <legend>Ponuda i problemi</legend>
              <div>
                {field('linkCount', 'Bilo koji broj')}
                {field('price', 'Sve cene')}
                <label className="sl-flag">
                  <input
                    type="checkbox"
                    checked={!!criteria.attention}
                    onChange={(event) => onFilter({ attention: event.target.checked ? 'true' : '' })}
                  />{' '}
                  Samo linkovi kojima treba pažnja
                </label>
              </div>
            </fieldset>
          </div>
        </div>
      </details>
      {tags.length > 0 && (
        <div className="sl-tags" aria-label="Aktivni filteri">
          {tags.map((tag) => (
            <button
              type="button"
              key={tag.label + tag.value}
              onClick={tag.clear}
              aria-label={`Ukloni filter: ${tag.label || ''} ${tag.value}`}
            >
              {tag.label && <span>{tag.label}:</span>}
              {tag.value}
              <X size={12} />
            </button>
          ))}
          <button type="button" className="sl-reset" onClick={onReset}>
            <RotateCcw size={13} /> Očisti filtere
          </button>
        </div>
      )}
    </div>
  );
}

function SupplierBadges({ link }) {
  const suppliers = link.supplierLinks?.length ? link.supplierLinks : [link];
  const available = suppliers.filter((s) => s.checksEnabled && confirmedStock(s) === 'in_stock').length;
  const allOut = suppliers.every((s) => s.checksEnabled && confirmedStock(s) === 'out_of_stock');
  return (
    <div className="sl-supply-book">
      {suppliers.length > 1 && (
        <strong className="sl-supply-total">
          {available
            ? `Na stanju kod ${available} od ${suppliers.length} dobavljača`
            : allOut
              ? 'Nema kod nijednog dobavljača'
              : 'Nigde nije potvrđena zaliha'}
        </strong>
      )}
      <ul className="sl-siblings" aria-label="Svi povezani dobavljači i redovni ciklusi">
        {suppliers.map((sibling) => {
          const stock = confirmedStock(sibling);
          const missing = (sibling.checkStatus || sibling.status) === 'missing';
          const disabled = !sibling.checksEnabled;
          const cycles = sibling.outOfStockCycles ?? (sibling.id === link.id ? link.outOfStockCycles : null);
          const autoStopped = disabled && cycles === 10;
          const tone = disabled ? 'off' : missing ? 'missing' : stock || 'unknown';
          const StockIcon =
            { in_stock: Check, out_of_stock: Ban, off: CirclePause, missing: Link2Off, unknown: CircleHelp }[
              tone
            ] || CircleHelp;
          const label = disabled
            ? 'Provera isključena'
            : missing
              ? 'Stranica ne postoji'
              : STOCK[stock] || STOCK.unknown;
          return (
            <li key={sibling.id} data-tone={tone} className="sl-supply-line">
              <div className="sl-supply-top">
                <a
                  href={sibling.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Otvori ${NAMES[sibling.providerCode]} za ${link.productName}`}
                >
                  {NAMES[sibling.providerCode]} <ExternalLink size={13} />
                </a>
                <span className="sl-supply-state">
                  <StockIcon size={15} />
                  {label}
                </span>
              </div>
              {cycles != null && (cycles > 0 || stock === 'out_of_stock') && (
                <div className="sl-cycle" data-limit={autoStopped}>
                  <span className="sl-cycle-track" aria-hidden="true">
                    {Array.from({ length: 10 }, (_, i) => (
                      <i key={i} data-full={i < cycles} />
                    ))}
                  </span>
                  <span>
                    <b>{cycles}/10</b> redovnih ciklusa bez zaliha
                  </span>
                </div>
              )}
              {autoStopped ? (
                <small>Provera ovog linka je automatski isključena.</small>
              ) : (
                disabled && (
                  <small>
                    {sibling.disabledReason || 'Isključeno praćenje ovog linka.'}
                    {stock ? ` Poslednje stanje: ${STOCK[stock]}.` : ''}
                  </small>
                )
              )}
              {sibling.stockConfirmationPending && !disabled && !missing && (
                <small>Čeka novu potvrdu dobavljača.</small>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function LinkRow({ link, checked, onToggle, now, canWrite, busy, onOpen, onCheck, onDisable, onReactivate }) {
  const visible = link.productActive && link.productPublished;
  const status =
    link.status === 'unverified' && link.lastError
      ? 'Provera nije uspela'
      : STATUS[link.status] || link.status;
  const issue = link.disabledReason || link.lastError || link.firstProblemReason;
  const VisibilityIcon = visible ? Eye : EyeOff;
  return (
    <tr className="sl-row" data-selected={checked}>
      {canWrite && (
        <td className="sl-pick">
          <input
            type="checkbox"
            aria-label={`Izaberi ${link.productName}, ${NAMES[link.providerCode]}`}
            checked={checked}
            onChange={onToggle}
          />
        </td>
      )}
      <td className="sl-identity">
        <button className="sl-model" type="button" disabled={busy} onClick={() => onOpen(link.productId)}>
          {link.productName}
        </button>
        <div className="sl-ref">
          {NAMES[link.providerCode]}
          {link.queuePosition ? ` · Red #${number(link.queuePosition)}` : ''}
        </div>
        <span className="sl-visibility">
          <VisibilityIcon size={13} />
          {visible ? VISIBILITY.visible : VISIBILITY.hidden}
        </span>
      </td>
      <td className="sl-stockcell">
        <SupplierBadges link={link} />
      </td>
      <td className="sl-checkcell">
        <div className="sl-deadline">
          <CalendarClock size={14} />
          <span>Naredna provera</span>{' '}
          <strong title={date(link.nextCheckAt)}>{countdown(link.nextCheckAt, now)}</strong>
        </div>
        <div className="sl-last">
          {link.lastCheckedAt ? `Poslednja · ${date(link.lastCheckedAt)}` : 'Bez prve provere'}
        </div>
        <details className="sl-history">
          <summary>
            {status}
            <ChevronDown size={13} />
          </summary>
          <dl>
            <dt>Stanje potvrđeno</dt>
            <dd>
              {link.lastGoodResult?.stockCheckedAt
                ? date(link.lastGoodResult.stockCheckedAt)
                : 'Datum nije zabeležen'}
            </dd>
            {link.nextCheckAt && (
              <>
                <dt>Naredni termin</dt>
                <dd>{date(link.nextCheckAt)}</dd>
              </>
            )}
            {link.providerCode === 'linkel' && link.checksEnabled && link.nextRegularAt && (
              <>
                <dt>Redovni termin</dt>
                <dd>{date(link.nextRegularAt)}</dd>
              </>
            )}
            {link.confirmationDueAt && (
              <>
                <dt>Ponovna potvrda</dt>
                <dd>{date(link.confirmationDueAt)}</dd>
              </>
            )}
            {link.firstProblemAt && (
              <>
                <dt>Prvi problem</dt>
                <dd>{date(link.firstProblemAt)}</dd>
              </>
            )}
          </dl>
        </details>
        {link.manualRequestedAt && (
          <small>
            {link.providerCode === 'linkel'
              ? 'Čeka da DAJA računar preuzme proveru'
              : 'Vanredna provera čeka'}
          </small>
        )}
        {(issue || link.manualPaused || link.pauseReason) && (
          <div className="sl-issue">
            <AlertCircle size={14} />
            <div>
              {issue && <p>{issue}</p>}
              {link.manualPaused && (
                <p>Ručna pauza za {link.manualPauseMode === 'all' ? 'sve provere' : 'raspored'}</p>
              )}
              {link.pauseReason && link.pauseReason !== issue && <p>{link.pauseReason}</p>}
            </div>
          </div>
        )}
      </td>
      {canWrite && (
        <td className="sl-rowactions">
          {link.checksEnabled ? (
            <>
              <button
                type="button"
                className="sl-btn sl-check"
                disabled={busy || link.status === 'checking'}
                onClick={() => onCheck([link.id])}
              >
                <RefreshCw size={14} />
                {link.status === 'checking' ? 'U redu za proveru' : 'Proveri sada'}
              </button>
              <button
                type="button"
                className="sl-textbtn"
                disabled={busy}
                onClick={() => onDisable([link.id])}
              >
                Isključi proveru
              </button>
            </>
          ) : (
            <button type="button" className="sl-btn" disabled={busy} onClick={() => onReactivate([link.id])}>
              <RotateCcw size={14} /> Vrati u proveru
            </button>
          )}
        </td>
      )}
    </tr>
  );
}

export default function SupplierLinksWorkspace({
  links,
  current,
  loadError,
  onRetry,
  criteria,
  onFilter,
  onReset,
  search,
  onSearch,
  brands,
  departments,
  sort,
  onSort,
  direction,
  onDirection,
  page,
  onPage,
  selected,
  onSelect,
  busy,
  now,
  canWrite,
  canChangeVisibility,
  onExport,
  onOpen,
  onCheck,
  onReactivate,
  onDisable,
  onVisibility,
}) {
  const items = current ? links.items : EMPTY;
  const pages = Math.max(1, Math.ceil(links.total / 50));
  const all = items.length > 0 && items.every((link) => selected.includes(link.id));
  const setPartialSelection = (node) => {
    if (node) node.indeterminate = selected.length > 0 && !all;
  };
  const hasFilters = !!(Object.keys(criteria).length || search);
  const countLabel = current
    ? `${number(links.total)} ${LINK_NOUN[PLURALS.select(links.total)]}`
    : 'Učitavanje…';
  const sortIcon = direction === 'asc' ? <ArrowUp size={15} /> : <ArrowDown size={15} />;
  return (
    <section className="sl-workspace" aria-labelledby="supplier-links-heading">
      <header className="sl-header">
        <div className="sl-title">
          <span className="sl-emblem">
            <PackageCheck size={30} />
          </span>
          <div>
            <h3 id="supplier-links-heading" tabIndex={-1}>
              Linkovi dobavljača
            </h3>
            <p>Stanje, redovni ciklusi i provere artikala</p>
          </div>
        </div>
        <button
          type="button"
          className="sl-btn"
          disabled={busy || !current || !links.total}
          onClick={onExport}
        >
          <Download size={15} /> Izvezi CSV
        </button>
      </header>
      <LinkFilters
        criteria={criteria}
        facets={links.facets}
        onFilter={onFilter}
        onReset={onReset}
        search={search}
        onSearch={onSearch}
        brands={brands}
        departments={departments}
      />
      {loadError && (
        <div className="sl-load-error" role="alert">
          <AlertCircle size={16} />
          <span>{loadError}</span>
          <button type="button" className="sl-btn" onClick={onRetry}>
            Pokušaj ponovo
          </button>
        </div>
      )}
      <div className="sl-results">
        <div>
          <div className="sl-resultcount" role="status">
            {loadError && !current ? 'Rezultati nisu dostupni' : countLabel}
          </div>
          {canWrite && items.length > 0 && !selected.length && (
            <small className="sl-pick-help">Označi redove za grupne akcije.</small>
          )}
        </div>
        <div className="sl-sort">
          <label>
            Sortiraj po{' '}
            <select value={sort} onChange={(event) => onSort(event.target.value)}>
              <option value="next">Narednoj proveri</option>
              <option value="last">Poslednjoj proveri</option>
              <option value="number">Broju u redu</option>
              <option value="name">Nazivu artikla</option>
            </select>
          </label>
          <button
            type="button"
            className="sl-btn"
            onClick={onDirection}
            aria-label={`Promeni redosled, trenutno ${direction === 'asc' ? 'rastuće' : 'opadajuće'}`}
          >
            {sortIcon}
            {direction === 'asc' ? 'Rastuće' : 'Opadajuće'}
          </button>
        </div>
      </div>
      {canWrite && current && selected.length > 0 && (
        <div className="sl-bulk" aria-label="Akcije nad izabranim linkovima">
          <strong>
            <CheckCircle2 size={16} /> Izabrano {selected.length}/{items.length}
          </strong>
          <button type="button" disabled={busy} onClick={() => onCheck(selected, true)}>
            Proveri izabrane
          </button>
          <button type="button" disabled={busy} onClick={() => onReactivate(selected)}>
            Vrati u proveru
          </button>
          <button type="button" disabled={busy} onClick={() => onDisable(selected)}>
            Isključi proveru
          </button>
          {canChangeVisibility && (
            <>
              <button type="button" disabled={busy} onClick={() => onVisibility(false)}>
                <EyeOff size={14} /> Sakrij sa sajta
              </button>
              <button type="button" disabled={busy} onClick={() => onVisibility(true)}>
                <Eye size={14} /> Prikaži na sajtu
              </button>
            </>
          )}
          <button type="button" className="sl-clear-selection" onClick={() => onSelect([])}>
            <X size={14} /> Poništi izbor
          </button>
        </div>
      )}
      {canWrite && items.length > 0 && (
        <label className="sl-mobile-pick">
          <input
            type="checkbox"
            checked={all}
            ref={setPartialSelection}
            onChange={(e) => onSelect(e.target.checked ? items.map((l) => l.id) : [])}
          />{' '}
          Izaberi celu stranu
        </label>
      )}
      <table className="sl-table" aria-label="Linkovi dobavljača" aria-busy={!current && !loadError}>
        <thead>
          <tr>
            {canWrite && (
              <th className="sl-pick" scope="col">
                <input
                  type="checkbox"
                  aria-label="Izaberi sve linkove na ovoj strani"
                  disabled={!items.length}
                  checked={all}
                  ref={setPartialSelection}
                  onChange={(e) => onSelect(e.target.checked ? items.map((l) => l.id) : [])}
                />
              </th>
            )}
            <th scope="col">Artikal</th>
            <th scope="col">Stanje i dobavljači</th>
            <th scope="col">Provere</th>
            {canWrite && <th scope="col">Akcije</th>}
          </tr>
        </thead>
        <tbody>
          {!current && !loadError && <AdminTableSkeleton rows={4} columns={canWrite ? 5 : 3} />}
          {items.map((link) => (
            <LinkRow
              key={link.id}
              link={link}
              checked={selected.includes(link.id)}
              now={now}
              canWrite={canWrite}
              busy={busy}
              onToggle={() =>
                onSelect(
                  selected.includes(link.id)
                    ? selected.filter((id) => id !== link.id)
                    : [...selected, link.id],
                )
              }
              onOpen={onOpen}
              onCheck={onCheck}
              onDisable={onDisable}
              onReactivate={onReactivate}
            />
          ))}
        </tbody>
      </table>
      {current && !items.length && (
        <div className="sl-empty">
          <Search size={24} />
          <strong>{hasFilters ? 'Nema linkova za ovaj izbor' : 'Još nema linkova dobavljača'}</strong>
          {hasFilters && (
            <button type="button" className="sl-btn" onClick={onReset}>
              Očisti filtere
            </button>
          )}
        </div>
      )}
      {current && items.length > 0 && (
        <nav className="sl-pages" aria-label="Strane linkova dobavljača">
          <span>
            {number((page - 1) * 50 + 1)}–{number((page - 1) * 50 + items.length)} od {number(links.total)}
          </span>
          <div>
            <button type="button" className="sl-btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>
              <ChevronLeft size={14} /> Prethodna
            </button>
            <span>
              {page} / {pages}
            </span>
            <button
              className="sl-btn"
              type="button"
              disabled={page >= pages}
              onClick={() => onPage(page + 1)}
            >
              Sledeća <ChevronRight size={14} />
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}
