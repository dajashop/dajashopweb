import ProgressiveImage from '../../../components/ui/ProgressiveImage.jsx';
import AdminSkeleton, { AdminTableSkeleton } from '../../../components/AdminSkeleton.jsx';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  CircleAlert,
  Edit3,
  Eye,
  Users,
} from 'lucide-react';
import { adminCatalogApi, workforceApi } from '../../../services/dajaPlatform';
import WorkforcePricing from './WorkforcePricing';
import WorkforceTimeline from './WorkforceTimeline';
import WorkforceProductFilters from './WorkforceProductFilters';
import { workDate, shiftWorkDate } from '../utils/workforceAnalytics';
import { qualityKey, rsd } from '../utils/workforce';

const date = (value) =>
  value
    ? new Date(value).toLocaleString('sr-RS', {
        timeZone: 'Europe/Belgrade',
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Još nema unosa';
const status = (p) =>
  p.deletedAt
    ? 'Obrisan'
    : {
        approved: 'Odobren',
        changes_requested: 'Vraćen na doradu',
        pending: 'Na proveri',
      }[p.qualityReviewStatus] || 'Na proveri';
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
  const [detailLoading, setDetailLoading] = useState(false);
  const [filters, setFilters] = useState({});
  const [resultMember, setResultMember] = useState(null);
  const productUserId = resultMember?.id || selected?.id;
  const productHeading = useRef(null);
  const focusProducts = useRef(false);
  const returnPoint = useRef(null);
  const showProducts = (criteria, member = resultMember || selected) => {
    if (!resultMember) returnPoint.current = { element: document.activeElement, y: window.scrollY, filters, fromMembers: !selected };
    focusProducts.current = true;
    if (!selected) setSelected(member);
    setResultMember(member);
    setProducts([]);
    setProductsError('');
    setProductsLoading(true);
    setFilters({ ...criteria });
  };
  const backToStats = () => {
    setResultMember(null);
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
  const showDays = (start, end) => showProducts({from:shiftWorkDate(today,start),to:shiftWorkDate(today,end)});

  const memberDays = (member,start,end) => {
    const day = member.today || today;
    showProducts({from:shiftWorkDate(day,start),to:shiftWorkDate(day,end)},member);
  };
  const showLatest = member => showProducts({productId:member.lastProductId},member);
  const [busy, setBusy] = useState('');
  const [revision, setRevision] = useState(0);
  const selection = useRef(0);
  const [products, setProducts] = useState([]);
  const [productTotal, setProductTotal] = useState(0);
  const [nextOffset, setNextOffset] = useState(null);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsError, setProductsError] = useState('');
  const productVersion = useRef(0);
  const pageInFlight = useRef(false);
  const moreProducts = useRef(null);
  const loadMoreRef = useRef(null);
  const refresh = () => setRevision((value) => value + 1);
  useEffect(() => {
    if (selected) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setError('');
    workforceApi
      .list()
      .then((rows) => {
        if (!cancelled) setMembers(rows);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revision, selected]);
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setDetailError('');
    setDetailLoading(true);
    workforceApi
      .member(selected.id, { paged: '1' })
      .then((value) => {
        if (!cancelled) setDetail(value);
      })
      .catch((err) => {
        if (!cancelled) setDetailError(err.message || 'Detalji zaposlenog nisu učitani.');
      })
      .finally(() => { if (!cancelled) setDetailLoading(false); });
    return () => {
      cancelled = true;
    };
  }, [selected, revision]);
  const edit = async (product) => {
    const request = ++selection.current;
    setBusy(product.id);
    setError('');
    try {
      const full = await adminCatalogApi.getProduct(product.id);
      if (selection.current === request) onEditProduct({ product: full, onSuccess: refresh, reviewContext: { product, onReviewed: refresh } });
    } catch (err) {
      setError(err.message || 'Artikal nije moguće otvoriti.');
    } finally {
      if (selection.current === request) setBusy('');
    }
  };
  const approve = async (product) => {
    setBusy(product.id);
    setError('');
    try {
      await workforceApi.reviewProduct(product.id, 'approved');
      refresh();
    } catch (err) {
      setError(err.message || 'Odobrenje nije uspelo.');
    } finally {
      setBusy('');
    }
  };
  const worker =
    detail?.summary || members.find((m) => m.id === selected?.id) || selected;
  useEffect(() => {
    const version = ++productVersion.current;
    setProducts([]); setProductTotal(0); setNextOffset(0); setProductsError('');
    pageInFlight.current = Boolean(productUserId); setProductsLoading(Boolean(productUserId));
    if (!productUserId) return undefined;
    const timer = setTimeout(() => {
      workforceApi.products(productUserId, { limit: 30, offset: 0, ...filters }).then(page => {
        if (version !== productVersion.current) return;
        setProducts(page.items); setProductTotal(page.total); setNextOffset(page.nextOffset);
      }).catch(error => {
        if (version === productVersion.current) setProductsError(error.message || 'Artikli nisu učitani.');
      }).finally(() => {
        if (version === productVersion.current) { pageInFlight.current = false; setProductsLoading(false); }
      });
    }, 250);
    return () => { clearTimeout(timer); productVersion.current = version + 1; };
  }, [productUserId, filters, revision]);
  const sortColumn = (sort) => setFilters(current => {
    const ascending = current.sort === sort ? current.direction !== 'asc' : ['name','status'].includes(sort);
    return { ...current, sort, direction: ascending ? 'asc' : 'desc' };
  });
  const loadMoreProducts = () => {
    if (!productUserId || pageInFlight.current || nextOffset === null) return;
    const version = productVersion.current;
    pageInFlight.current = true; setProductsLoading(true); setProductsError('');
    workforceApi.products(productUserId, { limit: 30, offset: nextOffset, ...filters }).then(page => {
      if (version !== productVersion.current) return;
      if (nextOffset > 0 && !page.items.length) {
        refresh();
        return;
      }
      setProducts(current => [...new Map([...current,...page.items].map(product => [product.id,product])).values()]);
      setProductTotal(page.total); setNextOffset(page.nextOffset);
    }).catch(error => {
      if (version === productVersion.current) setProductsError(error.message || 'Artikli nisu učitani.');
    }).finally(() => {
      if (version === productVersion.current) { pageInFlight.current = false; setProductsLoading(false); }
    });
  };
  loadMoreRef.current = loadMoreProducts;
  useEffect(() => {
    const element = moreProducts.current;
    if (!element || nextOffset === null || productsLoading || productsError) return undefined;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) loadMoreRef.current();
    }, { rootMargin: '300px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [selected, detail, products.length, nextOffset, productsLoading, productsError]);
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
                setBusy('');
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
      {selected && <div hidden={Boolean(resultMember)} className="space-y-5"><WorkforceTimeline key={`timeline:${selected.id}`} userId={selected.id} revision={revision} onShowProducts={showProducts} />
      <WorkforcePricing key={`pricing:${selected.id}`} userId={selected.id} departments={departments} brands={brands} onSaved={refresh} /></div>}
      {!selected ? (
        <>
          <WorkforcePricing
            departments={departments}
            brands={brands}
            onSaved={refresh}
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
                  <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => { setDetail(null); setDetailError(''); setError(''); setDetailLoading(true); setSelected(member); }}>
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
      ) : !detail && !resultMember ? (
        detailError ? <p role="alert" className="p-8 text-red-600">Detalji nisu učitani. <button onClick={refresh}>Pokušaj ponovo</button></p> : <AdminSkeleton label="Učitavanje artikala i obračuna" />
      ) : (
        <>

          <details hidden={Boolean(resultMember)} className="rounded-2xl border border-neutral-200 bg-white p-5">
            <summary className="mb-3 cursor-pointer text-sm font-bold">Ukupni podaci zaposlenog i obračun</summary>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            <Metric label="Danas" onClick={() => showDays(0,0)} value={worker.createdToday} />
            <Metric label="Juče" onClick={() => showDays(-1,-1)} value={worker.createdYesterday} />
            <Metric label="Poslednjih 7 dana" onClick={() => showDays(-6,0)} value={worker.createdLast7Days ?? '—'} />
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
                  {productsLoading && !products.length ? '(…)' : `(${productTotal})`}
                </span>
                </h3>
              </div>
              <WorkforceProductFilters filters={filters} onChange={setFilters} departments={departments} brands={brands} categories={categories} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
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
                <tbody className="divide-y divide-neutral-100" aria-busy={productsLoading}>
                  {productsLoading && !products.length && <AdminTableSkeleton variant="workforce" rows={3} />}
                  {products.map((product) => (
                    <tr
                      key={product.id}
                      className={
                        product.deletedAt
                          ? 'bg-neutral-50 text-neutral-400'
                          : product.qualityReviewStatus === 'changes_requested'
                            ? 'bg-amber-50'
                            : ''
                      }
                    >
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <ProgressiveImage
                            className="h-16 w-16 rounded-xl border border-neutral-100 bg-white object-contain"
                            src={
                              product.thumbnailUrl ||
                              product.primaryImageUrl ||
                              '/placeholder-watch.svg'
                            }
                            alt=""
                          />
                          <div>
                            <strong>{product.name}</strong>
                            <p className="mt-1 text-xs text-neutral-500">
                              Šifra: {product.sku || '—'}
                            </p>
                            <p className="mt-1 text-xs text-neutral-500">
                              {[
                                product.department,
                                product.brand,
                                product.category,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap p-4">
                        <b>
                          {product.compensationApprovedAt
                            ? `Obračunato: ${rsd(product.compensationAmountMinor)}`
                            : `Naknada: ${rsd(product.effectiveRateMinor)}`}
                        </b>
                      </td>
                      <td className="max-w-md p-4">
                        <button type="button" className="font-semibold hover:underline" onClick={() => showProducts({status:product.deletedAt ? 'deleted' : product.qualityReviewStatus || 'pending'})}>{status(product)}</button>
                        {filters.returned && <p className="mt-1 text-xs">Broj vraćanja · {product.returnCount}</p>}
                        {!product.deletedAt && (
                          <>
                            {product.qualityChecks?.length ? (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {product.qualityChecks.map((check) => {
                                  const field = qualityKey(check);
                                  const canFilter = Boolean(field);
                                  const Badge = canFilter ? 'button' : 'span';
                                  return <Badge
                                    title={canFilter ? (check.complete ? 'Prikaži artikle sa podatkom · ' : 'Prikaži artikle bez podatka · ') + check.label : undefined}
                                    onClick={canFilter ? () => showProducts({[check.complete ? 'present' : 'missing']:[field]}) : undefined}
                                    key={check.label}
                                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-medium ${
                                      check.complete
                                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                        : 'border-red-200 bg-red-50 text-red-800'
                                    }`}
                                  >
                                    {check.complete ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}
                                    {check.label}
                                  </Badge>;
                                })}
                              </div>
                            ) : (
                              <ul className="mt-2 space-y-1 text-xs text-amber-800">
                                {product.qualityMissing?.map((item) => (
                                  <li key={item}>Nedostaje: {item}</li>
                                ))}
                              </ul>
                            )}
                            {product.qualityChecks?.length > 0 && !product.qualityMissing?.length && (
                              <p className="mt-2 text-xs font-medium text-emerald-700">Kompletan artikal — spreman za odobrenje</p>
                            )}
                            {product.qualityReviewNote && (
                              <p className="mt-3 whitespace-pre-wrap break-words rounded-lg border border-amber-200 bg-amber-100/50 p-2 text-xs text-amber-900">
                                <b>Vaša napomena:</b>{' '}
                                {product.qualityReviewNote}
                              </p>
                            )}
                          </>
                        )}
                      </td>
                      <td className="p-4 text-xs text-neutral-500">
                        <p>{date(product.createdAt)}</p>
                        <p className="mt-2">
                          Izmena: {date(product.updatedAt)}
                        </p>
                      </td>
                      <td className="p-4">
                        {!product.deletedAt && (
                          <div className="flex flex-col items-start gap-2">
                            <div className="flex gap-2">
                              <a
                                href={`/product/${product.slug}`}
                                target="_blank"
                                rel="noreferrer"
                                title="Pogledaj proizvod"
                                className="rounded-lg border p-2"
                              >
                                <Eye size={16} />
                              </a>
                              <button
                                disabled={!!busy}
                                title="Izmeni proizvod i napiši napomenu"
                                className="flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-50"
                                onClick={() => void edit(product)}
                              >
                                <Edit3 size={14} /> Izmeni
                              </button>
                            </div>
                            {product.qualityReviewStatus !== 'approved' && (
                              <button
                                disabled={!!busy}
                                title="Odobri jednom za obračun"
                                className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
                                onClick={() => void approve(product)}
                              >
                                Odobri za obračun
                              </button>
                            )}
                            <button
                              disabled={!!busy}
                              className="text-xs font-semibold text-amber-800"
                              onClick={() => void edit(product)}
                            >
                              Napiši zadatak za doradu
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div ref={moreProducts} className="p-4 text-center text-sm text-neutral-500" aria-live="polite">
              {productsLoading ? 'Učitavanje artikala…' : productsError ? <><p role="alert" className="text-red-700">{productsError}</p><button type="button" onClick={loadMoreProducts} className="mt-2 rounded-lg border px-3 py-2">Pokušaj ponovo</button></> : nextOffset !== null ? <button type="button" onClick={loadMoreProducts} className="rounded-lg border px-3 py-2">Učitaj još 30</button> : products.length > 0 ? `Prikazano ${products.length} od ${productTotal}` : null}
            </div>
            {!productsLoading && !productsError && !products.length && (
              <p className="p-8 text-center text-neutral-500">
                Nema artikala za izabrani filter.
              </p>
            )}
          </section>
          <details hidden={Boolean(resultMember)} className="rounded-2xl border border-neutral-200 bg-white p-5">
            <summary className="cursor-pointer font-bold">
              Istorija rada i kontrole · poslednjih 250 događaja
            </summary>
            <div className="mt-4 divide-y divide-neutral-100">
              {(detail?.activity || []).map((event) => (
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
              {!detail?.activity?.length && (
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
