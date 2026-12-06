import AdminSkeleton from '../../../components/AdminSkeleton.jsx';
import SupplierStockInbox from './SupplierStockInbox';
import SupplierLinksWorkspace from './SupplierLinksWorkspace';
import { NAMES, CODES, STATUS, date, number, hasStock } from './supplierLinkDisplay';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Truck,
  Pause,
  Play,
  RefreshCw,
  Clock,
  AlertTriangle,
  X,
} from 'lucide-react';
import { visibleAdminRefresh } from '../../../services/visibleAdminRefresh';
import { adminCatalogApi, subscribeStaffCatalogRealtime } from '../../../services/dajaPlatform';

const button =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40';
const input =
  'rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-800';
const panel = 'rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm';
function ProviderSelect({ value, onChange, all = true, codes = CODES }) {
  return (
    <select
      className={input}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {all && <option value="all">Svi dobavljači</option>}
      {codes.map((code) => (
        <option key={code} value={code}>
          {NAMES[code]}
        </option>
      ))}
    </select>
  );
}
function Stat({ label, value, tone = '', onClick }) {
  if (onClick) return <button type="button" className="sq-total" onClick={onClick}>
    <strong className={tone}>{value}</strong><span>{label} <span aria-hidden="true">↗</span></span></button>;
  return (
    <div className="rounded-xl border border-neutral-100 bg-neutral-50 p-4">
      <div className={`text-2xl font-bold ${tone}`}>{value}</div>
      <div className="mt-1 text-xs text-neutral-500">{label}</div>
    </div>
  );
}
function Chart({ rows, hours }) {
  const groups = new Map();
  for (const row of rows) {
    const at = new Date(row.hourAt);
    const key =
      hours > 24
        ? at.toLocaleDateString('sr-RS', { timeZone: 'Europe/Belgrade' })
        : at.toLocaleString('sr-RS', {
            timeZone: 'Europe/Belgrade',
            hour: '2-digit',
            minute: '2-digit',
            day: 'numeric',
            month: 'numeric',
          });
    const old = groups.get(key) || {
      label: key,
      available: 0,
      missing: 0,
      outOfStock: 0,
      errors: 0,
    };
    for (const field of ['available', 'missing', 'outOfStock', 'errors'])
      old[field] += Number(row[field] || 0);
    groups.set(key, old);
  }
  const points = [...groups.values()];
  const max = Math.max(
    1,
    ...points.map((p) => p.available + p.missing + p.outOfStock + p.errors),
  );
  const colors = {
    available: '#10b981',
    missing: '#f59e0b',
    outOfStock: '#a78bfa',
    errors: '#ef4444',
  };
  if (!points.length)
    return (
      <div className="flex h-40 items-center justify-center rounded-xl bg-neutral-50 text-sm text-neutral-500">
        Još nema završenih provera u ovom periodu.
      </div>
    );
  return (
    <>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${Math.max(600, points.length * 28)} 200`}
          className="min-w-[600px] w-full"
          role="img"
          aria-label="Završene provere po rezultatu"
        >
          <line
            x1="0"
            y1="172"
            x2={Math.max(600, points.length * 28)}
            y2="172"
            stroke="#d4d4d4"
          />
          {points.map((p, i) => {
            const width = Math.max(600, points.length * 28) / points.length;
            let y = 172;
            return (
              <g key={p.label}>
                {Object.entries(colors).map(([key, color]) => {
                  const h = (p[key] / max) * 150;
                  y -= h;
                  return (
                    <rect
                      key={key}
                      x={i * width + 4}
                      y={y}
                      width={width - 8}
                      height={h}
                      fill={color}
                    >
                      <title>
                        {p.label}:{' '}
                        {STATUS[key] ||
                          { outOfStock: 'Nema na stanju', errors: 'Greške' }[
                            key
                          ]}{' '}
                        — {p[key]}
                      </title>
                    </rect>
                  );
                })}
                {(i % Math.ceil(points.length / 8) === 0 ||
                  i === points.length - 1) && (
                  <text
                    x={i * width + width / 2}
                    y="192"
                    textAnchor="middle"
                    fontSize="9"
                    fill="#737373"
                  >
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-neutral-600">
        {Object.entries(colors).map(([key, color]) => (
          <span key={key} className="inline-flex items-center gap-1.5">
            <i
              className="h-2.5 w-2.5 rounded-sm"
              style={{ background: color }}
            />
            {
              {
                available: 'Dostupna stranica',
                missing: 'Nestala stranica',
                outOfStock: 'Nema na stanju',
                errors: 'Greška pristupa / parsiranja',
              }[key]
            }
          </span>
        ))}
      </div>
    </>
  );
}
function SupplierTimeline({ timeline }) {
  const snapshotAt = Date.parse(timeline.now);
  if (!Number.isFinite(snapshotAt)) return null;

  const minuteMs = 60_000;
  const firstMinute = Math.floor(snapshotAt / minuteMs) * minuteMs;
  const minutes = Array.from({ length: 60 }, () => []);
  const queued = [];
  const overdue = [];
  for (const task of timeline.items) {
    const at = Date.parse(task.nextCheckAt);
    if (!Number.isFinite(at)) continue;
    if (task.status === 'checking') queued.push(task);
    else if (at < snapshotAt) overdue.push(task);
    else {
      const minute = Math.floor((at - firstMinute) / minuteMs);
      if (minute < minutes.length) minutes[minute].push(task);
    }
  }

  const time = (value, seconds = false) => new Date(value).toLocaleTimeString('sr-RS', {
    timeZone: 'Europe/Belgrade',
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
  });
  const taskLabel = (task) =>
    `${NAMES[task.providerCode]} ${task.queuePosition ? `#${task.queuePosition}` : '· provera'}`;

  return (
    <>
      {[
        ['Čekaju preuzimanje', 'Dodato u red', queued],
        ['Prošli termini', 'Planirani termin', overdue],
      ].map(([title, timeLabel, tasks]) => tasks.length > 0 && (
        <details key={title} className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <summary className="cursor-pointer font-semibold">
            {title} · {number(tasks.length)}
          </summary>
          <ul className="mt-2 max-h-56 space-y-1 overflow-auto">
            {tasks.map((task) => (
              <li key={task.id}>
                {taskLabel(task)} · {task.productName} · {timeLabel} {date(task.nextCheckAt)}
              </li>
            ))}
          </ul>
        </details>
      ))}
      <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-10">
        {minutes.map((tasks, minute) => {
          const at = firstMinute + minute * minuteMs;
          return (
            <div
              key={at}
              className={`min-h-16 rounded-lg border p-2 text-xs ${tasks.length ? 'border-emerald-200 bg-emerald-50' : 'border-neutral-100 bg-neutral-50 text-neutral-400'}`}
            >
              <strong>{time(at)}</strong>
              {tasks.length ? tasks.map((task) => (
                <p key={task.id} className="mt-1 text-[10px] text-emerald-800" title={task.productName}>
                  {time(task.nextCheckAt, true)} {taskLabel(task)}
                </p>
              )) : <p className="mt-1">—</p>}
            </div>
          );
        })}
      </div>
    </>
  );
}

export default function SupplierQueuePanel({ canWrite, canChangeVisibility, onOpenProduct, brands, departments }) {
  const [providers, setProviders] = useState([]),
    [links, setLinks] = useState({ items: [], total: 0 }),
    [statistics, setStatistics] = useState({ items: [], health: {} }),
    [timeline, setTimeline] = useState({ items: [] });
  const [inbox, setInbox] = useState({});
  const [inboxFilter, setInboxFilter] = useState({kind:'', reviewed:false});
  const [inboxPages, setInboxPages] = useState([]);
  const inboxBefore = inboxPages.at(-1);
  const inboxQuery = useMemo(() => ({
    ...(inboxFilter.kind ? {kind:inboxFilter.kind} : {}),
    ...(inboxBefore ? {before:inboxBefore} : {}),
    reviewed:String(inboxFilter.reviewed),
  }), [inboxFilter, inboxBefore]);
  const inboxKey = JSON.stringify(inboxQuery);
  const [provider, setProvider] = useState('all');
  const [period, setPeriod] = useState('24h');
  const [criteria, setCriteria] = useState({});
  const [searchValue, setSearchValue] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('next');
  const [direction, setDirection] = useState('asc');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState([]),
    [busy, setBusy] = useState(''),
    [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [now, setNow] = useState(Date.now());
  const [pause, setPause] = useState(null),
    [pauseMode, setPauseMode] = useState('schedule'),
    [duration, setDuration] = useState('24'),
    [until, setUntil] = useState(''),
    [reason, setReason] = useState(''),
    [disableIds, setDisableIds] = useState(null);
  const [ready, setReady] = useState({ providers: false, links: false, statistics: false, timeline: false });
  const [loadErrors, setLoadErrors] = useState({});
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchValue.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchValue]);
  const filters = useMemo(() => ({
    ...criteria,
    ...(search ? { search } : {}),
    sort, direction, page,
  }), [criteria, search, sort, direction, page]);
  const filterKey = JSON.stringify(filters);
  const updateCriteria = (changes) => {
    setCriteria(current => {
      const next = { ...current, ...changes };
      return Object.fromEntries(Object.entries(next).filter(([, value]) => Boolean(value)));
    });
    setPage(1);
    setSelected([]);
  };
  const resetFilters = () => {
    setCriteria({});
    setSearchValue('');
    setSearch('');
    setPage(1);
    setSelected([]);
  };
  const changeSearch = (value) => {
    setSearchValue(value);
    setPage(1);
    setSelected([]);
  };
  const changePage = (value) => {
    setPage(value);
    setSelected([]);
  };
  const openMetric = (metric, supplier) => {
    setCriteria({ ...(metric ? { metric } : {}), ...(supplier ? { providers: supplier } : {}) });
    setSearch('');
    setSearchValue('');
    changePage(1);
    const target = document.getElementById('supplier-links-heading');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  };
  const loadController = useRef(null);
  const refreshPending = useRef(true);
  const snapshots = useRef({});
  const load = useCallback(async (force = true) => {
    if (document.hidden) { refreshPending.current = true; return; }
    refreshPending.current = false;
    loadController.current?.abort();
    const controller = new AbortController();
    loadController.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 25_000);
    const versions = await adminCatalogApi.supplierVersions(controller.signal).catch(() => null);
    const receive = async (key, read, apply) => {
      if (loadController.current !== controller) return;
      if (document.hidden) { refreshPending.current = true; return; }
      if (controller.signal.aborted) {
        setLoadErrors(current => ({...current,[key]: 'Učitavanje je trajalo predugo. Pokušaj ponovo.'}));
        return;
      }
      const relativeTime = ['last_day', 'older_week'].includes(filters.checkAge) || ['overdue', 'next_day'].includes(filters.schedule);
      const stamp = versions?.[key] && JSON.stringify([versions[key], key === 'inbox' ? inboxKey : key === 'links'
        ? [filters, relativeTime ? Math.floor(Date.now() / 60000) : null]
        : key === 'statistics' ? [provider, period] : null]);
      if (!force && stamp && snapshots.current[key] === stamp) return;
      try {
        const value = await read();
        if (loadController.current !== controller) return;
        apply(value);
        snapshots.current[key] = stamp;
        setReady(current => ({ ...current, [key]: true }));
        setLoadErrors(current => ({ ...current, [key]: '' }));
      } catch (error) {
        if (loadController.current !== controller) return;
        delete snapshots.current[key];
        setLoadErrors(current => ({ ...current, [key]: error.message || 'Podaci nisu dostupni.' }));
      }
    };
    try {
      await Promise.allSettled([
        receive('inbox', () => adminCatalogApi.supplierStockChanges(inboxQuery,controller.signal), value => {
          setInbox({...value, key:inboxKey});
          if (!value.items.length && inboxBefore) setInboxPages(previous => previous.at(-1) === inboxBefore ? previous.slice(0,-1) : previous);
        }),
        receive('providers', () => adminCatalogApi.supplierProviders(controller.signal), value => setProviders(value.items)),
        receive('links', () => adminCatalogApi.supplierLinks(filters, false, controller.signal), value => {
          const lastPage = Math.max(1, Math.ceil(value.total / 50));
          if (filters.page > lastPage) {
            setPage(lastPage);
            setSelected([]);
            return;
          }
          setLinks({ ...value, filterKey });
          setSelected(ids => ids.some(id => !value.items.some(link => link.id === id))
            ? ids.filter(id => value.items.some(link => link.id === id)) : ids);
        }),
        receive('statistics', () => adminCatalogApi.supplierStatistics(provider, period, controller.signal), setStatistics),
        receive('timeline', () => adminCatalogApi.supplierTimeline(controller.signal), setTimeline),
      ]);
    } finally {
      window.clearTimeout(timeout);
      if (loadController.current === controller) loadController.current = null;
    }
  }, [filters, filterKey, provider, period,inboxKey,inboxQuery,inboxBefore]);
  useEffect(() => {
    const batch = visibleAdminRefresh(async () => {
      if (!refreshPending.current) return;
      if (loadController.current) batch.schedule(1000);
      else await load(false);
    });
    function invalidate(delay = 15_000) {
      refreshPending.current = true;
      batch.schedule(delay);
    }
    invalidate(0);
    const stop = subscribeStaffCatalogRealtime(event => {
      if (['supplier.state.updated','supplier.queue.updated','admin.catalog.updated','admin.lookup.updated'].includes(event?.event)) invalidate();
    }, undefined, reason => { if (reason === 'connect') invalidate(0); });
    return () => {
      batch.stop();
      stop();
      loadController.current?.abort();
      loadController.current = null;
    };
  }, [load]);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000);
    return () => clearInterval(timer);
  }, []);
  const actionInFlight = useRef(false);
  const latestLoad = useRef(load);
  useEffect(() => { latestLoad.current = load; }, [load]);
  const run = async (key, fn) => {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setBusy(key);
    setError('');
    setMessage('');
    try {
      await fn();
      await latestLoad.current();
      window.dispatchEvent(new Event('daja:supplier-refresh'));
    } catch (e) {
      setError(e.message || 'Akcija nije uspela.');
    } finally {
      actionInFlight.current = false;
      setBusy('');
    }
  };
  const markRead = (ids) => run('read-stock', async () => {
    await adminCatalogApi.markSupplierChangesRead(ids);
    setMessage(ids.length === 1 ? 'Promena je označena kao viđena.' : 'Prikazane promene su označene kao viđene.');
  });
  const openProduct = id => run('open', async () => onOpenProduct(await adminCatalogApi.getProduct(id)));
  const act = (action, ids, bulk) =>
    run(action, async () => {
      const result = await adminCatalogApi.supplierActions(
        action,
        ids,
        reason || undefined,
        bulk,
      );
      const counts = new Map();
      let accepted = 0;
      for (const item of result.items) {
        if (item.status === 'accepted') accepted += 1;
        else if (item.reason) counts.set(item.reason, (counts.get(item.reason) || 0) + 1);
      }
      const summary = [...counts].map(([reason, count]) => `${count} × ${reason}`);
      const resultText = action === 'check'
        ? `${accepted} od ${result.items.length} dodato u red za proveru.`
        : `${accepted} prihvaćeno od ${result.items.length}.`;
      setMessage([resultText, ...summary].join(' · '));
      setSelected([]);
    });
  const setSelectedProductVisibility = (active) =>
    run(active ? 'show-products' : 'hide-products', async () => {
      const selectedLinks = links.items.filter((link) =>
        selected.includes(link.id),
      );
      if (selectedLinks.length !== selected.length)
        throw new Error(
          'Promeni stranu/filter pa izaberi proizvode koje želiš da izmeniš.',
        );
      if (!active && selectedLinks.some(link => (link.supplierLinks ?? [link]).some(hasStock))
        && !window.confirm('Neki izabrani artikli su na stanju kod dobavljača. Da li ipak želiš da ih sakriješ sa sajta?')) return;
      const productIds = [
        ...new Set(selectedLinks.map((link) => link.productId)),
      ];
      const results = [];
      for (let offset = 0; offset < productIds.length; offset += 4) {
        results.push(...await Promise.allSettled(
          productIds.slice(offset, offset + 4).map((id) => adminCatalogApi.setProductVisibility(id, active)),
        ));
      }
      const succeeded = results.filter(
        (result) => result.status === 'fulfilled',
      ).length;
      const failed = results.length - succeeded;
      setSelected([]);
      setMessage(
        `${active ? 'Prikazano' : 'Sakriveno'} ${succeeded} proizvoda${
          failed ? `; neuspešno: ${failed}` : ''
        }.${
          selectedLinks.length > productIds.length
          ? ` ${selectedLinks.length - productIds.length} dupliranih linkova je spojeno po proizvodu.`
          : ''}`,
      );
      if (failed) {
        const firstFailure = results.find(
          (result) => result.status === 'rejected',
        );
        setError(
          firstFailure.reason?.message || 'Neki proizvodi nisu izmenjeni.',
        );
      }
    });
  const openPause = (codes) => {
    setPause(codes);
    setPauseMode('schedule');
    setDuration('24');
    setUntil('');
    setReason('');
  };
  const savePause = () =>
    run('pause', async () => {
      let end = null;
      if (duration === 'date') {
        if (!until || Date.parse(until) <= Date.now())
          throw new Error('Izaberi datum i vreme u budućnosti.');
        end = new Date(until).toISOString();
      } else if (duration !== 'manual')
        end = new Date(Date.now() + Number(duration) * 3600000).toISOString();
      await adminCatalogApi.pauseSuppliers({
        providers: pause,
        mode: pauseMode,
        until: end,
        reason,
      });
      setPause(null);
      setMessage('Ručna pauza je postavljena za ceo backend.');
    });
  const exportCsv = () =>
    run('export', async () => {
      const csv = await adminCatalogApi.supplierLinks(filters, true);
      const url = URL.createObjectURL(
        new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = `dobavljaci-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage('Izvezeni su svi linkovi trenutnog filtera.');
    });
  const totals = providers.reduce(
    (a, p) => ({
      active: a.active + Number(p.ownActive || 0),
      disabled: a.disabled + Number(p.ownDisabled || 0),
      problems: a.problems + Number(p.problems || 0),
      initial: a.initial + Number(p.initialPending || 0),
    }),
    { active: 0, disabled: 0, problems: 0, initial: 0 },
  );
  const sums = statistics.items.reduce((a, row) => {
    for (const field of [
      'completed',
      'available',
      'missing',
      'outOfStock',
      'errors',
      'durationMs',
      'skipped',
      'disabled',
    ])
      a[field] = (a[field] || 0) + Number(row[field] || 0);
    a.maxDurationMs = Math.max(
      a.maxDurationMs || 0,
      Number(row.maxDurationMs || 0),
    );
    return a;
  }, {});
  return (
    <div className="sq-dashboard space-y-6">
      <div className="sq-overview flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-neutral-900">
            <Truck />
            Dobavljači
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            Praćenje zaliha i provera dobavljača
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className={button}
            disabled={!!busy}
            onClick={() => void run('refresh', load)}
          >
            <RefreshCw size={14} />
            Osveži
          </button>
          {canWrite && (
            <>
              <button
                className={button}
                disabled={!!busy}
                onClick={() => openPause(CODES)}
              >
                <Pause size={14} />
                Pauziraj sve
              </button>
              <button
                className={button}
                disabled={!!busy || !providers.some((p) => p.manualPaused)}
                onClick={() =>
                  void run('resume', async () => {
                    await adminCatalogApi.resumeSuppliers(CODES);
                    setMessage(
                      'Ručne pauze su ukinute. Automatska zaštita ostaje ako je aktivna.',
                    );
                  })
                }
              >
                <Play size={14} />
                Ukini ručne pauze
              </button>
            </>
          )}
        </div>
      </div>
      <nav className="sq-jumps" aria-label="Odeljci pregleda dobavljača">
        <a href="#si-heading">Promene zaliha</a>
        <a href="#sq-sources">Dobavljači</a>
        <a href="#supplier-links-heading">Linkovi i grupne akcije</a>
        <a href="#sq-statistics">Statistika</a>
      </nav>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          className="rounded-xl bg-blue-50 p-3 text-sm text-blue-800"
        >
          {message}
        </p>
      )}
      {Object.entries(loadErrors).filter(([key, message]) => key !== 'links' && key !== 'inbox' && message).map(([key, message]) => <p key={key} role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">{{ providers: 'Dobavljači', statistics: 'Statistika', timeline: 'Raspored' }[key]}: {message} <button onClick={() => void load()}>Pokušaj ponovo</button></p>)}
      <SupplierStockInbox data={inbox} current={inbox.key===inboxKey} filter={inboxFilter} busy={!!busy}
        onFilter={value=>{setInboxFilter(value);setInboxPages([]);}}
        onPage={cursor=>setInboxPages(pages=>[...pages,cursor])} canGoBack={inboxPages.length>0}
        onBack={()=>setInboxPages(pages=>pages.slice(0,-1))} onRead={markRead} onOpen={openProduct}
        error={loadErrors.inbox} onRetry={()=>load()} />
      {!ready.providers ? (!loadErrors.providers && <AdminSkeleton rows={5} cards />) : <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
        <Stat label="Aktivni linkovi firme" value={number(totals.active)} onClick={()=>openMetric('active')} />
        <Stat label="Isključeni linkovi" value={number(totals.disabled)} onClick={()=>openMetric('disabled')} />
        <Stat
          label="Linkovi sa problemom"
          onClick={()=>openMetric('problems')} value={number(totals.problems)}
          tone="text-amber-700"
        />
        <Stat
          label="Početne provere na čekanju"
          onClick={()=>openMetric('initial')} value={number(totals.initial)}
        />
        <Stat
          label="Provere u toku"
          onClick={()=>openMetric('running')} value={number(providers.reduce((n,p)=>n+Number(p.ownRunning || 0),0))}
        />
      </div>
      </>}
      <div id="sq-sources" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {!ready.providers && !loadErrors.providers && <AdminSkeleton rows={3} cards />}
        {providers.map((p) => {
          const automatic =
              !!p.pausedUntil &&
              (p.intervalSeconds || Date.parse(p.pausedUntil) > now),
            manual = !!p.manualPaused;
          const paused = manual || automatic;
          return (
            <section key={p.providerCode} className="sq-provider-card" aria-label={NAMES[p.providerCode]}>
              <div className="flex items-center justify-between gap-2">
                <h3><button type="button" className="sq-card-title" onClick={()=>openMetric(null,p.providerCode)}>{NAMES[p.providerCode]} <span aria-hidden="true">↗</span></button></h3>
                <button type="button" onClick={() => openMetric('active', p.providerCode)}
                  title={`Prikaži uključene linkove za ${NAMES[p.providerCode]}`}
                  className={`rounded-full px-2.5 py-1 text-sm font-semibold ${paused ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}
                >
                  {manual && automatic
                    ? 'Obe pauze'
                    : manual
                      ? 'Ručna pauza'
                      : automatic
                        ? 'Automatska zaštita'
                        : 'Radi'}
                </button>
              </div>
              <div className="sq-stock-pair">
                {[['in_stock','Na stanju',p.inStock],['out_of_stock','Nema na stanju',p.outOfStock]].map(([key,label,count]) =>
                  <button key={key} type="button" data-stock={key}
                    aria-label={`${NAMES[p.providerCode]}, ${label}, ${number(count)}`}
                    aria-pressed={criteria.metric === key && criteria.providers === p.providerCode}
                    onClick={() => openMetric(key,p.providerCode)}><strong>{number(count)}</strong><span>{label}</span></button>)}
              </div>
              <div className="sq-card-counts">
                {[
                  ['active','Aktivni',p.ownActive],['disabled','Isključeni',p.ownDisabled],
                  ['unverified','Bez potvrde provere',p.unverified],['problems','Problemi',p.problems],
                  ['confirmations','Čekaju potvrdu',p.confirmations],['running','U toku',p.ownRunning],
                  ['initial','Čekaju prvu proveru',p.initialPending],['cycle_limit','Isključeni na 10/10',p.cycleLimit],
                  ['recent_access','Greške pristupa u 2 h',p.recentAccess],
                ].map(([key,label,count]) => <button key={key} type="button" data-metric={key}
                  aria-label={`${NAMES[p.providerCode]}, ${label}, ${number(count)}`}
                  aria-pressed={criteria.metric === key && criteria.providers === p.providerCode}
                  onClick={() => openMetric(key,p.providerCode)}><strong>{number(count)}</strong><span>{label}</span></button>)}
              </div>
              <details className="sq-card-details"><summary>Raspored i zdravlje sajta</summary>
              {p.capacity ? (
                <div className="mt-4 text-xs">
                  <div className="flex justify-between">
                    <span>
                      Red: {p.occupied} / {p.capacity}
                    </span>
                    <span>
                      Slobodno: {Math.max(0, p.capacity - p.occupied)} ·{' '}
                      {Math.round((p.occupied / p.capacity) * 100)}%
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 rounded bg-neutral-100">
                    <div
                      className="h-full rounded bg-neutral-800"
                      style={{
                        width: `${Math.min(100, (p.occupied / p.capacity) * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="mt-2 text-neutral-500">
                    Interval {(p.regularIntervalSeconds || p.intervalSeconds) / 60} min · ciklus {p.cycleDays || 10} dana
                  </p>
                  <p className="text-neutral-500">
                    Početak prvog ciklusa: {date(p.cycleEpoch)}
                  </p>
                  <p className="text-neutral-500">
                    Sledeći ciklus: {date(p.nextCycleAt)}
                  </p>
                </div>
              ) : (
                <p className="mt-4 text-xs text-neutral-500">
                  Postojeći nedeljni raspored · razmak zahteva najmanje 60s
                </p>
              )}
              <div className="mt-3 space-y-1 text-xs text-neutral-600">
                <p>Poslednja provera: {date(p.lastCheckedAt)}</p>
                <p>
                  {paused ? 'Planirani termin (pauza)' : 'Naredna provera'}:{' '}
                  {date(p.nextCheckAt)}
                </p>

                <p>
                  Neuspešni uzorci za ceo sajt u 2 h: {p.badCount}/{p.sampleCount} (
                  {p.sampleCount
                    ? Math.round((p.badCount / p.sampleCount) * 100)
                    : 0}
                  %)
                </p>
                <p>
                  Proba sajta:{' '}
                  {p.healthCheckedAt
                    ? `${p.healthOk ? 'uspešna' : 'neuspešna'} · ${date(p.healthCheckedAt)}`
                    : 'Nije provereno'}
                </p>
              </div>
              </details>
              {manual && (
                <div className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                  <strong>
                    {p.manualPauseMode === 'all'
                      ? 'Sve provere'
                      : 'Samo raspored'}
                  </strong>
                  <p>
                    {p.manualPauseUntil
                      ? `Do ${date(p.manualPauseUntil)}`
                      : 'Do ručnog nastavka'}
                  </p>
                  <p>{p.manualPauseReason || 'Bez navedenog razloga'}</p>
                  <p className="mt-1 break-all">
                    Postavio: {p.manualPauseBy} · {date(p.manualPauseAt)}
                  </p>
                </div>
              )}
              {automatic && (
                <p className="mt-2 rounded-lg bg-orange-50 p-3 text-xs text-orange-800">
                  {p.pauseReason || 'Zaštita sajta'} · sledeća proba{' '}
                  {date(p.pausedUntil)}
                </p>
              )}
              {canWrite && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    className={button}
                    disabled={!!busy}
                    onClick={() => openPause([p.providerCode])}
                  >
                    <Pause size={12} />
                    Pauziraj
                  </button>
                  {manual && (
                    <button
                      className={button}
                      disabled={!!busy}
                      onClick={() =>
                        void run('resume', () =>
                          adminCatalogApi.resumeSuppliers([p.providerCode]),
                        )
                      }
                    >
                      <Play size={12} />
                      Ukini pauzu
                    </button>
                  )}
                  <button
                    className={button}
                    disabled={!!busy || !!p.probeRequestedAt}
                    onClick={() =>
                      void run('probe', async () => {
                        await adminCatalogApi.probeSupplier(p.providerCode);
                        setMessage(
                          p.providerCode === 'qandq'
                            ? 'Proba Stiliusa je dodata u red za DAJA Studio. Ručna pauza ostaje.'
                            : 'Proba sajta je zakazana. Ručna pauza ostaje.',
                        );
                      })
                    }
                  >
                    <RefreshCw size={12} />
                    {p.probeRequestedAt ? 'Proba zakazana…' : 'Proveri sajt'}
                  </button>
                </div>
              )}
            </section>
          );
        })}
      </div>
      <SupplierLinksWorkspace
        links={links} current={links.filterKey === filterKey && searchValue.trim() === search}
        loadError={loadErrors.links} onRetry={() => load()} criteria={criteria} onFilter={updateCriteria} onReset={resetFilters}
        search={searchValue} onSearch={changeSearch} brands={brands} departments={departments}
        sort={sort} direction={direction} page={page} onPage={changePage}
        onSort={value => { setSort(value); changePage(1); }}
        onDirection={() => { setDirection(value => value === 'asc' ? 'desc' : 'asc'); changePage(1); }}
        selected={selected} onSelect={setSelected} busy={!!busy} now={now}
        canWrite={canWrite} canChangeVisibility={canChangeVisibility}
        onExport={exportCsv} onCheck={(ids, bulk) => act('check', ids, bulk)}
        onReactivate={ids => act('reactivate', ids)}
        onDisable={ids => { setReason(''); setDisableIds(ids); }}
        onVisibility={setSelectedProductVisibility}
        onOpen={openProduct}
      />
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold" id="sq-statistics">Statistika provera</h3>
          <div className="flex gap-2">
            <ProviderSelect value={provider} onChange={setProvider} />
            <select
              className={input}
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              <option value="24h">24 sata</option>
              <option value="7d">7 dana</option>
              <option value="30d">30 dana</option>
            </select>
          </div>
        </div>
        {!ready.statistics ? (!loadErrors.statistics && <AdminSkeleton rows={3} />) : <>
        <p className="mt-2 text-xs text-neutral-500">
          Prikupljanje od {date(statistics.startedAt)} · čuvanje 30 dana ·
          rezultati artikala tvoje firme
        </p>
        <div className="my-4 grid grid-cols-2 gap-3 lg:grid-cols-6">
          <Stat label="Završene provere" value={number(sums.completed)} />
          <Stat
            label="Greške pristupa"
            value={`${sums.completed ? Math.round((sums.errors / sums.completed) * 100) : 0}%`}
          />
          <Stat
            label="Prosečno trajanje"
            value={`${((sums.durationMs || 0) / Math.max(1, sums.completed || 0) / 1000).toFixed(1)}s`}
          />
          <Stat
            label="Najduža provera"
            value={`${((sums.maxDurationMs || 0) / 1000).toFixed(1)}s`}
          />
          <Stat label="Propušteni termini" value={number(sums.skipped)} />
          <Stat label="Automatska isključenja" value={number(sums.disabled)} />
        </div>
        <Chart rows={statistics.items} hours={statistics.hours || 24} />
        <p className="mt-4 text-xs text-neutral-500">
          Zajedničke zdravstvene probe: {number(statistics.health?.completed)} ·
          uspešne {number(statistics.health?.available)} · neuspešne{' '}
          {number(statistics.health?.errors)}
        </p>
        <details className="mt-3 text-xs text-neutral-500">
          <summary className="cursor-pointer">
            Kako se tumači stanje kod dobavljača?
          </summary>
          <p className="mt-2">
            Kod Stiliusa se stanje čita iz oznake zaliha na stranici artikla.
            Kod Ekke „Na stanju” može značiti da je stranica artikla dostupna
            kada sajt ne objavljuje stanje zaliha. Eksplicitna oznaka odsustva
            zaliha ima prednost. Greška pristupa znači nepoznato stanje.
            Ove provere ne menjaju lokalne zalihe ili cenu firme.
          </p>
        </details>
        </>}
      </section>

      <section className={panel}>
        <h3 className="flex items-center gap-2 text-lg font-bold">
          <Clock size={18} />
          Narednih 60 minuta
        </h3>
        <p className="mt-1 text-xs text-neutral-500">
          Predstojeći termini po minutima. Poslovi koji čekaju i prošli termini prikazani su iznad rasporeda.
          Zauzetost sistema može odložiti početak.
        </p>
        {!ready.timeline
          ? (!loadErrors.timeline && <AdminSkeleton cards rows={6} />)
          : <SupplierTimeline timeline={timeline} />}
      </section>
      {pause && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4">
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="supplier-pause-title"
          >
            <div className="flex items-center justify-between">
              <h3 id="supplier-pause-title" className="text-xl font-bold">
                Pauziraj{' '}
                {pause.length === 6 ? 'sve dobavljače' : NAMES[pause[0]]}
              </h3>
              <button
                aria-label="Zatvori"
                className={button}
                disabled={!!busy}
                onClick={() => setPause(null)}
              >
                <X size={16} />
              </button>
            </div>
            <p className="mt-3 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              <AlertTriangle className="shrink-0" size={18} />
              Pauza važi za ceo backend i sve firme koje koriste ove dobavljače.
            </p>
            <label className="mt-4 block text-sm">
              Režim
              <select
                className={`${input} mt-1 w-full`}
                value={pauseMode}
                onChange={(e) => setPauseMode(e.target.value)}
              >
                <option value="schedule">Samo raspored</option>
                <option value="all">Sve provere</option>
              </select>
            </label>
            <p className="mt-1 text-xs text-neutral-500">
              {pauseMode === 'schedule'
                ? 'Novi i promenjeni linkovi se i dalje proveravaju. Redovne, potvrdne i vanredne provere čekaju.'
                : 'Čekaju i novi linkovi, provera URL-a i automatske zdravstvene probe. Ručna proba sajta ostaje dostupna.'}
            </p>
            <label className="mt-4 block text-sm">
              Trajanje
              <select
                className={`${input} mt-1 w-full`}
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
              >
                <option value="1">1 sat</option>
                <option value="6">6 sati</option>
                <option value="24">24 sata</option>
                <option value="date">Do izabranog datuma</option>
                <option value="manual">Do ručnog nastavka</option>
              </select>
            </label>
            {duration === 'date' && (
              <input
                aria-label="Kraj pauze"
                className={`${input} mt-2 w-full`}
                type="datetime-local"
                value={until}
                onChange={(e) => setUntil(e.target.value)}
              />
            )}
            <label className="mt-4 block text-sm">
              Razlog (opciono)
              <input
                className={`${input} mt-1 w-full`}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <p className="mt-3 text-xs text-neutral-500">
              Već započete provere se završavaju. Propušteni redovni termini se
              ne nadoknađuju.
            </p>
            {error && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                className={button}
                disabled={!!busy}
                onClick={() => setPause(null)}
              >
                Otkaži
              </button>
              <button
                className={`${button} !bg-neutral-900 !text-white`}
                disabled={!!busy}
                onClick={() => void savePause()}
              >
                Postavi pauzu
              </button>
            </div>
          </div>
        </div>
      )}
      {disableIds && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4">
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="supplier-disable-title"
          >
            <h3 id="supplier-disable-title" className="text-xl font-bold">
              Isključi {disableIds.length} linkova?
            </h3>
            <p className="mt-3 text-sm text-neutral-600">
              Isključuju se samo provere izabranih linkova. Ostali dobavljači istog artikla nastavljaju da se proveravaju.
            </p>
            <input
              aria-label="Razlog isključenja"
              className={`${input} mt-4 w-full`}
              placeholder="Razlog (opciono)"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="mt-5 flex justify-end gap-2">
              <button className={button} onClick={() => setDisableIds(null)}>
                Otkaži
              </button>
              <button
                className={`${button} !bg-red-600 !text-white`}
                disabled={!!busy}
                onClick={() => {
                  const ids = disableIds;
                  setDisableIds(null);
                  void act('disable', ids);
                }}
              >
                Isključi linkove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
