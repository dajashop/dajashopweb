import { onceVisible } from '../../../services/visibleAdminRefresh';
import WorkforceProductRow from './WorkforceProductRow';
import useWorkforceProducts from '../../../hooks/useWorkforceProducts';
import './WorkforceProducts.css';
import AdminSkeleton from '../../../components/AdminSkeleton.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Clock3,
  Users,
} from 'lucide-react';
import { adminCatalogApi, workforceApi } from '../../../services/dajaPlatform';
import WorkforcePricing from './WorkforcePricing';
import WorkforceTimeline from './WorkforceTimeline';
import WorkforceProductFilters from './WorkforceProductFilters';
import { workDate, shiftWorkDate } from '../utils/workforceAnalytics';
import { rsd } from '../utils/workforce';

const date = (value) =>
  value
    ? new Date(value).toLocaleString('sr-RS', {
        timeZone: 'Europe/Belgrade',
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Još nema unosa';
const operations = {
  quality_approved: 'Odobreno za obračun',
  quality_changes_requested: 'Vraćeno na doradu',
  created: 'Kreiranje',
  updated: 'Izmena',
  deleted: 'Brisanje',
  create: 'Kreiranje',
  update: 'Izmena',
  delete: 'Brisanje',
};
function Metric({ label, value, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} className={`rounded-xl bg-neutral-50 p-4 text-left ${onClick ? 'hover:bg-emerald-50 focus-visible:outline-emerald-600' : ''}`} >
      <p className="text-xs text-neutral-500">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-neutral-900">
        {value ?? 0}
      </p>
    </Tag>
  );
}
export default function WorkforcePanel({ departments = [], categories = [], brands = [], onEditProduct }) {
  const [members, setMembers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [sections, setSections] = useState({});
  const sectionOpen = name => Boolean(selected && sections[name] === selected.id);
  const toggleSection = (name, open) => {
    const memberId = open ? selected.id : null;
    setSections(previous => previous[name] === memberId ? previous : {...previous, [name]: memberId});
  };
  const summaryOpen = sectionOpen('summary');
  const historyOpen = sectionOpen('activity');
  const [detailLoading, setDetailLoading] = useState(false);
  const [filters, setFilters] = useState({});
  const [resultMember, setResultMember] = useState(null);
  const productUserId = resultMember?.id || selected?.id;
  const productHeading = useRef(null);
  const focusProducts = useRef(false);
  const returnPoint = useRef(null);
  const [expectedCount, setExpectedCount] = useState(null);
  const showProducts = useCallback((criteria, member = resultMember || selected, count = null) => {
    if (!resultMember) returnPoint.current = { element: document.activeElement, y: window.scrollY, filters, fromMembers: !selected };
    focusProducts.current = true;
    if (!selected) setSelected(member);
    setResultMember(member);
    const statusCount = {approved:member?.approvedCount,pending:member?.pendingCount,changes_requested:member?.changesRequestedCount,deleted:member?.deletedCount};
    const allTimeCount = Object.keys(criteria).length === 0 ? member?.createdTotal :
      criteria.returned ? member?.returnedProductsCount : criteria.completeness === 'incomplete' ? member?.incompleteCount :
      criteria.payment === 'credited' ? member?.creditedCount : criteria.periodStart ? member?.createdInPeriod :
      !criteria.from ? statusCount[criteria.status] : null;
    setExpectedCount(criteria.productId ? 1 : count ?? allTimeCount ?? null);
    const history = criteria.from || criteria.periodStart || criteria.payment || criteria.returned || criteria.productId || Object.keys(criteria).length === 0;
    setFilters(history ? {status:'all',...criteria} : {...criteria});
  },[resultMember,selected,filters]);
  const backToStats = () => {
    setResultMember(null);
    setExpectedCount(null);
    if (returnPoint.current?.fromMembers) { setSelected(null); setDetail(null); setDetailError(''); }
    setFilters(returnPoint.current?.filters || {});
  };
  useEffect(() => {
    if (resultMember && focusProducts.current && productHeading.current) {
      focusProducts.current = false;
      productHeading.current.focus({preventScroll:true});
      productHeading.current.scrollIntoView({block:'start'});
    } else if (!resultMember && returnPoint.current) {
      const {element, y} = returnPoint.current;
      returnPoint.current = null;
      if (element?.isConnected) element.focus({preventScroll:true});
      window.scrollTo({top:y, behavior:'instant'});
    }
  }, [resultMember, filters]);
  const today = detail?.summary?.today || workDate(Date.now());


  const memberDays = (member,start,end) => {
    const day = member.today || today;
    const count = start === 0 ? member.createdToday : start === -1 ? member.createdYesterday : member.createdLast7Days;
    showProducts({from:shiftWorkDate(day,start),to:shiftWorkDate(day,end)},member,count);
  };
  const showLatest = member => showProducts({productId:member.lastProductId},member);
  const [busy, setBusy] = useState(() => new Set());
  const markBusy = useCallback((id, value) => setBusy(previous => {
    const next = new Set(previous);
    if (value) next.add(id); else next.delete(id);
    return next;
  }),[]);
  const [revision, setRevision] = useState(0);
  const selection = useRef(0);
  const overview = useRef(null);
  const statsDirty = useRef(false);
  const statsVisible = useRef(false);
  const refreshTimer = useRef();
  const refreshStats = useCallback(() => setRevision(value => value+1),[]);
  const flushStats = useCallback(() => {
    if (document.hidden || !statsDirty.current || !statsVisible.current) return;
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => {
      if (!document.hidden && statsVisible.current && statsDirty.current) {
        statsDirty.current = false;
        refreshStats();
      }
    },400);
  },[refreshStats]);
  const markStatsDirty = useCallback(() => { statsDirty.current = true; flushStats(); },[flushStats]);
  const {items:products, total:productTotal, nextOffset, ready, transition, loading:productsLoading,
    error:productsError, loadMore:loadMoreProducts, retry:retryProducts, changedProduct, refresh:refreshProducts} =
    useWorkforceProducts(productUserId,filters,markStatsDirty);
  const refresh = () => { refreshStats(); refreshProducts(); };
  const refreshRates = () => { refreshStats(); refreshProducts(true); };
  const moreProducts = useRef(null);
  useEffect(() => {
    const element = overview.current;
    if (!element || resultMember) return;
    const observer = new IntersectionObserver(entries => {
      statsVisible.current = entries.some(entry => entry.isIntersecting);
      flushStats();
    });
    observer.observe(element);
    document.addEventListener('visibilitychange', flushStats);
    return () => { document.removeEventListener('visibilitychange', flushStats); observer.disconnect(); statsVisible.current = false; clearTimeout(refreshTimer.current); };
  },[selected,resultMember,flushStats]);
  useEffect(() => {
    if (!document.hidden && !resultMember && selected && statsDirty.current) {
      statsDirty.current = false;
      refreshStats();
    }
  },[resultMember,selected,refreshStats]);
  useEffect(() => {
    if (selected) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setError('');
    const controller = new AbortController();
    const cancel = onceVisible(() => workforceApi
      .list({}, controller.signal)
      .then((rows) => {
        if (!cancelled) setMembers(rows);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      }));
    return () => {
      cancelled = true;
      cancel();
      controller.abort();
    };
  }, [revision, selected]);
  const detailSection = resultMember ? null : summaryOpen && historyOpen ? 'both' : summaryOpen ? 'summary' : historyOpen ? 'activity' : null;
  useEffect(() => {
    setDetailError('');
    if (!selected || !detailSection) {
      setDetailLoading(false);
      return;
    }
    const controller = new AbortController();
    setDetailLoading(true);
    const cancel = onceVisible(() => workforceApi.member(selected.id, { paged: '1', section: detailSection }, controller.signal)
      .then(value => { if (!controller.signal.aborted) setDetail(value); })
      .catch(err => { if (!controller.signal.aborted) setDetailError(err.message || 'Detalji zaposlenog nisu učitani.'); })
      .finally(() => { if (!controller.signal.aborted) setDetailLoading(false); }));
    return () => { cancel(); controller.abort(); };
  }, [selected, detailSection, revision]);
  const edit = useCallback(async (product) => {
    const request = ++selection.current;
    markBusy(product.id,true);
    setError('');
    try {
      const full = await adminCatalogApi.getProduct(product.id);
      if (selection.current === request) onEditProduct({ product: full, onSuccess: () => changedProduct(product.id), reviewContext: { product, onReviewed: () => changedProduct(product.id) } });
    } catch (err) {
      setError(err.message || 'Artikal nije moguće otvoriti.');
    } finally {
      markBusy(product.id,false);
    }
  },[onEditProduct,changedProduct,markBusy]);
  const approve = useCallback(async (product) => {
    markBusy(product.id,true);
    setError('');
    try {
      await workforceApi.reviewProduct(product.id, 'approved');
      changedProduct(product.id);
    } catch (err) {
      setError(err.message || 'Odobrenje nije uspelo.');
    } finally {
      markBusy(product.id,false);
    }
  },[changedProduct,markBusy]);
  const worker =
    detail?.summary || members.find((m) => m.id === selected?.id) || selected;
  const sortColumn = (sort) => setFilters(current => {
    const ascending = current.sort === sort ? current.direction !== 'asc' : ['name','status'].includes(sort);
    return { ...current, sort, direction: ascending ? 'asc' : 'desc' };
  });
  useEffect(() => {
    const element = moreProducts.current;
    if (!element || nextOffset === null || transition || productsLoading || productsError) return undefined;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) loadMoreProducts();
    }, { rootMargin: '300px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [selected, detail, products.length, nextOffset, transition, productsLoading, productsError, loadMoreProducts]);
  return (
    <div className="space-y-5">
      {!resultMember && <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
        <div>
          {selected && (
            <button
              className="mb-3 flex items-center gap-2 text-sm text-neutral-500"
              onClick={() => {
                selection.current++;
                setSelected(null);
                setDetail(null);
                setFilters({});
                focusProducts.current = false;
                setError('');
                setDetailError('');
                setBusy(new Set());
              }}
            >
              <ArrowLeft size={16} /> Svi zaposleni
            </button>
          )}
          <h2 className="text-2xl font-bold">
            {selected ? worker.name : 'Učinak zaposlenih'}
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            {selected
              ? worker.email
              : 'Unosi, kvalitet artikala i naknade — sve na jednom mestu.'}
          </p>
        </div>
        <button
          className="rounded-xl border border-neutral-200 px-4 py-2 text-sm font-semibold"
          disabled={loading || detailLoading}
          onClick={refresh}
        >
          Osveži podatke
        </button>
      </header>}
      {(error || (detailError && !resultMember)) && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">
          {error || detailError}
        </p>
      )}
      {selected && !(resultMember && returnPoint.current?.fromMembers) && <div ref={overview} hidden={Boolean(resultMember)} className="space-y-5"><WorkforceTimeline key={`timeline:${selected.id}`} userId={selected.id} revision={revision} onShowProducts={showProducts} />
      <WorkforcePricing key={`pricing:${selected.id}`} userId={selected.id} departments={departments} brands={brands} onSaved={refreshRates} /></div>}
      {!selected ? (
        <>
          <WorkforcePricing
            departments={departments}
            brands={brands}
            onSaved={refreshRates}
          />
          {loading && !members.length ? (
            <AdminSkeleton variant="employees" rows={6} label="Učitavanje zaposlenih" />
          ) : (
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {members.map((member) => (
                <article
                  key={member.id}
                  className="group rounded-2xl border border-neutral-200 bg-white p-6 text-left shadow-sm transition hover:border-emerald-500 hover:shadow-md focus-visible:outline-emerald-600"
                >
                  <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => { setDetail(null); setDetailError(''); setError(''); setSections({}); setSelected(member); }}>
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-lg font-bold text-emerald-800">
                      {(member.name || '?')
                        .split(' ')
                        .slice(0, 2)
                        .map((part) => part[0])
                        .join('')}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg font-bold">{member.name}</h3>
                      <p className="break-all text-xs text-neutral-500">
                        {member.email}
                      </p>
                    </div>
                    <ArrowUpRight
                      className="text-neutral-400 group-hover:text-emerald-700"
                      size={20}
                    />
                  </button>
                  <div className="my-5 grid grid-cols-2 gap-2">
                    <Metric label="Danas" onClick={() => memberDays(member,0,0)} value={member.createdToday} />
                    <Metric label="Juče" onClick={() => memberDays(member,-1,-1)} value={member.createdYesterday} />
                    <Metric label="Poslednjih 7 dana" onClick={() => memberDays(member,-6,0)} value={member.createdLast7Days ?? '—'} />
                    <Metric label="Ukupno" onClick={() => showProducts({},member)} value={member.createdTotal} />
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                    <button type="button" onClick={() => showProducts({status:'approved'},member)} className="text-emerald-700 hover:underline">
                      Odobreno: <b>{member.approvedCount}</b>
                    </button>
                    <button type="button" onClick={() => showProducts({status:'pending'},member)} className="hover:underline">
                      Na proveri: <b>{member.pendingCount}</b>
                    </button>
                    <button type="button" onClick={() => showProducts({status:'changes_requested'},member)} className="text-amber-700 hover:underline">
                      Na doradi: <b>{member.changesRequestedCount}</b>
                    </button>
                  </div>
                  <button type="button" disabled={!member.lastProductId} onClick={() => showLatest(member)} className="mt-5 flex w-full items-center gap-2 text-left border-t border-neutral-100 pt-4 text-xs text-neutral-500">
                    <Clock3 size={15} />
                    <span>
                      Poslednji dodat proizvod
                      <br />
                      <b className="font-medium text-neutral-700">
                        {date(member.lastProductAt)}
                      </b>
                    </span>
                  </button>
                  <button type="button" className="mt-4 flex w-full justify-between text-sm hover:underline" onClick={() => showProducts({payment:'credited'},member)}>
                    <span className="text-neutral-500">Obračunato ukupno</span>
                    <b>{rsd(member.approvedAmountMinor)}</b>
                  </button>
                </article>
              ))}
            </div>
          )}
          {!loading && !members.length && !error && (
            <div className="rounded-2xl bg-white p-12 text-center text-neutral-500">
              <Users className="mx-auto mb-3" />
              Još nema zaposlenih ili zabeleženih unosa.
            </div>
          )}
        </>
      ) : (
        <>

          <details open={sectionOpen('summary')} onToggle={event => toggleSection('summary', event.currentTarget.open)} hidden={Boolean(resultMember)} className="rounded-2xl border border-neutral-200 bg-white p-5">
            <summary className="mb-3 cursor-pointer text-sm font-bold">Ukupni podaci zaposlenog i obračun</summary>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            <Metric label="Danas" onClick={() => memberDays(worker,0,0)} value={worker.createdToday} />
            <Metric label="Juče" onClick={() => memberDays(worker,-1,-1)} value={worker.createdYesterday} />
            <Metric label="Poslednjih 7 dana" onClick={() => memberDays(worker,-6,0)} value={worker.createdLast7Days ?? '—'} />
            <Metric label="Ukupno dodatih" onClick={() => showProducts({})} value={worker.createdTotal} />
            <Metric label="Poslednjih 30 dana" onClick={() => showProducts({periodStart:worker.periodStart, periodEnd:worker.periodEnd})} value={worker.createdInPeriod} />
            <Metric label="Odobrenih trenutno" onClick={() => showProducts({status:'approved'})} value={worker.approvedCount} />
            <Metric label="Na proveri" onClick={() => showProducts({status:'pending'})} value={worker.pendingCount} />
            <Metric
              label="Na doradi trenutno"
              onClick={() => showProducts({status:'changes_requested'})} value={worker.changesRequestedCount}
            />
            <Metric label="Ukupno vraćanja" onClick={() => showProducts({returned:'yes'})} value={worker.returnedTotal} />
            <Metric
              label="Različitih vraćenih artikala"
              onClick={() => showProducts({returned:'yes'})} value={worker.returnedProductsCount}
            />
            <Metric label="Nepotpunih" onClick={() => showProducts({completeness:'incomplete'})} value={worker.incompleteCount} />
            <Metric label="Obrisanih" onClick={() => showProducts({status:'deleted'})} value={worker.deletedCount} />
            <Metric
              label="Obračunato ukupno"
              onClick={() => showProducts({payment:'credited'})}
              value={rsd(worker.approvedAmountMinor)}
            />
          </div>
          <p className="text-xs text-neutral-500">
            Poslednji unos: <button type="button" disabled={!worker.lastProductId} className="hover:underline" onClick={() => showLatest(worker)}>{date(worker.lastProductAt)}</button> · <button type="button" className="hover:underline" onClick={() => showProducts({payment:'credited'})}>Jednokratno obračunatih artikala: {worker.creditedCount || 0}</button> · Vreme:
            Europe/Belgrade. Ukupni unosi i obračun uključuju kasnije obrisane
            artikle.
          </p>
          </details>

          <section className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
            <div className="space-y-3 border-b border-neutral-100 p-5">
              <div ref={productHeading} tabIndex={-1} className="scroll-mt-40 focus:outline-none">
                {resultMember && <button type="button" onClick={backToStats} className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-emerald-800 hover:underline">
                  <ArrowLeft size={16} /> {returnPoint.current?.fromMembers ? 'Nazad na zaposlene' : 'Nazad na statistiku'}
                </button>}
                <h3 className="font-bold">{resultMember ? `Artikli · ${resultMember.name}` : 'Artikli zaposlenog'} <span aria-live="polite" className="text-neutral-500">
                  {!ready ? (expectedCount == null ? '(…)' : `(${expectedCount})`) : `(${productTotal})`}
                </span>
                </h3>
              </div>
              <WorkforceProductFilters filters={filters} onChange={value => { setExpectedCount(null); setFilters(value); }} departments={departments} brands={brands} categories={categories} />
            </div>
            <div className="wf-products-scroll">
              <table className="wf-products-table text-left text-sm" data-only-deleted={filters.status === 'deleted' || undefined}>
                <colgroup>{[23,12,37,14,14].map((width,index) => <col key={index} style={{width:width+'%'}} />)}</colgroup>
                <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
                  <tr>
                    {[
                      ['Artikal','name'], ['Naknada','fee'], ['Kontrola kvaliteta','status'], ['Unos / izmena','created'], ['Akcije',null],
                    ].map(([label,key]) => (
                      <th key={label} className="p-4" aria-sort={filters.sort === key ? filters.direction === 'asc' ? 'ascending' : 'descending' : undefined}>
                        {key ? <button type="button" className="inline-flex gap-2 uppercase hover:text-emerald-700" onClick={() => sortColumn(key)}>
                          {label} <span aria-hidden="true">{filters.sort === key ? filters.direction === 'asc' ? '↑' : '↓' : '↕'}</span>
                        </button> : label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100" aria-busy={productsLoading} inert={transition || undefined}>
                  {!ready && !productsError && Array.from({length:Math.min(30,expectedCount ?? Math.max(0,(worker?.createdTotal ?? 6) - (worker?.deletedCount || 0)))},(_,i) =>
                    <WorkforceProductRow key={i} statusFilter={filters.status} returned={filters.returned} />)}
                  {products.map(product => <WorkforceProductRow key={product.id} product={product} returned={filters.returned}
                    busy={busy.has(product.id)} onEdit={edit} onApprove={approve} onFilter={showProducts} />)}
                </tbody>
              </table>
            </div>
            <div ref={moreProducts} className="flex min-h-[72px] flex-col items-center justify-center gap-1 p-4 text-center text-sm text-neutral-500" aria-live="polite">
              {transition && !productsError && ready && <span className="text-xs">Primena filtera…</span>}
              {productsError ? <><p role="alert" className="text-red-700">{productsError}</p><button type="button" onClick={retryProducts} className="mt-2 rounded-lg border px-3 py-2">Pokušaj ponovo</button></> : productsLoading ? <span className="sr-only">Učitavanje artikala…</span> : nextOffset !== null ? <button type="button" onClick={loadMoreProducts} className="rounded-lg border px-3 py-2">Učitaj još 30</button> : products.length > 0 ? `Prikazano ${products.length} od ${productTotal}` : ready ? 'Nema artikala za izabrani filter.' : null}
            </div>
          </section>
          <details open={sectionOpen('activity')} onToggle={event => toggleSection('activity', event.currentTarget.open)} hidden={Boolean(resultMember)} className="rounded-2xl border border-neutral-200 bg-white p-5">
            <summary className="cursor-pointer font-bold">
              Istorija rada i kontrole · poslednjih 250 događaja
            </summary>
            <div className="mt-4 divide-y divide-neutral-100">
              {historyOpen && (detail?.activity || []).map((event) => (
                <details key={event.id} className="py-3 text-sm">
                  <summary className="cursor-pointer">
                    {operations[event.operation] || event.operation} ·{' '}
                    {detail.products.find((p) => p.id === event.aggregateId)
                      ?.name || event.productName}{' '}
                    <span className="ml-2 text-xs text-neutral-500">
                      {date(event.occurredAt)}
                    </span>
                  </summary>
                  {event.reason && (
                    <p className="mt-2 whitespace-pre-wrap text-amber-800">
                      {event.reason}
                    </p>
                  )}
                  <pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-neutral-50 p-3 text-xs">
                    {JSON.stringify(
                      { pre: event.beforePayload, posle: event.afterPayload },
                      null,
                      2,
                    )}
                  </pre>
                </details>
              ))}
              {!detailLoading && !detailError && !detail?.activity?.length && (
                <p className="text-sm text-neutral-500">
                  Nema zabeleženih aktivnosti.
                </p>
              )}
            </div>
          </details>
        </>
      )}
    </div>
  );
}
