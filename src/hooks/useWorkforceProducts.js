import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { visibleAdminRefresh } from '../services/visibleAdminRefresh';
import { subscribeStaffCatalogRealtime, workforceApi } from '../services/dajaPlatform';

const PAGE = 30;
const WINDOW = 500;
const empty = { items: [], total: 0, nextOffset: null, ready: false, loading: false, error: '' };

export default function useWorkforceProducts(userId, filters, onChange) {
  const [state, setState] = useState(empty);
  const active = useRef(null);
  const query = useMemo(() => {
    const { productName: _label, ...params } = filters;
    return { ...params, status: params.status || 'active' };
  }, [filters]);

  useLayoutEffect(() => {
    if (!userId) {
      active.current = null;
      setState(empty);
      return;
    }
    let disposed = false;
    let running = false;
    let controller;
    let loaded = false;
    let rows = [];
    let total = 0;
    let capacity = PAGE;
    let nextOffset = null;
    let pending = false;
    let refreshDue = false;
    let failed;
    const changed = new Set();
    const publish = (patch) => {
      if (!disposed) setState((previous) => ({ ...previous, ...patch, userId }));
    };
    setState((previous) => ({
      ...(previous.userId === userId ? previous : empty),
      userId,
      loading: true,
      error: '',
      transition: true,
    }));

    const batch = visibleAdminRefresh(() => run(loaded ? 'sync' : 'first'));
    async function run(kind) {
      if (disposed || document.hidden) return;
      if (running) {
        pending = true;
        if (kind !== 'more') refreshDue = true;
        return;
      }
      refreshDue = false;
      controller = new AbortController();
      const {signal} = controller;
      running = true;
      failed = null;
      const hadPending = pending;
      const dirty = new Set(changed);
      changed.clear();
      pending = false;
      if (kind === 'sync') publish({ error: '' });
      else publish({ loading: true, error: '' });
      try {
        let items, count;
        if (kind === 'sync') {
          // Verify the ordering and membership in the database. Only unknown or
          // dirty IDs receive a fresh projection with photos, checks and fees.
          const previous = new Map(rows.map((row) => [row.id, row]));
          const next = [];
          for (let offset = 0; offset < capacity; offset += WINDOW) {
            const limit = Math.min(WINDOW, capacity - offset);
            const known = rows
              .slice(offset, offset + limit)
              .filter((row) => row.rowVersion && !dirty.has(row.id))
              .map((row) => ({ id: row.id, version: row.rowVersion }));
            const page = await workforceApi.syncProducts(userId, query, { offset, limit, known }, signal);
            if (disposed || signal.aborted) return;
            if (page.total != null) count = page.total;
            for (const row of page.items) previous.set(row.id, row);
            for (const id of page.order) next.push(previous.get(id));
            if (page.order.length < limit || next.length >= count) break;
          }
          items = [...new Map(next.map((row) => [row.id, row])).values()];
        } else {
          const offset = kind === 'more' ? nextOffset : 0;
          const page = await workforceApi.products(userId, { ...query, limit: PAGE, offset }, signal);
          if (disposed || signal.aborted) return;
          items =
            kind === 'more'
              ? [...new Map([...rows, ...page.items].map((row) => [row.id, row])).values()]
              : page.items;
          count = page.total;
          if (kind === 'more') capacity += PAGE;
          // The page request may overlap a save. Recheck those IDs in order.
          for (const id of dirty) changed.add(id);
          if (
            dirty.size ||
            (hadPending && kind === 'more') ||
            (kind === 'more' && page.items.length && items.length !== rows.length + page.items.length) ||
            (kind === 'more' && count < rows.length)
          )
            pending = true;
        }
        const relevant =
          kind === 'sync' &&
          (total !== count || items.length !== rows.length || items.some((row, i) => row !== rows[i]));
        rows = items;
        total = count;
        loaded = true;
        nextOffset = rows.length < total ? rows.length : null;
        publish({
          items: rows,
          total,
          nextOffset,
          ready: true,
          loading: false,
          transition: false,
          error: '',
        });
        if (relevant) onChange();
      } catch (error) {
        if (disposed) return;
        for (const id of dirty) changed.add(id);
        if (signal.aborted) { pending = true; return; }
        failed = kind;
        publish({ loading: false, error: error.message || 'Artikli nisu učitani.' });
      } finally {
        if (signal.aborted) for (const id of dirty) changed.add(id);
        running = false;
        if (pending && !failed && !disposed && !document.hidden) batch.schedule(refreshDue ? 0 : undefined);
      }
    }
    const invalidate = (id, slug, delay = 15_000) => {
      if (!id && slug) id = rows.find((row) => row.slug === slug)?.id;
      if (id) changed.add(id);
      pending = true;
      batch.schedule(delay);
    };
    active.current = {
      invalidate,
      visibility: () => {
        if (document.hidden) controller?.abort();
      },
      retry: () => run(failed || (loaded ? 'sync' : 'first')),
      more: () => {
        if (loaded && nextOffset !== null && !failed) run('more');
      },
      refresh: (refreshRates) => {
        if (refreshRates) for (const row of rows) changed.add(row.id);
        invalidate(undefined, undefined, 0);
      },
    };
    batch.schedule(query.search ? 250 : 0);
    return () => {
      disposed = true;
      controller?.abort();
      batch.stop();
      active.current = null;
    };
  }, [userId, query, onChange]);

  useEffect(() => {
    if (!userId) return;
    const localChange = ({ detail }) => {
      const id = detail?.product?.id || detail?.id;
      if (id || detail?.slug) active.current?.invalidate(id, detail?.slug);
    };
    const wake = () => active.current?.visibility();
    const stop = subscribeStaffCatalogRealtime(
      (event) => {
        if (event?.event === 'product.updated')
          active.current?.invalidate(event.data?.productId, event.data?.slug);
        else if (event?.event === 'admin.catalog.updated' || event?.event === 'supplier.state.updated')
          active.current?.invalidate();
      },
      undefined,
      reason => active.current?.invalidate(undefined, undefined, reason === 'connect' ? 0 : 15_000),
    );
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('daja:products-changed', localChange);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('daja:products-changed', localChange);
    };
  }, [userId]);
  const changedProduct = useCallback((id) => active.current?.invalidate(id, undefined, 0), []);
  const loadMore = useCallback(() => active.current?.more(), []);
  const retry = useCallback(() => active.current?.retry(), []);
  const refresh = useCallback((refreshRates) => active.current?.refresh(refreshRates), []);
  return { ...(state.userId === userId ? state : empty), changedProduct, loadMore, retry, refresh };
}
