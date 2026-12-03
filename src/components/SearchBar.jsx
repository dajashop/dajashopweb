import { useStorefront } from '../localization/StorefrontContext.jsx';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Search, ArrowRight, ArrowLeft, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import useSearchDisplayTiming from '../hooks/useSearchDisplayTiming.js';
import { preferredSearchDepartment, searchResultsHref } from '../utils/searchContext.js';
import useCatalogSearch from '../hooks/useCatalogSearch.js';
import { forgetSearch, rememberSearch, useRecentSearches } from '../services/recentSearches.js';
import { useConsent } from '../context/ConsentContext.jsx';
import { useStaffCatalogScope } from '../hooks/useAuth.js';
import SearchSuggestions from './search/SearchSuggestions.jsx';
import './SearchBar.css';
import './search/LiveSearch.css';

export default function SearchBar() {
  const { t: translateText } = useStorefront();

  const [q, setQ] = useState('');
  const [pasted, setPasted] = useState(false);
  const [literal, setLiteral] = useState(false);
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [position, setPosition] = useState({});
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null); const mobileTrigger = useRef(null); const mobileInput = useRef(null); const anchor = useRef(null); const panel = useRef(null);
  const navigate = useNavigate(); const location = useLocation();
  const id = `search-${useId().replace(/:/g, '')}`;
  const preferDepartment = preferredSearchDepartment(location);
  const { data, loading, error, retry, previewPhrases } = useCatalogSearch({ q, preferDepartment, enabled: open, literal, immediate: pasted });
  const staffScope = useStaffCatalogScope();
  const { preferencesAllowed, openSettings } = useConsent();
  const startDisplayTiming = useSearchDisplayTiming({ panel, query: q, open, data, loading, previewPhrases, staff: staffScope });
  const hasValue = q.trim().length > 0;
  const recent = useRecentSearches(open, staffScope);
  const close = useCallback(() => { setOpen(false); setActive(-1); }, []);

  function show() {
    if (open) return;
    // Mount the fullscreen field before focusing it, in the same user gesture.
    // The mobile header is a trigger, so no first input opens the keyboard.
    const isMobile = window.matchMedia('(max-width: 768px)').matches;
    flushSync(() => { setMobile(isMobile); setActive(-1); setOpen(true); });
    if (isMobile) mobileInput.current?.focus({ preventScroll: true });
  }
  function dismiss() {
    close();
    if (mobile) { mobileInput.current?.blur(); requestAnimationFrame(() => mobileTrigger.current?.focus({ preventScroll: true })); }
    else inputRef.current?.blur();
  }
  function go(href) { close(); inputRef.current?.blur(); mobileInput.current?.blur(); navigate(href); }
  function runSearch(value, exact = false) {
    const query = value.trim();
    if (query.length < 2) return;
    const href = searchResultsHref(query, exact, preferDepartment);
    rememberSearch(query, staffScope, href);
    go(href);
  }
  function submit() { runSearch(q, literal); }
  function typeQuery(event) {
    startDisplayTiming(event.target.value);
    setPasted(event.nativeEvent.inputType === 'insertFromPaste' || event.nativeEvent.inputType === 'insertFromDrop');
    setLiteral(false);
    setQ(event.target.value);
  }
  function clear() { setLiteral(false); setQ(''); setActive(-1); (mobile && open ? mobileInput : inputRef).current?.focus({ preventScroll: true }); }
  function correct(value, exact = false) {
    rememberSearch(value, staffScope, searchResultsHref(value, exact, preferDepartment));
    setLiteral(exact); setQ(value); setActive(-1);
    (mobile && open ? mobileInput : inputRef).current?.focus({ preventScroll: true });
  }
  function onKeyDown(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') { event.preventDefault(); dismiss(); return; }
    if (event.key === 'Tab' && mobile && open) {
      const controls = [...panel.current.querySelectorAll('input, button:not([disabled]), a[href]')].filter((control) => control.tabIndex >= 0);
      const first = controls[0]; const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      return;
    }
    if (event.target.tagName !== 'INPUT') return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); if (!open) show();
      const options = [...(panel.current?.querySelectorAll('[data-search-index]:not([aria-disabled="true"])') || [])].sort((a, b) => Number(a.dataset.searchIndex) - Number(b.dataset.searchIndex));
      if (!options.length) return;
      const current = options.findIndex(item => Number(item.dataset.searchIndex) === active);
      const next = event.key === 'ArrowDown' ? (current + 1) % options.length : (current <= 0 ? options.length : current) - 1;
      setActive(Number(options[next].dataset.searchIndex)); options[next].scrollIntoView({ block: 'nearest' });
    }
    if (event.key === 'Enter') {
      event.preventDefault(); const selected = active >= 0 ? panel.current?.querySelector(`[data-search-index="${active}"]:not([aria-disabled="true"])`) : null;
      if (selected) selected.click(); else submit();
    }
  }
  useEffect(() => { setActive(-1); }, [q, data, loading, recent]);
  useEffect(() => {
    close();
    if (location.pathname === '/search') { setQ(new URLSearchParams(location.search).get('q') || ''); setLiteral(new URLSearchParams(location.search).get('literal') === 'yes'); }
  }, [location.pathname, location.search, close]);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 768px)');
    const update = () => { setMobile(media.matches); close(); };
    setMobile(media.matches);
    if (media.addEventListener) media.addEventListener('change', update);
    else media.addListener(update);
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', update);
      else media.removeListener(update);
    };
  }, [close]);
  useEffect(() => {
    function shortcut(event) {
      const target = document.activeElement;
      if (event.key !== '/' || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || target?.isContentEditable) return;
      const isMobile = window.matchMedia('(max-width: 768px)').matches;
      const control = isMobile ? mobileTrigger.current : inputRef.current;
      if (!control?.getClientRects().length) return;
      event.preventDefault();
      if (isMobile) control.click();
      else control.focus();
    }
    window.addEventListener('keydown', shortcut); return () => window.removeEventListener('keydown', shortcut);
  }, []);
  useLayoutEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    function update() {
      if (mobile) {
        // Only the inner content follows the keyboard. The opaque outer layer
        // always covers the layout viewport, including Safari's glass UI.
        setPosition({
          '--search-viewport-top': (viewport?.offsetTop || 0) + 'px',
          '--search-viewport-left': (viewport?.offsetLeft || 0) + 'px',
          '--search-viewport-width': (viewport?.width || window.innerWidth) + 'px',
          '--search-viewport-height': (viewport?.height || window.innerHeight) + 'px'
        });
        return;
      }
      const bounds = anchor.current.getBoundingClientRect(); const width = Math.min(1080, window.innerWidth - 24);
      const maxHeight = Math.max(120, window.innerHeight - bounds.bottom - 24);
      setPosition({ top: bounds.bottom + 10, left: Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12)), width, maxHeight, '--search-panel-height': maxHeight + 'px' });
    }
    update();
    const observer = !mobile && typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
    observer?.observe(anchor.current);
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    viewport?.addEventListener('resize', update); viewport?.addEventListener('scroll', update);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); viewport?.removeEventListener('resize', update); viewport?.removeEventListener('scroll', update); };
  }, [open, mobile]);
  useLayoutEffect(() => {
    if (!open || !mobile) return;
    const body = document.body; const y = window.scrollY;
    const html = document.documentElement;
    const root = document.getElementById('root');
    const wasInert = root?.inert;
    const hadSearchClass = html.classList.contains('mobile-search-open');
    html.classList.add('mobile-search-open');
    if (root) root.inert = true;
    const previous = { position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right, overflow: body.style.overflow };
    const lenis = window.lenis;
    const wasStopped = lenis?.isStopped;
    lenis?.stop(); Object.assign(body.style, { position: 'fixed', top: `-${y}px`, left: '0', right: '0', overflow: 'hidden' });
    return () => {
      Object.assign(body.style, previous);
      window.scrollTo({ top: y, behavior: 'instant' });
      if (root) root.inert = wasInert;
      if (!hadSearchClass) html.classList.remove('mobile-search-open');
      if (!wasStopped) lenis?.start();
    };
  }, [open, mobile]);
  useEffect(() => {
    if (!open) return;
    const outside = (event) => { if (!anchor.current?.contains(event.target) && !panel.current?.contains(event.target)) close(); };
    const focus = (event) => { if (!mobile) outside(event); };
    document.addEventListener('pointerdown', outside); document.addEventListener('focusin', focus);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', focus); };
  }, [open, mobile, close]);

  const accessibility = { role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': open, 'aria-controls': open ? `${id}-list` : undefined,
    'aria-activedescendant': active >= 0 ? `${id}-option-${active}` : undefined, 'aria-label': translateText('Pretraži modele, brendove i kolekcije') };
  const content = <SearchSuggestions preferDepartment={preferDepartment} previewPhrases={previewPhrases} data={data} loading={loading} error={error} retry={retry} query={q}
    recommendations={data?.recommendations||[]}
    recent={recent} preferencesAllowed={preferencesAllowed} onForget={value => forgetSearch(value, staffScope)}
    onRemember={(label, href) => rememberSearch(label, staffScope, href)}
    onPrivacySettings={() => { close(); openSettings(); }}
    onSearch={runSearch} onNavigate={go} onCorrect={correct} onLiteral={() => correct(q, true)} literal={literal} active={active} onActive={setActive} idPrefix={id} />;
  return <>
    <div ref={anchor} className={`searchNeo ${open ? 'is-focused' : ''} ${hasValue ? 'has-value' : ''}`} tabIndex={-1}>
      <Search className="s2__leading" size={18} aria-hidden="true" />
      <input id={id + '-desktop'} name="q" ref={inputRef} className="s2__input" value={q} maxLength={120} onChange={typeQuery} onKeyDown={onKeyDown} onFocus={show}
        placeholder={translateText("Pretraži modele, brendove…")} inputMode="search" autoComplete="off" {...accessibility} aria-hidden={mobile ? 'true' : undefined} tabIndex={mobile ? -1 : 0} />
      <button type="button" className="s2__clear" onClick={clear} aria-label={translateText("Obriši pretragu")} tabIndex={hasValue ? 0 : -1}><X size={14} /></button>
      <button type="button" className="s2__submit" onClick={submit} disabled={q.trim().length < 2} aria-label={translateText("Prikaži sve rezultate")} tabIndex={hasValue ? 0 : -1}><ArrowRight size={18} /></button>
    </div>
    <button ref={mobileTrigger} type="button" className="s2__mobile-trigger" hidden={open}
      onClick={show} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id + '-panel' : undefined}
      aria-label={translateText('Pretraži modele, brendove i kolekcije')} />
    <span className="s2__mobile-art" aria-hidden="true">
      <span className="s2__mobile-content">
        <span className="s2__mobile-surface" />
        <Search className="s2__mobile-icon" size={22} />
        <span className={`s2__mobile-label${hasValue ? '' : ' s2__mobile-placeholder'}`}>
          <span>{q || translateText('Pretraži modele, brendove…')}</span>
        </span>
        <span className="s2__mobile-compact-label s2__mobile-placeholder">{translateText('Pretraži')}</span>
      </span>
    </span>
    {(open || (hasValue && (data || loading || error))) && createPortal(<div ref={panel} hidden={!open} id={`${id}-panel`} style={position} className={`live-search ${mobile ? 'live-search--mobile' : 'live-search--desktop'}`} data-lenis-prevent
      role={mobile ? 'dialog' : undefined} aria-modal={mobile ? 'true' : undefined} aria-label={translateText("Pretraga kataloga")} onKeyDown={mobile ? onKeyDown : undefined}>
      <div className="live-search__viewport">
      {mobile && <div className="live-search__mobile-header">
        <button type="button" onClick={dismiss} aria-label={translateText("Zatvori pretragu")}><ArrowLeft size={22} /></button>
        <div className="live-search__mobile-field"><Search size={19} aria-hidden="true" /><input id={id + '-mobile'} name="q" ref={mobileInput} value={q} maxLength={120} onChange={typeQuery} placeholder={translateText("Model, brend, kolekcija…")} inputMode="search" enterKeyHint="search" autoComplete="off" {...accessibility} />
          {hasValue && <button type="button" onClick={clear} aria-label={translateText("Obriši pretragu")}><X size={18} /></button>}</div>
      </div>}
      <div className="live-search__scroll" data-lenis-prevent id={`${id}-list`} role="listbox" aria-label={translateText("Predlozi pretrage")} aria-busy={loading}>{translateText(content)}</div>
      </div>
    </div>, document.body)}
  </>;
}
