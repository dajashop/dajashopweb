import { visibleAdminRefresh } from './visibleAdminRefresh';
import {
  adminCatalogApi,
  createCollectionService,
  mediaApi,
  ordersApi,
  subscribeRealtime,
  subscribeStaffCatalogRealtime,
} from './dajaPlatform';

export const ordersService = {
  subscribe(onData, onError, query, pages) {
    let cancelled = false;
    let inFlight;
    let dirty = true;
    let pendingSupplier = false;
    let lastVersion;
    const batch = visibleAdminRefresh(async () => {
      if (cancelled || !dirty) return;
      dirty = false;
      const controller = new AbortController();
      inFlight = controller;
      const timeout = setTimeout(() => controller.abort(), 20_000);
      try {
        const version = await ordersApi.listVersion(pendingSupplier, controller.signal).catch(() => null);
        if (controller.signal.aborted || cancelled || document.hidden) return;
        if (version && version === lastVersion) return;
        const items = new Map();
        let nextCursor = null;
        for (let page = 0; page < pages; page += 1) {
          const result = await ordersApi.adminPage({ ...query, cursor: nextCursor }, controller.signal);
          if (controller.signal.aborted || cancelled) return;
          for (const item of result.items) items.set(item.docId, item);
          nextCursor = result.nextCursor;
          if (!nextCursor) break;
        }
        const list = [...items.values()];
        pendingSupplier = list.some(order => order.supplierChecks?.some(check => !check.checkedAt));
        lastVersion = version;
        onData({ items: list, nextCursor });
      } catch (error) {
        if (!cancelled && !document.hidden) { onError?.(error); change(); }
      } finally {
        clearTimeout(timeout);
        inFlight = undefined;
      }
    });
    function change(delay = 15_000) { dirty = true; batch.schedule(delay); }
    const wake = () => {
      if (document.hidden && inFlight) { dirty = true; inFlight.abort(); }
      if (!document.hidden && dirty) batch.schedule(0);
    };
    const stopRealtime = subscribeRealtime(
      ['orders.created', 'orders.updated', 'orders.list.updated','orders.details.updated'],
      () => change(), onError, ready => { if (ready) change(0); },
    );
    const stopSupplier = subscribeStaffCatalogRealtime(event => {
      if (pendingSupplier && event?.event === 'supplier.queue.updated') change();
    });
    change(0);
    document.addEventListener('visibilitychange', wake);
    return () => {
      cancelled = true;
      batch.stop();
      inFlight?.abort();
      document.removeEventListener('visibilitychange', wake);
      stopSupplier();
      stopRealtime();
    };
  },
  updateStatus: ordersApi.updateStatus,
  markAsRead: ordersApi.markAsRead,
  retryEmail: ordersApi.retryEmail,
};

export const uploadRemoteImage = async (url, productName) => {
  try {
    return await mediaApi.uploadRemoteImage(url, productName);
  } catch (error) {
    console.error('DAJA media remote upload error:', error);
    return { success: false, url, results: [] };
  }
};

export const repairProductImageUrls = (productId = '') =>
  adminCatalogApi.repairProductImageUrls(productId);

export const generateThumbnail = (storagePath) =>
  mediaApi.uploadProductImages({ storagePath, generateThumbnailOnly: true });

export const uploadProductImagesToR2 = (payload) =>
  mediaApi.uploadProductImages(payload);

export const deleteProductImagesFromR2 = (slug) =>
  mediaApi.deleteProductImages(slug);

export const brandService = createCollectionService('brands');
export const departmentService = createCollectionService('departments');
export const categoryService = createCollectionService('categories');
export const specKeyService = createCollectionService('spec_keys');
