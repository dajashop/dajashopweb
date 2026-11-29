import { useEffect, useRef } from 'react';
import { apiRequest } from '../services/apiClient.js';
import { analyticsPageAllowed } from '../services/cloudflareWebAnalytics.js';
import { isAnalyticsAllowed } from '../services/consentStorage.js';

const suggestionSelector = '.search-query-list__row a, .live-search__suggestion, .live-search__completion, .live-search__correction';
const productSelector = '.live-search__product';

// A tab batches numeric samples in memory. Revoking analytics discards pending samples.
export default function useSearchDisplayTiming({ panel, query, open, data, loading, previewPhrases, staff }) {
  const hasPreview = previewPhrases.length > 0;
  const input = useRef(null);
  const batch = useRef([]);
  const timer = useRef(null);
  const pending = useRef(null);

  useEffect(() => {
    function discard() {
      input.current = null;
      batch.current = [];
      window.clearTimeout(timer.current);
      timer.current = null;
      pending.current?.abort();
    }
    const consentChanged = () => { if (!isAnalyticsAllowed()) discard(); };
    const visibilityChanged = () => { if (document.hidden) input.current = null; };
    window.addEventListener('daja:consent-state', consentChanged);
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => {
      window.removeEventListener('daja:consent-state', consentChanged);
      document.removeEventListener('visibilitychange', visibilityChanged);
      discard();
    };
  }, []);

  useEffect(() => {
    if (!open || staff) { input.current = null; return; }
    const sample = input.current;
    if (!sample || !panel.current || sample.query !== query.trim() ||
        (loading ? !hasPreview : data?.query?.toLowerCase() !== sample.query.toLowerCase()) ||
        typeof IntersectionObserver !== 'function') return;
    const observer = new IntersectionObserver(entries => {
      if (sample !== input.current || document.hidden || !analyticsPageAllowed() || !isAnalyticsAllowed()) return;
      for (const entry of entries) {
        if (!entry.isIntersecting || !entry.intersectionRect.width || !entry.intersectionRect.height) continue;
        const metric = entry.target.matches(productSelector) ? 'firstProduct' : 'firstSuggestion';
        const ms = Math.round(entry.time - sample.started);
        if (sample.seen.has(metric) || ms < 0 || ms > 120_000) continue;
        sample.seen.add(metric);
        if (batch.current.length < 24) batch.current.push({ metric, ms });
      }
      if (sample.seen.size === 2) observer.disconnect();
      if (batch.current.length && timer.current === null) {
        timer.current = window.setTimeout(() => {
          timer.current = null;
          const samples = batch.current.splice(0);
          if (!samples.length || !isAnalyticsAllowed() || !analyticsPageAllowed() || pending.current) return;
          const controller = new AbortController();
          pending.current = controller;
          void apiRequest('/public/catalog/search-timings', {
            method: 'POST', auth: false, body: { samples }, signal: controller.signal, referrerPolicy: 'no-referrer'
          }).catch(() => {}).finally(() => { pending.current = null; });
        }, 3000);
      }
    });
    for (const row of panel.current.querySelectorAll(loading ? '.search-query-list__row a' : suggestionSelector + ', ' + productSelector)) {
      if (row.getAttribute('aria-disabled') !== 'true') observer.observe(row);
    }
    return () => observer.disconnect();
  }, [open, staff, panel, query, data, loading, hasPreview]);

  return value => {
    const started = performance.now();
    const q = value.trim();
    input.current = q.length >= 2 && !staff && !document.hidden && isAnalyticsAllowed() && analyticsPageAllowed()
      ? { query: q, started, seen: new Set() } : null;
  };
}
