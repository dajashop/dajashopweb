import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
    let timer;
    let loaded = false;
    let rows = [];
    let total = 0;
    let capacity = PAGE;
    let nextOffset = null;
    let pending = false;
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

    const schedule = () => {
      if (disposed || running || !loaded || timer != null) return;
      timer = setTimeout(() => run('sync'), 100);
    };
    async function run(kind) {
      if (disposed || running) return;
      clearTimeout(timer);
      timer = null;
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
            const page = await workforceApi.syncProducts(userId, query, { offset, limit, known });
            if (disposed) return;
            if (page.total != null) count = page.total;
            for (const row of page.items) previous.set(row.id, row);
            for (const id of page.order) next.push(previous.get(id));
            if (page.order.length < limit || next.length >= count) break;
          }
          items = [...new Map(next.map((row) => [row.id, row])).values()];
        } else {
          const offset = kind === 'more' ? nextOffset : 0;
          const page = await workforceApi.products(userId, { ...query, limit: PAGE, offset });
          if (disposed) return;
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
        failed = kind;
        publish({ loading: false, error: error.message || 'Artikli nisu učitani.' });
      } finally {
        running = false;
        if (pending && !failed) schedule();
      }
    }
    const invalidate = (id, slug) => {
      if (!id && slug) id = rows.find((row) => row.slug === slug)?.id;
      if (id) changed.add(id);
      pending = true;
      schedule();
    };
    active.current = {
      invalidate,
      retry: () => run(failed || (loaded ? 'sync' : 'first')),
      more: () => {
        if (loaded && nextOffset !== null && !failed) run('more');
      },
      refresh: (refreshRates) => {
        if (refreshRates) for (const row of rows) changed.add(row.id);
        if (loaded) invalidate();
        else if (!running) run('first');
      },
    };
    timer = setTimeout(() => run('first'), query.search ? 250 : 0);
    return () => {
      disposed = true;
      clearTimeout(timer);
      active.current = null;
    };
  }, [userId, query, onChange]);

  useEffect(() => {
    if (!userId) return;
    const localChange = ({ detail }) => {
      const id = detail?.product?.id || detail?.id;
      if (id || detail?.slug) active.current?.invalidate(id, detail?.slug);
    };
    const wake = () => {
      if (document.visibilityState === 'visible') active.current?.invalidate();
    };
    const stop = subscribeStaffCatalogRealtime(
      (event) => {
        if (event?.event === 'product.updated')
          active.current?.invalidate(event.data?.productId, event.data?.slug);
      },
      undefined,
      wake,
    );
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('daja:products-changed', localChange);
    return () => {
      stop();
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('daja:products-changed', localChange);
    };
  }, [userId]);
  const changedProduct = useCallback((id) => active.current?.invalidate(id), []);
  const loadMore = useCallback(() => active.current?.more(), []);
  const retry = useCallback(() => active.current?.retry(), []);
  const refresh = useCallback((refreshRates) => active.current?.refresh(refreshRates), []);
  return { ...(state.userId === userId ? state : empty), changedProduct, loadMore, retry, refresh };
}
