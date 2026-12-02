import { catalogAffected, catalogInvalidationEvent, cachedResource, rememberResource, requestResource } from '../services/catalogResourceCache.js';
import { useEffect, useState } from 'react';
import { variantGroupsApi, subscribePublicCatalogRealtime } from '../services/dajaPlatform.js';
import { useConsent } from '../context/ConsentContext.jsx';
import { usePageData } from '../ssr/PageData.jsx';

export default function useProductVariantGroup(slug, product) {
  const embedded = product?.slug === slug ? product?.variantGroup : null;
  const enabled = Boolean(product?.id && !embedded);
  const { hasDecision } = useConsent();
  const page = usePageData();
  const hasSeed = page?.hydrating && page?.data?.product?.slug === slug && page.data.relatedVariantsLoaded;
  const initialGroup = hasSeed ? { _catalogCache: page.data.variantGroupCache, items: page.data.relatedVariants || [], groupId: page.data.variantGroupId || null }
    : cachedResource(`variants:${slug}`) || { items: [], groupId: null };
  const [result, setResult] = useState({ slug, source: product, ...initialGroup });
  useEffect(() => {
    if (!slug || !enabled) return undefined;
    const resourceKey = `variants:${slug}`;
    if (hasSeed) rememberResource(resourceKey, initialGroup);
    let stored = cachedResource(resourceKey, true);
    if (stored) setResult({ slug, source: product, ...stored });
    let mounted = true;
    let controller;
    const load = async (force = false) => {
      controller?.abort();
      controller = new AbortController();
      const signal = controller.signal;
      setResult(current => current.slug === slug && current.retry ? { ...current, retrying: true } : current);
      try {
        const group = await requestResource(resourceKey, requestSignal => variantGroupsApi.publicMembers(slug, requestSignal, force), { signal, force });
        if (mounted && !signal.aborted) {
          stored = group;
          setResult({ slug, source: product, ...group });
        }
      } catch {
        if (!mounted || signal.aborted) return;
        const retry = () => { if (mounted) void load(); };
        setResult(current => ({
          ...(current.slug === slug ? current : { slug, source: product, items: [], groupId: null }),
          retry,
          retrying: false,
        }));
      }
    };
    if (!hasSeed || !cachedResource(resourceKey, true)) void load(true);
    const refresh = event => {
      if (event.type === 'focus' && cachedResource(resourceKey, true)) return;
      if (catalogAffected(resourceKey, stored, event.detail)) void load(true);
    };
    window.addEventListener('focus', refresh);
    window.addEventListener(catalogInvalidationEvent, refresh);
    return () => {
      mounted = false; controller?.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener(catalogInvalidationEvent, refresh);
    };
  }, [slug, enabled]);
  useEffect(() => {
    if (!hasDecision) return undefined;
    return subscribePublicCatalogRealtime(() => {});
  }, [hasDecision]);
  if (embedded) return embedded;
  if (result.slug === slug) return result;
  // Keep the last server-resolved group visible during a switch. The request
  // above still resolves this slug independently, including manual changes.
  if (result.source && result.items.some(item => item.slug === slug)) {
    return { groupId: result.groupId, items: [result.source, ...result.items].filter(item => item.slug !== slug) };
  }
  return initialGroup;
}
