import { onceVisible } from '../../../services/visibleAdminRefresh';
import AdminSkeleton from '../../../components/AdminSkeleton.jsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { workforceApi } from '../../../services/dajaPlatform';
import { useAuth } from '../../../hooks/useAuth';
import { useConsent } from '../../../context/ConsentContext';
import { readStoredValue, writeStoredValue } from '../../../services/consentStorage';
import { activityBucket, gapBucket, workforceModel, workDate, workHour, workTime, workNumber, workMinutes, workDuration, workOperation, shiftWorkDate, downloadWorkforceCsv } from '../utils/workforceAnalytics';
import { LineChart, ColumnChart, DonutChart, HorizontalChart, Heatmap, ActivityStrip } from './WorkforceCharts';
import { qualityKey, waitingRanges } from '../utils/workforce';
import './WorkforceTimeline.css';

const cards = [
  ['metrics', 'Glavni pokazatelji', 12, true], ['hourly', 'Unosi po satima', 8, true],
  ['types', 'Vrste aktivnosti', 4, false], ['growth', 'Napredak tokom dana', 6, true],
  ['timing', 'Vreme po artiklu', 6, true], ['rhythm', 'Ritam unosa', 4, false],
  ['peak', 'Najproduktivniji sati', 4, true], ['quality', 'Kvalitet artikala', 4, true],
  ['comparison', 'Lični napredak', 6, false], ['calendar', 'Kalendar aktivnosti', 6, false],
  ['missing', 'Najčešći nedostaci', 6, true], ['waiting', 'Čekanje na proveru i doradu', 6, false],
  ['groups', 'Učinak po brendu i odeljenju', 6, false], ['trend', 'Trend poslednjih 30 dana', 6, false],
  ['strip', 'Aktivnost kroz dan', 6, false], ['team', 'Poređenje zaposlenih', 12, false],
  ['timeline', 'Timeline', 12, true]
];
const defaults = () => Object.fromEntries(cards.map(([id, , span, visible]) => [id, { span, visible }]));
function normalizeLayout(value) {
  const base = defaults();
  for (const [id] of cards) if (value?.[id]) base[id] = { span: [4, 6, 8, 12].includes(value[id].span) ? value[id].span : base[id].span, visible: typeof value[id].visible === 'boolean' ? value[id].visible : base[id].visible };
  return base;
}
function Metric({ label, value, note, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return <Tag className="wa-metric" onClick={onClick}><span>{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</Tag>;
}
function Table({ headings, children }) {
  return <div className="wa-table-scroll"><table><thead><tr>{headings.map((heading) => <th key={heading}>{heading}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}

// Coalesce changes arriving during a read into one follow-up. Changing the
// employee or date cancels the obsolete request and its updates.
function useReportRead(load, revision) {
  const refresh = useRef(null);
  const [result, setResult] = useState({ data: null, error: '', loading: true });
  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    let pending = false;
    setResult({ data: null, error: '', loading: true });
    async function read() {
      if (running || document.hidden) { pending = true; return; }
      running = true;
      try {
        do {
          pending = false;
          setResult(previous => ({ ...previous, loading: true, error: '' }));
          try {
            const data = await load(controller.signal);
            if (!controller.signal.aborted) setResult({ data, loading: false, error: '' });
          } catch (error) {
            if (!controller.signal.aborted) setResult(previous => ({ ...previous, loading: false, error: error.message }));
          }
        } while (pending && !document.hidden && !controller.signal.aborted);
      } finally { running = false; }
    }
    const resume = () => { if (!document.hidden && pending && !running) void read(); };
    document.addEventListener('visibilitychange', resume);
    refresh.current = read;
    return () => { document.removeEventListener('visibilitychange', resume); controller.abort(); refresh.current = null; };
  }, [load]);
  useEffect(() => { void refresh.current?.(); }, [load, revision]);
  return { ...result, retry: () => refresh.current?.() };
}

export default function WorkforceTimeline({ userId, revision, onShowProducts }) {
  const { user } = useAuth();
  const { preferencesAllowed } = useConsent();
  const storageKey = `daja_workforce_layout:${user?.id || user?.email || 'staff'}`;
  const [layout, setLayout] = useState(defaults);
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(() => workDate(Date.now()));
  const [windowSize, setWindowSize] = useState(24);
  const [startHour, setStartHour] = useState(8);
  const [pause, setPause] = useState(30);
  const [selectedHour, setSelectedHour] = useState(null);
  const [tab, setTab] = useState('activity');
  const timelineCard = useRef(null);
  const [drill, setDrill] = useState(null);
  const [group, setGroup] = useState('brands');
  const firstHour = windowSize === 24 ? 0 : startHour;
  const readTimeline = useCallback(signal => workforceApi.timeline(userId, date, signal), [userId, date]);
  const readDashboard = useCallback(signal => workforceApi.dashboard(userId, {date, startHour:firstHour, hours:windowSize}, signal),
    [userId,date,firstHour,windowSize]);
  const timeline = useReportRead(readTimeline, revision);
  const dashboard = useReportRead(readDashboard, revision);
  const { data, loading: timelineLoading } = timeline;
  const { data: report, loading: reportLoading } = dashboard;
  const loading = timelineLoading || reportLoading;
  const errors = [timeline.error && `Aktivnosti: ${timeline.error}`, dashboard.error && `Statistika i merenja: ${dashboard.error}`].filter(Boolean);
  useEffect(() => {
    let value;
    try { value = JSON.parse(readStoredValue(storageKey, 'preferences') || 'null'); } catch { value = null; }
    setLayout(normalizeLayout(value));
  }, [storageKey, preferencesAllowed]);
  const saveLayout = (next) => { setLayout(next); writeStoredValue(storageKey, JSON.stringify(next), 'preferences'); };
  const updateCard = (id, changes) => saveLayout({ ...layout, [id]: { ...layout[id], ...changes } });
  useEffect(() => {
    setSelectedHour(null); setDrill(null);
  }, [userId,date,firstHour,windowSize]);
  const model = useMemo(() => workforceModel({ entries: data?.entries, report, date, firstHour, hours: windowSize, pause }), [data, report, date, firstHour, windowSize, pause]);
  const measuredMember = drill?.kind === 'measured' ? drill.member : null;
  const otherMemberId = measuredMember?.id !== userId ? measuredMember?.id : null;
  const [timingRetry, setTimingRetry] = useState(0);
  const timingRequest = otherMemberId && [otherMemberId,date,revision,timingRetry].join('/');
  const [teamTiming, setTeamTiming] = useState(null);
  useEffect(() => {
    if (!otherMemberId) return;
    const controller = new AbortController();
    const cancel = onceVisible(() => workforceApi.dashboard(otherMemberId, {date,section:'timings'}, controller.signal)
      .then(report => { if (!controller.signal.aborted) setTeamTiming({request:timingRequest,report}); })
      .catch(error => { if (!controller.signal.aborted) setTeamTiming({request:timingRequest,error:error.message || 'Merenja nisu učitana.'}); }));
    return () => { cancel(); controller.abort(); };
  }, [otherMemberId,date,timingRequest]);
  const teamResult = useMemo(() => {
    if (!timingRequest || teamTiming?.request !== timingRequest) return null;
    if (teamTiming.error) return teamTiming;
    return {items: workforceModel({report:teamTiming.report,date,firstHour,hours:windowSize,pause}).measured};
  }, [timingRequest,teamTiming,date,firstHour,windowSize,pause]);
  const visibleEvents = model.periodEntries.filter(entry =>
    (selectedHour == null || workHour(entry.occurredAt) === selectedHour) &&
    (drill?.kind !== 'type' || activityBucket(entry) === drill.index) &&
    (drill?.kind !== 'gap' || gapBucket(model.gaps.get(entry.id)) === drill.index) &&
    (drill?.kind !== 'continuous' || (model.gaps.get(entry.id) != null && model.gaps.get(entry.id) <= pause*60)) &&
    (drill?.kind !== 'other' || activityBucket(entry) !== 0) &&
    (drill?.kind !== 'event' || drill.id === entry.id) &&
    (drill?.kind !== 'product' || drill.id === entry.productId));
  const visibleTimings = (otherMemberId ? teamResult?.items || [] : drill?.kind === 'measured' ? model.measured : model.timings)
    .filter(item => selectedHour == null || workHour(item.finishedAt || item.startedAt) === selectedHour);
  const showTimeline = (nextTab, selection) => {
    setSelectedHour(selection?.hour ?? null); setTab(nextTab); setDrill(selection);
    setLayout(current => current.timeline.visible ? current : { ...current, timeline: {...current.timeline, visible:true} });
  };
  useEffect(() => {
    if (drill && timelineCard.current) {
      timelineCard.current.focus({preventScroll:true});
      timelineCard.current.scrollIntoView({block:'start'});
    }
  }, [drill]);
  const showPeriod = (extra = {}, member, count = null) => onShowProducts({from:date, to:date,
    ...(windowSize === 24 ? {} : {hourFrom:firstHour, hourTo:firstHour+windowSize-1}), ...extra}, member, count);
  const showHour = ({hour,count}) => {
    setSelectedHour(hour); setTab('activity'); setDrill(null);
    showPeriod({hourFrom:hour, hourTo:hour},undefined,count);
  };
  const showDay = day => onShowProducts({from:day,to:day},undefined,model.history.find(item => item.date === day)?.count);
  const showWaiting = (key,count) => onShowProducts({waiting:key,asOf:report?.productStats?.asOf},undefined,count);
  const showMeasured = member => showTimeline('items', {
    kind:'measured', member, label: [member?.name,'Potpuna merenja prvog unosa'].filter(Boolean).join(' · ')
  });
  const showEvent = entry => showTimeline('activity',{kind:'event', id:entry.id, label:entry.productName + ' · ' + workTime(entry.occurredAt)});
  const showGaps = hour => showTimeline('activity',{kind:'continuous',hour,label:`Razmaci do ${pause} min`});
  const productLink = (item, isCreation, member) => {
    if (!item.productId) return item.productName;
    const open = () => isCreation ? onShowProducts({productId:item.productId,productName:item.productName},member)
      : showTimeline('activity',{kind:'product',id:item.productId,label:item.productName});
    return <button type="button" className="wa-value-link" onClick={open}>{item.productName}</button>;
  };
  const period = `${date} · ${String(firstHour).padStart(2, '0')}:00–${String(firstHour + windowSize).padStart(2, '0')}:00`;
  const timingLabel = (item) => item.status === 'unmeasured' ? 'Bez zabeleženog merenja' : item.status === 'abandoned' ? 'Odbačen' : item.status === 'open' ? 'Nezavršen' : !item.complete ? 'Nepotpuno merenje' : 'Završen';
  const exportCsv = () => {
    const rows = tab === 'items' ? [['Artikal', 'Vrsta rada', 'Početak', 'Završetak', 'Ukupno sekundi', 'Aktivno sekundi', 'Status merenja', 'Sesije izmena'], ...visibleTimings.map((item) => [item.productName, item.kind, item.startedAt, item.finishedAt, item.elapsedSeconds, item.activeSeconds, timingLabel(item), item.editSessions])]
      : tab === 'hours' ? [['Sat', 'Artikli', 'Ostale akcije', 'Prosečan razmak sekundi'], ...model.hourly.filter((item) => selectedHour == null || item.hour === selectedHour).map((item) => [item.label, item.count, item.other, item.average])]
      : [['Datum', 'Vreme', 'Aktivnost', 'Artikal', 'Razmak od prethodnog unosa u sekundama'], ...visibleEvents.map((entry) => [date, workTime(entry.occurredAt), workOperation(entry), entry.productName, model.gaps.get(entry.id)])];
    downloadWorkforceCsv(rows, `ucinak-${otherMemberId || userId}-${date}-${tab}.csv`);
  };
  const notes = {
    hourly: period + ' · Izaberi sat za spisak artikala', peak: period + ' · Izaberi sat za spisak artikala',
    quality: 'Izaberi status za spisak artikala zaposlenog', missing: 'Izaberi nedostatak da vidiš kojim artiklima taj podatak nedostaje',
    waiting: 'Trenutno čekanje; dorada od poslednjeg vraćanja', calendar: 'Poslednjih 90 dana do izabranog datuma · celi dani',
    trend: 'Poslednjih 30 dana do izabranog datuma · celi dani'
  };
  const renderCard = (id) => {
    const reportCard = ['quality','missing','waiting','groups','comparison','calendar','trend','team','timing'].includes(id) || (id === 'timeline' && tab === 'items');
    const pending = id === 'metrics' || id === 'comparison' ? loading : reportCard ? reportLoading : timelineLoading;
    const hasData = id === 'metrics' || id === 'comparison' ? data && report : reportCard ? report : data;
    if (pending && !hasData) return <AdminSkeleton rows={2} />;
    if ((reportCard && !report) || (!reportCard && !data) || (id === 'comparison' && !data)) return <div className="wa-empty">Podaci nisu učitani. Pokušaj ponovo.</div>;
    switch (id) {
      case 'metrics': return <div className="wa-metrics">
        <Metric label="Dodati artikli" onClick={() => showPeriod({},undefined,model.periodCreations.length)} value={data ? model.periodCreations.length : '—'} note="Izabrani period" />
        <Metric label="Aktivno po artiklu" onClick={report ? () => showMeasured() : undefined} value={workMinutes(model.activeAverage)} note={`${model.measured.length} potpunih merenja`} />
        <Metric label="Ukupno po artiklu" onClick={report ? () => showMeasured() : undefined} value={workMinutes(model.elapsedAverage)} note="Uključuje neaktivnost" />
        <Metric label="Najbolji sat" onClick={model.peak?.count ? () => showHour(model.peak) : undefined} value={data && model.peak?.count ? `${model.peak.label} · ${model.peak.count}` : '—'} note="Broj dodatih artikala" />
      </div>;
      case 'hourly': return <ColumnChart values={model.hourly} selected={selectedHour} onSelect={showHour} />;
      case 'types': return <DonutChart values={model.types} onTotal={() => showTimeline('activity',{kind:'all',label:'Sve aktivnosti u periodu'})} onSelect={(item,index) => index === 0 ? showPeriod({},undefined,item.count) : showTimeline('activity',{kind:'type',index,label:item.label})} />;
      case 'growth': return <LineChart area onSelect={(_,index) => showPeriod({hourFrom:firstHour,hourTo:firstHour+index},undefined,model.growth[index].value)} series={[{ label: 'Ukupno dodatih artikala', values: model.growth }]} />;
      case 'timing': return <><LineChart onSelect={(_, index) => { const item = model.measured[index]; onShowProducts({productId:item.productId,productName:item.productName}); }} unit="min" emptyText="Još nema potpunih merenja vremena za ovaj period." series={[
        { label: 'Ukupno vreme', color: '#64748b', values: model.measured.map((item) => ({ label: item.productName, value: Number(item.elapsedSeconds) / 60 })) },
        { label: 'Aktivno vreme', values: model.measured.map((item) => ({ label: item.productName, value: Number(item.activeSeconds) / 60 })) }
      ]} /><details className="wa-info"><summary>Kako se meri vreme?</summary><p>Ukupno vreme ide od otvaranja unosa do završetka čuvanja. Aktivno vreme pauzira kada prozor nije fokusiran ili posle 5 minuta bez interakcije. Stariji artikli nemaju ovo merenje. Nepotpune i nezavršene sesije nisu u proseku.</p></details></>;
      case 'rhythm': return <><ColumnChart values={model.histogram} onSelect={(item,index) => showTimeline('activity',{kind:'gap',index,label:'Razmak · ' + item.label})} /><div className="wa-inline-stats"><button type="button" className="wa-value-link" onClick={() => showGaps()}>Prosek <b>{workMinutes(model.gapAverage)}</b></button><button type="button" className="wa-value-link" onClick={() => showGaps()}>Medijana <b>{workMinutes(model.gapMedian)}</b></button></div><small className="wa-footnote">Razmaci između čuvanja, ne trajanje izrade. Prosek i medijana bez razmaka preko {pause} min.</small></>;
      case 'peak': return <HorizontalChart values={[...model.hourly].filter((item) => item.count).sort((a, b) => b.count - a.count).slice(0, 5)} onSelect={showHour} />;
      case 'quality': return <DonutChart values={model.quality} onTotal={() => onShowProducts({},undefined,model.quality.reduce((sum,row) => sum + Number(row.count),0))} onSelect={(item,index) => onShowProducts({status:item.key || ['approved','pending','changes_requested','deleted'][index]},undefined,item.count)} />;
      case 'comparison': return report ? <><ColumnChart onSelect={(_,index) => index === 0 ? showPeriod({},undefined,model.periodCreations.length) : showPeriod({from:shiftWorkDate(date,index === 1 ? -1 : -7),to:shiftWorkDate(date,-1)},undefined,index === 1 ? model.previous : Math.round(model.weekAverage*7))} values={[{ label: 'Izabrani dan', count: model.periodCreations.length }, { label: 'Prethodni dan', count: model.previous, color: '#64748b' }, { label: 'Prosek 7 dana', hint:'Prikaži sve unose iz sedam dana koji čine prosek', count: model.weekAverage, color: '#8b7fb8' }]} /><small className="wa-footnote">Isti sati svakog dana; prosek uključuje i dane bez unosa. Razlika prema juče: {workNumber(model.periodCreations.length - model.previous)} artikala.</small></> : <div className="wa-empty">Poređenje nije učitano.</div>;
      case 'calendar': return <Heatmap values={model.history} onSelect={showDay} />;
      case 'missing': return <HorizontalChart values={model.missing} onSelect={item => {
        const key = qualityKey(item);
        if (key) onShowProducts({missing:[key]},undefined,item.count);
      }} />;
      case 'waiting': return <><HorizontalChart values={model.waiting} onSelect={(item,index) => showWaiting(item.key || waitingRanges[index][0],item.count)} />{model.unknownWaiting > 0 && <button className="wa-footnote" onClick={() => showWaiting('unknown',model.unknownWaiting)}>Bez datuma vraćanja · {model.unknownWaiting} artikala</button>}</>;
      case 'groups': return <><div className="wa-tabs"><button aria-pressed={group === 'brands'} onClick={() => setGroup('brands')}>Brendovi</button><button aria-pressed={group === 'departments'} onClick={() => setGroup('departments')}>Odeljenja</button></div><HorizontalChart values={model[group]} onSelect={item => showPeriod({[group === 'brands' ? 'brand' : 'department']:item.label},undefined,item.count)} /></>;
      case 'trend': return <LineChart onSelect={point => showDay(point.date)} series={[{ label: 'Artikli po danu', values: model.history.slice(-30).map((item) => ({ label: item.date.slice(5), date:item.date, value: item.count })) }]} />;
      case 'strip': return <ActivityStrip entries={model.periodEntries} gaps={model.gaps} firstHour={firstHour} hours={windowSize} pause={pause} onSelect={showEvent} />;
      case 'team': return <><Table headings={['Zaposleni', 'Dodato', 'Odobreno sada', 'Na doradi sada', 'Aktivno / artikal', 'Ukupno / artikal', 'Izmereni unosi']}>
        {(report?.team || []).map(member => {
          const value = (content,open) => <button type="button" className="wa-value-link" onClick={open}>{content}</button>;
          const products = () => showPeriod({},member,member.count);
          const timings = () => showMeasured(member);
          return <tr key={member.id} className={member.id === userId ? 'wa-highlight' : ''}>
            <td>{value(member.name,products)}</td><td>{value(member.count,products)}</td>
            <td>{value(<>{member.approved} <small>{member.count ? `${workNumber(member.approved / member.count * 100)}% unosa` : '—'}</small></>,() => showPeriod({status:'approved'},member,member.approved))}</td>
            <td>{value(member.returned,() => showPeriod({status:'changes_requested'},member,member.returned))}</td>
            <td>{value(workMinutes(member.activeSeconds),timings)}</td><td>{value(workMinutes(member.elapsedSeconds),timings)}</td><td>{value(member.measured,timings)}</td>
          </tr>;
        })}
      </Table><small className="wa-footnote">Kvalitet je trenutno stanje artikala dodatih u izabranom periodu. Vreme se računa za potpuna merenja završena u tom periodu. Različiti poslovi i broj merenja utiču na poređenje.</small></>;
      case 'timeline': return <>
        <div className="wa-timeline-tools"><div className="wa-tabs">{[['activity', 'Aktivnosti'], ['hours', 'Po satima'], ['items', 'Po artiklu']].map(([value, label]) => <button key={value} aria-pressed={tab === value} onClick={() => { setTab(value); setDrill(null); }}>{label}</button>)}</div>{drill && <button onClick={() => setDrill(null)}>{drill.label} ×</button>}{selectedHour != null && <button onClick={() => setSelectedHour(null)}>Svi sati · ukloni {String(selectedHour).padStart(2, '0')}:00</button>}</div>
        {tab === 'activity' && <Table headings={['Vreme', 'Aktivnost', 'Artikal', 'Razmak između unosa', 'Od prethodne akcije']}>{visibleEvents.map((entry) => {
          const gap = model.gaps.get(entry.id); const index = model.positions.get(entry.id); const previous = index ? model.all[index - 1] : null;
          return <tr key={entry.id} className={gap > pause * 60 ? 'wa-long-gap' : ''}><td>{workTime(entry.occurredAt)}</td><td>{workOperation(entry)}</td><td>{productLink(entry,activityBucket(entry) === 0)}{entry.deletedAt && <small>Obrisan artikal</small>}</td><td>{gap == null ? '—' : workMinutes(gap)}{gap > pause * 60 && <small>Duži razmak</small>}</td><td>{previous ? workMinutes((new Date(entry.occurredAt) - new Date(previous.occurredAt)) / 1000) : 'Prva aktivnost'}</td></tr>;
        })}</Table>}
        {tab === 'hours' && <Table headings={['Sat', 'Artikli', 'Ostale akcije', 'Prosečan razmak unosa', 'Prva / poslednja akcija']}>{model.hourly.filter((item) => selectedHour == null || item.hour === selectedHour).map((item) => <tr key={item.hour}><td><button className="wa-value-link" onClick={() => showHour(item)}>{item.label}</button></td><td><button onClick={() => showHour(item)}>{item.count}</button></td><td><button className="wa-value-link" onClick={() => showTimeline('activity',{kind:'other',hour:item.hour,label:'Ostale akcije · ' + item.label})}>{item.other}</button></td><td>{item.average == null ? '—' : <button className="wa-value-link" onClick={() => showGaps(item.hour)}>{workMinutes(item.average)}</button>}</td><td>{item.events.length ? `${workTime(item.events[0].occurredAt)} / ${workTime(item.events.at(-1).occurredAt)}` : '—'}</td></tr>)}</Table>}
        {tab === 'items' && otherMemberId && !teamResult && <AdminSkeleton rows={2} label="Učitavanje merenja zaposlenog" />}
        {tab === 'items' && teamResult?.error && <div role="alert" className="wa-error">{teamResult.error} <button onClick={() => setTimingRetry(n => n+1)}>Pokušaj ponovo</button></div>}
        {tab === 'items' && (!otherMemberId || teamResult?.items) && <Table headings={['Artikal', 'Vrsta', 'Početak', 'Završetak', 'Ukupno', 'Aktivno', 'Sesije izmena', 'Merenje']}>{visibleTimings.map((item) => <tr key={item.id}><td>{productLink(item,item.kind === 'create',measuredMember || undefined)}</td><td>{{ create: 'Prvi unos', edit: 'Izmena', review: 'Kontrola' }[item.kind]}</td><td>{item.startedAt ? new Date(item.startedAt).toLocaleDateString('sr-RS', { timeZone: 'Europe/Belgrade' }) : '—'}<small>{workTime(item.startedAt)}</small></td><td>{workTime(item.finishedAt)}</td><td>{workMinutes(item.elapsedSeconds)}<small>{workDuration(item.elapsedSeconds)}</small></td><td>{workMinutes(item.activeSeconds)}<small>{workDuration(item.activeSeconds)}</small></td><td>{item.editSessions}</td><td>{timingLabel(item)}</td></tr>)}</Table>}
        {((tab === 'activity' && !visibleEvents.length) || (tab === 'items' && (!otherMemberId || teamResult?.items) && !visibleTimings.length)) && <div className="wa-empty">{tab === 'items' ? 'Nema artikala ni zabeleženih sesija rada za izabrani period.' : 'Nema aktivnosti za izabrani period.'}</div>}
      </>;
      default: return null;
    }
  };
  return <section className="wa-dashboard">
    <header className="wa-toolbar"><div><h3>Učinak i statistika</h3><p>Europe/Belgrade · {period}</p></div><div className="wa-toolbar-actions"><button aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? 'Završi uređivanje' : 'Uredi raspored'}</button><button disabled={loading || (!data && !report) || (otherMemberId && (!teamResult || teamResult.error))} onClick={exportCsv}>Preuzmi CSV</button></div></header>
    <div className="wa-controls"><button aria-label="Prethodni dan" onClick={() => setDate(shiftWorkDate(date, -1))}>←</button><label>Dan<input type="date" value={date} onChange={(event) => { if (event.target.value) setDate(event.target.value); }} /></label><button aria-label="Sledeći dan" onClick={() => setDate(shiftWorkDate(date, 1))}>→</button><button onClick={() => setDate(workDate(Date.now()))}>Danas</button>
      <label>Prikaz<select value={windowSize} onChange={(event) => setWindowSize(Number(event.target.value))}><option value={24}>Ceo dan · 24 sata</option><option value={12}>12 sati</option></select></label>
      {windowSize === 12 && <label>Početak<select value={startHour} onChange={(event) => setStartHour(Number(event.target.value))}>{Array.from({ length: 13 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>}
      <label>Duži razmak<select value={pause} onChange={(event) => setPause(Number(event.target.value))}>{[15, 30, 45, 60].map((value) => <option key={value} value={value}>Preko {value} min</option>)}</select></label>
    </div>
    {editing && <div className="wa-layout-editor"><div className="wa-heading"><h4>Vidljive kartice</h4><button onClick={() => saveLayout(defaults())}>Vrati podrazumevano</button></div><p>Širinu menjaš u zaglavlju kartice. Na telefonu se kartice automatski slažu jedna ispod druge.</p><div>{cards.map(([id, title]) => <label key={id}><input type="checkbox" checked={layout[id].visible} onChange={(event) => updateCard(id, { visible: event.target.checked })} />{title}</label>)}</div>{!preferencesAllowed && <small>Raspored ostaje za ovu posetu. Za pamćenje u pregledaču uključi čuvanje preferencija.</small>}</div>}
    {errors.length > 0 && <div className="wa-error" role="alert">{errors.map((error) => <p key={error}>{error}</p>)}<button onClick={() => { if (timeline.error) void timeline.retry(); if (dashboard.error) void dashboard.retry(); }}>Pokušaj ponovo</button></div>}
    {loading && !data && !report && <p className="wa-loading" role="status">Učitavanje grafikona i merenja…</p>}
    <div className="wa-grid">{cards.filter(([id]) => layout[id].visible).map(([id, title]) => <article key={id} ref={id === 'timeline' ? timelineCard : undefined} tabIndex={id === 'timeline' ? -1 : undefined} style={id === 'timeline' ? {scrollMarginTop:'10rem'} : undefined} className={`wa-card wa-span-${layout[id].span}`}><header className="wa-card-header"><div><h4>{title}</h4><small>{notes[id] || period}</small></div>{editing && <div className="wa-card-actions"><select aria-label={`Širina kartice ${title}`} value={layout[id].span} onChange={(event) => updateCard(id, { span: Number(event.target.value) })}><option value={12}>Cela · 1/1</option><option value={6}>Polovina · 1/2</option><option value={4}>Trećina · 1/3</option><option value={8}>Dve trećine · 2/3</option></select><button aria-label={`Sakrij ${title}`} onClick={() => updateCard(id, { visible: false })}>×</button></div>}</header><div className="wa-card-content">{renderCard(id)}</div></article>)}</div>
    {!cards.some(([id]) => layout[id].visible) && <div className="wa-empty">Sve kartice su skrivene. Uključi ih kroz „Uredi raspored“.</div>}
  </section>;
}
