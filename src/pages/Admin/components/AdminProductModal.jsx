// src/pages/Admin/components/AdminProductModal.jsx

import { memo, useCallback, useState, useEffect, useMemo, useRef } from 'react';
import { eyewearModel, eyewearValueError, missingEyewearFields } from '../../../utils/eyewearCatalog';
import { normalizeSpec, readerSpecificationOptions, SpecificationEditor, SpecificationPreview } from '../../../components/specifications/SpecificationEditor';
import { specificationEditorApi } from '../../../services/dajaPlatform';
import { createPortal } from 'react-dom';
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence, Reorder } from 'framer-motion';
// [IZMENA] Dodat Trash2 za brisanje redova
import { X, Save, Plus, Trash2 } from 'lucide-react';
import {
  brandService,
  categoryService,
  departmentService,
} from '../../../services/admin';
import { saveProduct, saveCompleteProduct } from '../../../services/products';
import {
  mediaApi,
  inventoryApi,
  rfidApi,
  workforceApi,
} from '../../../services/dajaPlatform';
import { adminCatalogApi, readerStationApi } from '../../../services/dajaPlatform';
import { monitorReaderSession } from '../../../services/readerSessionMonitor';
import FlashModal from '../../../components/modals/FlashModal.jsx';
// --- NOVI IMPORT ---
import ImageGalleryModal from '../../../components/modals/ImageGalleryModal.jsx';
import ImageManager, { keepImageClipboardShortcut } from './ImageManager.jsx';
import { beginImageQueueSave, cancelImageQueueSave, commitImageQueue, discardImageDraft, imageQueue } from '../../../services/backgroundImageQueue.js';
import { generateSlug } from '../utils/generators.js';
import { findSimilarProducts } from '../utils/productNameSimilarity.js';
import CustomSelect from './CustomSelect.jsx';
import { RichDescription } from '../../../components/RichDescription.jsx';
import { descriptionText } from '../../../components/description.js';
import { productSeoDescription } from '../../../utils/productSeoDescription.js';
import { productSpecGroups } from '../../../utils/productSpecGroups.js';
import ProductOperationsPanel from './ProductOperationsPanel.jsx';
import WorkforceReviewNotes from './WorkforceReviewNotes.jsx';
import useWorkTiming from '../../../hooks/useWorkTiming';
import {
  visibleProductFeatures,
  visibleProductSpecs,
} from '../../../utils/catalogPresentation.js';

// The modal can remount while the product list refreshes after a save. Keep
// preview requests outside the component so that a blur and the follow-up
// product refresh cannot send the same supplier request twice.
const supplierPreviewInFlight = new Map();
const supplierPreviewCache = new Map();
const MemoizedSpecificationEditor = memo(SpecificationEditor);
const readerVisualSpecs = new Set([
  'stil', 'oblik', 'materijal_kucista', 'boja_kucista', 'precnik_kucista', 'dimenzije_kucista', 'debljina_kucista', 'staklo',
  'boja_brojcanika', 'prikaz', 'luminescencija',
  'materijal_narukvice', 'boja_narukvice', 'stil_narukvice', 'sirina_narukvice', 'duzina_narukvice', 'kopca',
]);

function validateEpcInput(value) {
  const epc = value
    .trim()
    .replace(/^0x/i, '')
    .replace(/[\s:._-]/g, '')
    .toUpperCase();

  if (!epc) return { value: '', error: undefined };
  if (!/^[0-9A-F]{8,64}$/.test(epc) || epc.length % 2 !== 0) {
    return {
      value: epc,
      error: 'EPC mora imati 8–64 heksadecimalna znaka i paran broj znakova.',
    };
  }
  return { value: epc, error: undefined };
}

function validateGtin(value) {
  const code = String(value || '').trim().replace(/[\s-]/g, '');
  if (!code) return { value: '', error: undefined };
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) {
    return { value: code, error: 'GTIN/EAN mora imati 8, 12, 13 ili 14 cifara.' };
  }
  const digits = [...code].map(Number);
  const expected = digits
    .slice(0, -1)
    .reverse()
    .reduce((sum, digit, index) => sum + digit * (index % 2 === 0 ? 3 : 1), 0);
  if ((10 - (expected % 10)) % 10 !== digits.at(-1)) {
    return { value: code, error: 'GTIN/EAN kontrolna cifra nije ispravna.' };
  }
  return { value: code, error: undefined };
}

function regularPriceForAdmin(product, variant) {
  const isAmount = (value) =>
    value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
  const variantMinor = variant?.currentPriceAmount ?? variant?.current_price_amount;
  if (isAmount(variantMinor)) return Number(variantMinor) / 100;

  const productMinor = product?.currentPriceAmount ?? product?.current_price_amount;
  if (isAmount(productMinor)) return Number(productMinor) / 100;

  const normalizedRegularPrice = product?.regularPrice;
  if (isAmount(normalizedRegularPrice)) return Number(normalizedRegularPrice);

  const rawRegularPrice = product?.regular_price;
  if (isAmount(rawRegularPrice)) return Number(rawRegularPrice) / 100;

  return variant?.price ?? product?.price ?? '';
}

function readerStationPreview(form, pendingPrice, barcode, defaultName) {
  const imageCandidates = [form.images?.[0]?.thumb, form.thumbnailUrl, form.mainImageUrl, form.images?.[0]?.url, form.seo?.ogImage];
  let imageUrl;
  for (const candidate of imageCandidates) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate, window.location.origin);
      if (url.protocol !== 'https:' || url.href.length > 2000) continue;
      imageUrl = url.href;
      break;
    } catch {
      // The next candidate may already have a public URL.
    }
  }
  const now = Date.now();
  const activeSavedSale = form.salePrice != null && Date.parse(form.saleValidUntil) > now;
  const activePendingSale = pendingPrice?.amount && (!pendingPrice.from || Date.parse(pendingPrice.from) <= now) &&
    Date.parse(pendingPrice.until) > now;
  const price = pendingPrice?.saleChanged
    ? (activePendingSale ? pendingPrice.amount : form.price)
    : (activeSavedSale ? form.salePrice : form.price);
  const priceMinor = String(price ?? '').trim() ? Math.round(Number(price) * 100) : NaN;
  const visualSpecs = Object.fromEntries(productSpecGroups(form).flatMap(({ entries }) =>
    entries.filter(({ normalized }) => readerVisualSpecs.has(normalized)).map(({ normalized, value }) => [normalized, value.slice(0, 120)])
  ));
  return {
    name: form.name?.trim() || defaultName,
    brandName: form.brand?.trim() || undefined,
    modelNumber: form.mpn?.trim() || undefined,
    gender: form.gender?.trim() || undefined,
    departmentSlug: form.department || undefined,
    sku: form.sku?.trim() || undefined,
    variantName: form.variantName?.trim() || undefined,
    barcode: barcode || undefined,
    imageUrl,
    visualSpecs,
    ...(Number.isSafeInteger(priceMinor) && priceMinor >= 0 ? { priceMinor, currency: form.currency || 'RSD' } : {})
  };
}

function applyReaderEdits(form, edits) {
  const { visualSpecs, ...label } = edits;
  const specs = { ...form.specs };
  for (const [slug, value] of Object.entries(visualSpecs || {})) {
    if (!readerVisualSpecs.has(slug)) continue;
    for (const key of Object.keys(specs)) {
      if (normalizeSpec(key) === slug) delete specs[key];
    }
    if (value) specs[slug] = value;
  }
  return { ...form, ...label, specs };
}

function catalogAttributeKey(value) {
  const normalized = String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return normalized || 'specification';
}

function isStudioProvider(provider) {
  return provider === 'qandq' || provider === 'linkel';
}

function savedStudioPreview(product, provider, url) {
  if (!product?.id || !isStudioProvider(provider) || !url || url !== product[`${provider}Url`]?.trim()) return null;
  const status = product[`${provider}Status`] || 'unverified';
  const message = {
    checking: 'Provera je zakazana ili je u toku.',
    unverified: 'Link je sačuvan. Provera još nije potvrđena.',
    paused: 'Provera dobavljača je pauzirana.',
    disabled: 'Provera ovog linka je isključena.',
    deferred: 'Provera dobavljača je odložena.',
    waiting_confirmation: 'Čeka se ponovna provera za potvrdu stanja.',
  }[status];
  return {
    status, message,
    stockStatus: product[`${provider}StockStatus`],
    priceAmount: product[`${provider}LastGoodResult`]?.regularPrice === true ? product[`${provider}PriceAmount`] : null,
    priceCurrency: product[`${provider}PriceCurrency`],
  };
}

function SupplierStockPreview({ result, showPrice = false }) {
  if (!result) return null;

  if (result.status !== 'available') {
    const missing = result.status === 'missing';
    const label = result.message || (result.status === 'checking' ? 'Proveravam link…'
      : missing ? 'Stranica artikla nije pronađena.' : 'Stanje kod dobavljača nije potvrđeno.');

    return (
      <span className={`mt-1 block text-xs font-semibold ${missing ? 'text-red-700' : 'text-amber-700'}`}>
        {label}
      </span>
    );
  }

  const inStock = result.stockStatus === 'in_stock';
  const outOfStock = result.stockStatus === 'out_of_stock';
  const color = inStock ? 'text-emerald-700' : outOfStock ? 'text-red-700' : 'text-amber-700';
  const label = inStock ? 'Na stanju kod dobavljača'
    : outOfStock ? 'Nema na stanju kod dobavljača'
    : 'Stranica postoji, stanje nije potvrđeno';

  return (
    <span className={`mt-1 block text-xs font-semibold ${color}`}>
      {result.productName && <span>{result.productName} · </span>}
      {result.productReference && <span>Ref. {result.productReference} · </span>}
      {label}{showPrice && result.priceAmount != null ? ` · ${result.priceAmount} ${result.priceCurrency || ''}` : ''}
      {showPrice && result.priceRequiresLogin && ' · Za cenu je potrebna prijava na EKKA poslovni nalog.'}
    </span>
  );
}

export default function AdminProductModal({
  product,
  existingProducts = [],
  taxonomy,
  catalogLoading = false,
  catalogError,
  onClose,
  onSuccess,
  onSaveStart,
  onSaveError,
  stackOrder = 0,
  reviewContext,
  draft: productDraft,
  onDraftChange,
  uploadQueueOwnerId = 'admin',
}) {
  const temporaryDraftId = useRef(null);
  if (!temporaryDraftId.current) temporaryDraftId.current = crypto.randomUUID();
  const uploadQueueScope = `user:${uploadQueueOwnerId}:${product?.id ? `product:${product.id}` :
    onDraftChange ? 'new-product-draft' : `new-product-draft-${temporaryDraftId.current}`}`;
  const workTiming = useWorkTiming({ product, draft: productDraft, reviewContext });
  const timingHasDraft = useRef(Boolean(productDraft));
  const buildSeoDefaults = (baseProduct = {}) => {
    const baseTitle =
      `${baseProduct.brand || ''} ${baseProduct.name || ''}`.trim();
    return {
      metaTitle: '',
      metaDescription: '',
      metaKeywords: '',
      ogImage: '',
      imageAltText: baseTitle,
    };
  };

  const cleanSeoPayload = (seo = {}) => {
    const normalized = {
      metaTitle: (seo.metaTitle || '').trim(),
      metaDescription: (seo.metaDescription || '').trim(),
      metaKeywords: (seo.metaKeywords || '').trim(),
      ogImage: (seo.ogImage || '').trim(),
      imageAltText: (seo.imageAltText || '').trim(),
    };

    return Object.fromEntries(Object.entries(normalized).filter(([, v]) => v));
  };

  const [brands, setBrands] = useState(taxonomy?.brands || []);
  const [departments, setDepartments] = useState(taxonomy?.departments || []);
  const [locations, setLocations] = useState([]);
  const [warehouseLayout, setWarehouseLayout] = useState({
    warehouses: [],
    zones: [],
    bins: [],
  });
  const [cats, setCats] = useState(taxonomy?.categories || []);
  useEffect(() => { if (taxonomy?.brands) setBrands(taxonomy.brands); }, [taxonomy?.brands]);
  useEffect(() => { if (taxonomy?.categories) setCats(taxonomy.categories); }, [taxonomy?.categories]);
  useEffect(() => { if (taxonomy?.departments) setDepartments(taxonomy.departments); }, [taxonomy?.departments]);
  const [isSeoOpen, setIsSeoOpen] = useState(true);
  const [ogImageSize, setOgImageSize] = useState(null);
  const [seoPeers, setSeoPeers] = useState([]);
  const isLegacyVariantPanelOpen = false;

  const [form, setForm] = useState({
    name: '',
    variantName: '',
    brand: '',
    category: '',
    price: '',
    images: [],
    description: '',
    gender: '',
    department: 'satovi',
    specs: {},
    variants: [],
    sku: '',
    barcode: '',
    mpn: '',
    itemCondition: 'new',
    epc: '',
    locationId: '',
    zoneId: '',
    binId: '',
    quantity: '1',
    currency: 'RSD',
    // [NOVO] Niz za custom kartice (naslov + podnaslov)
    features: [],
    model3DUrl: '',
    supplierUrl: '',
    bultimeUrl: '',
    linkelUrl: '',
    milanoUrl: '',
    timezoneUrl: '',
    qandqUrl: '',
    slug: '',
    thumbnailUrl: '',
    mainImageUrl: '',
    seo: buildSeoDefaults(),
    active: true,
    published: true,
  });
  const [nameCheck, setNameCheck] = useState({ name: '', matches: [], unavailable: false });
  const nameCheckRef = useRef(nameCheck);
  const nameCheckTimerRef = useRef(null);
  const [nameFocused, setNameFocused] = useState(false);
  const [saveWarning, setSaveWarning] = useState(null);
  const [supplierPreviews, setSupplierPreviews] = useState({});
  const supplierPreviewUrlRef = useRef({});
  const [priceFocused, setPriceFocused] = useState(false);
  const [eurRsdRate, setEurRsdRate] = useState(null);
  const nameInputRef = useRef(null);
  const checkProductName = (value) => {
    if (successfullySavedRef.current) return;
    const name = String(value || '').trim();
    const result = {
      name,
      matches: !product && !catalogLoading && !catalogError
        ? findSimilarProducts(name, existingProducts.filter((item) => item.id !== savedProductIdRef.current))
        : [],
      unavailable: Boolean(catalogLoading || catalogError),
    };
    nameCheckRef.current = result;
    setNameCheck(result);
  };
  useEffect(() => {
    nameCheckTimerRef.current = window.setTimeout(() => checkProductName(form.name), 250);
    return () => window.clearTimeout(nameCheckTimerRef.current);
    // A catalog refresh must not recheck the name or include the product just saved.
  }, [form.name]);
  const currentNameMatches = nameCheck.name === form.name.trim() ? nameCheck.matches : [];
  const similarProducts = currentNameMatches;
  const hasExactNameMatch = currentNameMatches.some((match) => match.exact);
  const isWatchDepartment = form.department === 'satovi';
  const isEyewearDepartment = form.department === 'naocare';
  const isLinkelDepartment = form.department === 'baterije' || form.department === 'daljinski';
  const initialProductDraftRef = useRef(productDraft);
  const skipInitialDraftSyncRef = useRef(Boolean(productDraft));
  const successfullySavedRef = useRef(false);
  // One catalog product can represent several physical pieces.  Keep the
  // RFID, barcode and storage placement with the individual piece instead of
  // making every piece inherit the first item's tag/location.
  const [pieceDetails, setPieceDetails] = useState([]);
  const [selectedPieceIndex, setSelectedPieceIndex] = useState(0);
  const [readerStations, setReaderStations] = useState([]);
  const [readerStationId, setReaderStationId] = useState('');
  const [scanSession, setScanSession] = useState(null);
  const [scanNotice, setScanNotice] = useState('');
  const [waitingForReaderRelease, setWaitingForReaderRelease] = useState(false);
  const readerSessionUnsubscribeRef = useRef(null);
  const readerModalActive = useRef(null);
  const readerSessionIds = useRef({ scan: null, find: null });
  const readerStartPending = useRef(false);
  const readerScanTarget = useRef(null);
  const [findSession, setFindSession] = useState(null);
  const [findSignal, setFindSignal] = useState(0);
  const findSessionUnsubscribeRef = useRef(null);

  // State za Image Gallery Modal
  const [galleryIndex, setGalleryIndex] = useState(null);

  const [addingSpec, setAddingSpec] = useState(false);
  const addingSpecRef = useRef(false);
  const changeSpecifications = useCallback((specs) => {
    setForm((previous) => ({ ...previous, specs }));
  }, []);
  const specEditorDataRef = useRef(null);
  const captureSpecificationData = useCallback((departmentId, data) => {
    specEditorDataRef.current = { departmentId, data };
  }, []);
  const changeSpecificationBusy = useCallback((busy) => {
    addingSpecRef.current = busy;
    setAddingSpec(busy);
  }, []);
  const scrollToImages = useCallback(() => {
    document.getElementById('product-image-manager')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);
  const specificationImages = useMemo(
    () => (form.images || []).map((image) => image.url).filter(Boolean),
    [form.images],
  );
  const [specOnline, setSpecOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setSpecOnline(navigator.onLine);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  const [loading, setLoading] = useState(false);
  const [saveError, setSaveError] = useState('');
  const submittingRef = useRef(false);
  const savedProductIdRef = useRef(null);
  const completeSaveAttempt = useRef(initialProductDraftRef.current?.saveAttempt || null);
  const [mediaReady, setMediaReady] = useState(!product?.id);
  const [imageBusy, setImageBusy] = useState(false);
  const [deletedVariantIds, setDeletedVariantIds] = useState([]);
  const [pendingPrice, setPendingPrice] = useState(null);
  const [flash, setFlash] = useState({ open: false });
  const [removedMediaLinkIds, setRemovedMediaLinkIds] = useState([]);
  // Only media uploaded during this modal can be discarded on cancellation.
  // Existing product media is deleted only after a successful save.
  const pendingUploadIdsRef = useRef(new Set());
  // Stock is a separate, safety-critical operation.  Saving a title, price,
  // image or SEO field must never reconcile stock unless the quantity input
  // itself was explicitly edited during this modal session.
  const quantityEditedRef = useRef(false);
  // A zone/bin change is a real inventory mutation even when the quantity
  // stays unchanged. Track it separately so an edit persists the placement.
  const placementEditedRef = useRef(false);
  // An action-price save must never write a stale regular price back to the
  // variant. Only an explicit edit of the Cena input can change it.
  const regularPriceEditedRef = useRef(false);
  // EPCs are represented by RFID tags, not by the product PATCH payload. Keep
  // the initially loaded EPC so a removal (or replacement) can unassign its
  // tag after the product itself is saved.
  const initialEpcRef = useRef('');
  const slugManuallyEditedRef = useRef(false);
  const epcValidation = validateEpcInput(form.epc || '');
  const gtinValidation = validateGtin(form.barcode || '');

  useEffect(() => {
    let active = true;
    readerModalActive.current = Symbol();
    readerStartPending.current = false;
    setScanSession(null);
    setFindSession(null);
    setFindSignal(0);
    setWaitingForReaderRelease(false);
    setScanNotice('');
    void readerStationApi.list().then((items) => {
      if (!active) return;
      const online = Array.isArray(items) ? items : [];
      setReaderStations(online);
      if (online.length === 1) setReaderStationId(online[0].id);
    }).catch(() => { if (active) setReaderStations([]); });
    return () => {
      active = false;
      readerModalActive.current = null;
      readerSessionUnsubscribeRef.current?.();
      readerSessionUnsubscribeRef.current = null;
      findSessionUnsubscribeRef.current?.();
      findSessionUnsubscribeRef.current = null;
      readerScanTarget.current = null;
      const { scan, find } = readerSessionIds.current;
      readerSessionIds.current = { scan: null, find: null };
      if (scan) void readerStationApi.cancel(scan).catch(() => undefined);
      if (find) void readerStationApi.cancelFind(find).catch(() => undefined);
    };
  }, [product?.id]);

  useEffect(() => {
    if (!waitingForReaderRelease || !readerStationId) return undefined;
    let active = true;
    let timer;
    let request;
    const waitUntil = Date.now() + 120_000;
    const checkReader = async () => {
      clearTimeout(timer);
      if (!active || request || document.hidden) return;
      if (Date.now() >= waitUntil) {
        setWaitingForReaderRelease(false);
        setScanNotice('Isteklo je čekanje na G2. Pokušajte ponovo.');
        return;
      }
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 8_000);
      try {
        const items = await readerStationApi.list(controller.signal);
        if (!active) return;
        const online = Array.isArray(items) ? items : [];
        setReaderStations(online);
        const station = online.find((item) => item.id === readerStationId);
        if (!station) {
          setWaitingForReaderRelease(false);
          setScanNotice('G2 čitač više nije online. Otvorite Reader Station aplikaciju na uređaju.');
        } else if (!station.busy) {
          setWaitingForReaderRelease(false);
          setScanNotice('G2 čitač je sada slobodan — možete da pokrenete očitavanje.');
        }
      } catch {
        // Keep waiting; a temporary network failure must not claim that the reader is free.
      } finally {
        clearTimeout(timeout);
        request = undefined;
        if (active && !document.hidden) timer = setTimeout(checkReader, 4_000);
      }
    };
    void checkReader();
    document.addEventListener('visibilitychange', checkReader);
    return () => {
      active = false;
      request?.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', checkReader);
    };
  }, [readerStationId, waitingForReaderRelease]);

  useEffect(() => {
    const imageUrl = form.seo?.ogImage || form.images?.[0]?.url;
    if (!imageUrl) {
      setOgImageSize(null);
      return undefined;
    }
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (!cancelled) setOgImageSize({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      if (!cancelled) setOgImageSize({ width: 0, height: 0 });
    };
    image.src = imageUrl;
    return () => {
      cancelled = true;
    };
  }, [form.seo?.ogImage, form.images]);

  useEffect(() => {
    let active = true;
    void adminCatalogApi
      .listProducts()
      .then((items) => {
        if (active) setSeoPeers(Array.isArray(items) ? items : []);
      })
      .catch(() => {
        if (active) setSeoPeers([]);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    // Realtime catalog refreshes replace the product object while editing.
    // Initialize once per product so they cannot erase media link IDs or edits.
    const key = product?.id || null;
    savedProductIdRef.current = key || initialProductDraftRef.current?.savedProductId || null;
    setDeletedVariantIds([]);
    setRemovedMediaLinkIds([]);
    pendingUploadIdsRef.current.clear();
    quantityEditedRef.current = false;
    placementEditedRef.current = false;
    regularPriceEditedRef.current = false;
    slugManuallyEditedRef.current = Boolean(product);
    initialEpcRef.current = validateEpcInput(product?.epc || '').value;
    const sub1 = taxonomy?.brands ? () => {} : brandService.subscribe(setBrands);
    const sub2 = taxonomy?.categories ? () => {} : categoryService.subscribe(setCats);
    const sub4 = taxonomy?.departments ? () => {} : departmentService.subscribe(setDepartments);

    if (product) {
      // The admin list can expose variant attributes as `specs`, `attributes`,
      // or both.  Merge them so a present-but-empty `specs` object cannot
      // hide the physical-piece placement stored in `attributes`.
      const productAttributes = {
        ...(product.attributes || {}),
        ...(product.specs || {}),
      };
      let loadedImages = [];
      if (product.images && Array.isArray(product.images)) {
        loadedImages = product.images.map((img, idx) => {
          if (typeof img === 'string') {
            return {
              url: img,
              thumb: idx === 0 ? product.thumbnailUrl || img : img,
            };
          }

          return {
            ...img,
            thumb:
              img.thumb ||
              (idx === 0 ? product.thumbnailUrl || img.url : img.url),
          };
        });
      } else if (product.image) {
        loadedImages = [
          { url: product.image, thumb: product.thumbnailUrl || product.image },
        ];
      }

      setForm({
        ...product,
        price: regularPriceForAdmin(product),
        images: loadedImages,
        specs: visibleProductSpecs(productAttributes),
        // The admin list exposes the primary variant as flat fields. Preserve
        // its ID so this modal updates it rather than creating a duplicate SKU.
        variants:
          Array.isArray(product.variants) && product.variants.length
            ? product.variants.map((variant) => ({
                ...variant,
                price: regularPriceForAdmin(product, variant),
              }))
            : product.variantId
              ? [
                  {
                    id: product.variantId,
                    sku: product.sku || '',
                    barcode: product.barcode || null,
                    mpn: product.mpn || null,
                    price: regularPriceForAdmin(product),
                    currency: product.currency || 'RSD',
                    gender: product.gender || null,
                    attributes: product.specs || {},
                    active: product.variantActive !== false,
                    published: product.variantPublished !== false,
                  },
                ]
              : [],
        sku: product.variants?.[0]?.sku || product.sku || '',
        variantName: product.variants?.[0]?.name ?? product.variantName ?? '',
        barcode: product.variants?.[0]?.barcode || product.barcode || '',
        mpn: product.variants?.[0]?.mpn || product.mpn || '',
        itemCondition: product.itemCondition || product.item_condition || 'new',
        currency: product.variants?.[0]?.currency || product.currency || 'RSD',
        published:
          product.variantPublished !== undefined
            ? product.variantPublished
            : product.published === true,
        locationId: product.locationId || product.location_id || '',
        zoneId: product.zoneId || product.zone_id || '',
        binId: product.binId || product.bin_id || '',
        // [NOVO] Učitavamo postojeće features ili postavljamo jedan prazan red
        features: visibleProductFeatures(product.features),
        model3DUrl: product.model3DUrl || '',
        supplierUrl: product.supplierUrl || '',
        bultimeUrl: product.bultimeUrl || '',
        linkelUrl: product.linkelUrl || '',
        milanoUrl: product.milanoUrl || '',
        timezoneUrl: product.timezoneUrl || '',
        qandqUrl: product.qandqUrl || '',
        department: product.department || 'satovi',
        slug: product.slug || '',
        // [NOVO] Učitavamo postojeće URL-ove ako ih proizvod već ima
        thumbnailUrl: product.thumbnailUrl || '',
        mainImageUrl: product.mainImageUrl || '',
        seo: {
          ...buildSeoDefaults(product),
          ...(product.seo || {}),
        },
      });
      const storedBarcodes =
        productAttributes.additional_barcodes || productAttributes._additionalBarcodes;
      const storedPlacements =
        productAttributes.rfid_piece_placements ||
        productAttributes._rfidPiecePlacements ||
        productAttributes.rfidpieceplacements;
      let extraBarcodes = [];
      let placements = [];
      try {
        extraBarcodes = storedBarcodes ? JSON.parse(storedBarcodes) : [];
        placements = Array.isArray(storedPlacements)
          ? storedPlacements
          : storedPlacements
            ? JSON.parse(storedPlacements)
            : [];
      } catch {
        // Older products have no per-piece metadata.
      }
      // GTIN/EAN identifies the sellable product; the piece barcode belongs
      // only to the physical item row below. Older saves mirrored the GTIN
      // into the first piece barcode, so do not preload that accidental copy.
      const productGtin = product.variants?.[0]?.barcode || product.barcode || '';
      if (extraBarcodes[0] && String(extraBarcodes[0]).trim() === String(productGtin).trim()) {
        extraBarcodes[0] = '';
      }
      const initialQuantity = Math.max(1, Number(product.quantity ?? product.stockQuantity ?? 1));
      setPieceDetails(Array.from({ length: initialQuantity }, (_, index) => ({
        barcode: extraBarcodes[index] || '',
        epc: index === 0 ? validateEpcInput(product.epc || '').value : '',
        // Empty means "use the product default location". A value here is an
        // explicit per-piece override.
        locationId: placements[index]?.locationId || '',
        zoneId: placements[index]?.zoneId || '',
        binId: placements[index]?.binId || '',
      })));
      setSelectedPieceIndex(0);
    } else if (initialProductDraftRef.current?.form) {
      const savedDraft = initialProductDraftRef.current;
      setForm((previous) => ({
        ...previous,
        ...savedDraft.form,
        images: Array.isArray(savedDraft.form.images) ? savedDraft.form.images : [],
        specs: savedDraft.form.specs || {},
        variants: Array.isArray(savedDraft.form.variants) ? savedDraft.form.variants : [],
        features: Array.isArray(savedDraft.form.features) ? savedDraft.form.features : [],
        seo: {
          ...buildSeoDefaults(savedDraft.form),
          ...(savedDraft.form.seo || {}),
        },
      }));
      setPieceDetails(
        Array.isArray(savedDraft.pieceDetails) && savedDraft.pieceDetails.length
          ? savedDraft.pieceDetails
          : [{ barcode: '', epc: '', locationId: '', zoneId: '', binId: '' }],
      );
      setSelectedPieceIndex(savedDraft.selectedPieceIndex || 0);
    } else {
      // [NOVO] Reset za novi proizvod - dodajemo jedan prazan red da bude spremno
      setForm((prev) => ({
        ...prev,
        features: [],
        // [NOVO] Učitavamo postojeće URL-ove ako ih proizvod već ima
        thumbnailUrl: '',
        mainImageUrl: '',
        seo: buildSeoDefaults(),
        published: true,
      }));
      setPieceDetails([{ barcode: '', epc: '', locationId: '', zoneId: '', binId: '' }]);
      setSelectedPieceIndex(0);
    }

    return () => {
      sub1();
      sub2();
      sub4();
    };
  // Keep the active form stable when realtime refresh replaces the object.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  useEffect(() => {
    if (product || !onDraftChange) return;
    // Saving can finish while image/RFID cleanup still updates local state.
    // Those final updates must never recreate a draft for a product that was
    // already persisted successfully.
    if (successfullySavedRef.current) return;
    // The first render still contains the empty default form while the saved
    // draft is being restored. Do not overwrite it during that short render.
    if (skipInitialDraftSyncRef.current) {
      skipInitialDraftSyncRef.current = false;
      return;
    }

    const hasDraftContent = Boolean(
      form.name?.trim() ||
        form.variantName?.trim() ||
        form.brand?.trim() ||
        form.category?.trim() ||
        form.price !== '' ||
        form.description?.trim() ||
        form.sku?.trim() ||
        form.barcode?.trim() ||
        form.mpn?.trim() ||
        form.epc?.trim() ||
        form.model3DUrl?.trim() ||
        form.images?.length ||
        form.variants?.length ||
        Object.keys(form.specs || {}).length ||
        form.features?.some((feature) => feature.title?.trim() || feature.subtitle?.trim()) ||
        pieceDetails.some((piece) =>
          piece.barcode?.trim() || piece.epc?.trim() || piece.locationId || piece.zoneId || piece.binId,
        ),
    );
    timingHasDraft.current = hasDraftContent;
    onDraftChange(
      hasDraftContent
        ? { form, pieceDetails, selectedPieceIndex, workTiming: workTiming.meta, savedProductId: savedProductIdRef.current, saveAttempt: completeSaveAttempt.current }
        : null,
    );
  }, [form, onDraftChange, pieceDetails, product, selectedPieceIndex]);

  // The product list contains display URLs; load the canonical media links so
  // deletion and reordering can safely address the exact R2-backed asset.
  useEffect(() => {
    if (!product?.id) return undefined;
    let cancelled = false;
    setMediaReady(false);
    void mediaApi
      .listProductMedia(product.id)
      .then((rows) => {
        if (cancelled) return;
        const images = (Array.isArray(rows) ? rows : []).map((row) => ({
          mediaId: row.mediaId,
          linkId: row.id,
          position: row.position,
          isPrimary: row.isPrimary,
          url: row.url,
          thumb: row.url,
          altText: row.altText || row.alt_text || '',
        }));
        setForm((previous) => ({ ...previous, images }));
        setMediaReady(true);
      })
      .catch((error) => {
        if (cancelled) return;
        console.error('Učitavanje galerije proizvoda nije uspelo:', error);
        setFlash({ open: true, title: 'Galerija nije učitana. Ponovo otvorite artikal pre čuvanja.', ok: false });
      });
    return () => {
      cancelled = true;
    };
  }, [product?.id]);

  const discardPendingUploads = () => {
    const mediaIds = [...pendingUploadIdsRef.current];
    pendingUploadIdsRef.current.clear();
    if (!mediaIds.length) return;
    void Promise.all(mediaIds.map((mediaId) => mediaApi.discardUpload(mediaId))).catch((error) =>
      console.error('Brisanje privremenih slika iz R2 nije uspelo:', error),
    );
  };

  const closeModal = async () => {
    const queue = imageQueue(uploadQueueScope);
    if (submittingRef.current || addingSpecRef.current || queue.removing || queue.persisting || queue.saving) return;
    if (!product && !onDraftChange && !successfullySavedRef.current) {
      try { await discardImageDraft(uploadQueueScope, form.images); }
      catch (error) {
        setFlash({ open: true, title: error.message || 'Slike nacrta nisu uklonjene.', ok: false });
        return;
      }
    }
    workTiming.close(!product && Boolean(onDraftChange) && timingHasDraft.current);
    // A new product draft may contain images already uploaded to R2. Keep
    // them attached to the draft when the user uses Back or closes the modal.
    if (product && !imageQueue(uploadQueueScope).jobs.length) discardPendingUploads();
    onClose();
  };

  useEffect(() => {
    let active = true;
    inventoryApi.locations().then(locationItems => {
      if (!active) return;
      const nextLocations = Array.isArray(locationItems) ? locationItems : locationItems?.items || locationItems?.data || [];
      setLocations(nextLocations);
      if (nextLocations.length === 1) setForm(previous => previous.locationId ? previous : { ...previous, locationId: nextLocations[0].id });
    }).catch(error => console.error('Učitavanje lokacija nije uspelo:', error));
    inventoryApi.layout().then(layout => {
      if (!active) return;
      setWarehouseLayout({ warehouses: Array.isArray(layout?.warehouses) ? layout.warehouses : [],
        zones: Array.isArray(layout?.zones) ? layout.zones : [], bins: Array.isArray(layout?.bins) ? layout.bins : [] });
    }).catch(error => console.error('Učitavanje rasporeda skladišta nije uspelo:', error));
    return () => {
      active = false;
    };
  }, []);

  const handleChange = (field, value) => {
    const provider = { supplierUrl: 'ekka', bultimeUrl: 'bultime', linkelUrl: 'linkel', milanoUrl: 'milano', timezoneUrl: 'timezone', qandqUrl: 'qandq' }[field];
    if (provider) {
      supplierPreviewUrlRef.current[provider] = String(value || '').trim();
      setSupplierPreviews((previous) => ({ ...previous, [provider]: null }));
    }
    if (field === 'name' || field === 'brand') setSaveWarning(null);
    if (field === 'quantity') quantityEditedRef.current = true;
    if (field === 'locationId' || field === 'zoneId' || field === 'binId') {
      placementEditedRef.current = true;
    }
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      // The storefront URL and the R2 media folder follow the product name.
      // An edit used to retain the old slug, so renaming a product left both
      // the public URL and future uploads under the previous name.
      if (field === 'slug') {
        slugManuallyEditedRef.current = true;
      }
      if (field === 'name' && !product && !slugManuallyEditedRef.current) {
        next.slug = generateSlug(value);
      }
      if (field === 'department') {
        if (!product && value === 'naocare') {
          next.specs = {
            uzrasna_grupa_naocara: 'Odrasli',
            pakovanje_naocara: 'Vrećica i krpica',
            ...prev.specs,
          };
        }
        // A department change must never keep relations from the previous one.
        next.brand = '';
        next.brandId = null;
        next.category = '';
        next.primaryCategoryId = null;
        if (value !== 'satovi') {
          next.supplierUrl = '';
          next.bultimeUrl = '';
          next.timezoneUrl = '';
          next.qandqUrl = '';
        }
        if (value !== 'baterije' && value !== 'daljinski') next.linkelUrl = '';
        if (value !== 'naocare') next.milanoUrl = '';
      }
      if (field === 'brand') {
        next.brandId = value
          ? brands.find((brand) => brand.name === value)?.id || null
          : null;
        next.category = '';
        next.primaryCategoryId = null;
      }
      if (field === 'category') {
        const departmentId = departments.find((department) => department.slug === next.department)?.id;
        const brandId = next.brandId || brands.find((brand) => brand.name === next.brand && (!departmentId || brand.departmentId === departmentId))?.id || null;
        next.primaryCategoryId = value
          ? cats.find((category) => category.name === value && (!departmentId || category.departmentId === departmentId) && (category.brandId || null) === brandId)?.id || null
          : null;
      }
      if (field === 'locationId') {
        next.zoneId = '';
        next.binId = '';
      }
      if (field === 'zoneId') {
        next.binId = '';
      }
      return next;
    });
  };

  const previewSupplier = async (provider, value) => {
    const url = String(value || '').trim();
    supplierPreviewUrlRef.current[provider] = url;
    if (savedStudioPreview(product, provider, url)) return;
    const showPreview = (result) => {
      if (supplierPreviewUrlRef.current[provider] !== url) return;
      setSupplierPreviews((previous) => ({ ...previous, [provider]: result && { ...result, inputUrl: url } }));
    };
    if (!url) {
      showPreview(null);
      return;
    }
    if (provider === 'linkel') {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' || !['linkel.rs', 'www.linkel.rs'].includes(parsed.hostname.toLowerCase()) || parsed.username || parsed.password || parsed.port || parsed.pathname.split('/').filter(Boolean).length < 3) {
          throw new Error('Unesite direktan HTTPS link artikla sa linkel.rs.');
        }
      } catch (error) {
        showPreview({ status: 'error', message: error?.message || 'Link nije ispravan' });
        return;
      }
    }
    const requestKey = `${provider}:${url}`;
    const cached = supplierPreviewCache.get(requestKey);
    if (cached && Date.now() - cached.timestamp < 5000) {
      showPreview(provider === 'linkel' && cached.result.status === 'error'
        ? { status: 'unverified', message: 'Link se može sačuvati; dostupnost trenutno nije potvrđena.' }
        : cached.result);
      return;
    }
    const existingRequest = supplierPreviewInFlight.get(requestKey);
    if (existingRequest) {
      showPreview({ status: 'checking' });
      try {
        const result = await existingRequest;
        showPreview(provider === 'linkel' && result.status === 'error'
          ? { status: 'unverified', message: 'Link se može sačuvati; dostupnost trenutno nije potvrđena.' }
          : result);
      } catch {
        if (provider === 'linkel') {
          showPreview({ status: 'unverified', message: 'Link se može sačuvati; serverska provera trenutno nije dostupna.' });
        }
      }
      return;
    }
    showPreview({ status: 'checking' });
    const request = adminCatalogApi.previewSupplierLink(provider, url);
    supplierPreviewInFlight.set(requestKey, request);
    try {
      const result = await request;
      supplierPreviewCache.set(requestKey, { result, timestamp: Date.now() });
      showPreview(provider === 'linkel' && result.status === 'error'
        ? { status: 'unverified', message: 'Link se može sačuvati; dostupnost trenutno nije potvrđena.' }
        : result);
    } catch (error) {
      const syntacticallyValid = provider === 'linkel';
      showPreview({
        status: syntacticallyValid ? 'unverified' : 'error',
        message: syntacticallyValid ? 'Link se može sačuvati; serverska provera trenutno nije dostupna.' : (error?.message || 'Link nije ispravan'),
      });
    } finally {
      supplierPreviewInFlight.delete(requestKey);
    }
  };

  useEffect(() => {
    if (!product) return;
    const links = [
      ['ekka', product.supplierUrl],
      ['bultime', product.bultimeUrl],
      ['milano', product.milanoUrl],
      ['timezone', product.timezoneUrl],
    ].filter(([, url]) => url);
    links.forEach(([provider, url]) => { void previewSupplier(provider, url); });
  }, [product?.id, product?.supplierUrl, product?.bultimeUrl, product?.milanoUrl, product?.timezoneUrl]);

  const studioPreview = (provider) => {
    const url = (form[`${provider}Url`] || '').trim();
    const saved = savedStudioPreview(product, provider, url);
    const draft = supplierPreviews[provider];
    return saved || (draft?.inputUrl === url ? draft : null);
  };

  const loadExchangeRate = async () => {
    if (eurRsdRate) return eurRsdRate;
    try {
      const result = await adminCatalogApi.getSupplierExchangeRate();
      setEurRsdRate(Number(result.middleRate));
      return Number(result.middleRate);
    } catch {
      return null;
    }
  };

  const updatePiece = (index, field, value) => {
    // EPC is also stored on the primary variant. The GTIN/EAN field is a
    // product-level identifier and must never be mirrored to the piece row.
    if (index === 0 && field === 'epc') {
      setForm((current) => ({ ...current, [field]: value }));
    }
    if (field === 'locationId' || field === 'zoneId' || field === 'binId') {
      placementEditedRef.current = true;
    }
    setPieceDetails((current) =>
      current.map((piece, currentIndex) => {
        if (currentIndex !== index) return piece;
        const next = { ...piece, [field]: value };
        if (field === 'locationId') {
          next.zoneId = '';
          next.binId = '';
        }
        if (field === 'zoneId') next.binId = '';
        return next;
      }),
    );
  };

  const cancelReaderSession = async () => {
    const id = readerSessionIds.current.scan;
    readerSessionIds.current.scan = null;
    readerScanTarget.current = null;
    readerSessionUnsubscribeRef.current?.(); readerSessionUnsubscribeRef.current = null;
    setScanSession(null);
    if (id) await readerStationApi.cancel(id).catch(() => undefined);
  };
  const cancelFindSession = async () => {
    const id = readerSessionIds.current.find;
    readerSessionIds.current.find = null;
    findSessionUnsubscribeRef.current?.();
    findSessionUnsubscribeRef.current = null;
    setFindSession(null);
    setFindSignal(0);
    if (id) await readerStationApi.cancelFind(id).catch(() => undefined);
  };
  const prepareReaderPreview = async (barcode, defaultName) => {
    const preview = readerStationPreview(form, pendingPrice, barcode, defaultName);
    const departmentId = departments.find(department => department.slug === form.department)?.id;
    if (!departmentId) return preview;
    const captured = specEditorDataRef.current;
    const data = captured?.departmentId === departmentId ? captured.data
      : await specificationEditorApi({ action: 'get', departmentId, includeUsage: true }).catch(() => null);
    return data ? { ...preview, visualSpecOptions: readerSpecificationOptions(data, form.brand || '', form.specs || {}, readerVisualSpecs) } : preview;
  };
  const startFindSession = async () => {
    const epc = validateEpcInput(selectedPiece.epc || '').value;
    if (!epc) { setScanNotice('Izabrani komad nema važeći EPC za pronalaženje.'); return; }
    if (!readerStationId) { setScanNotice('Nema online G2 čitača.'); return; }
    if (readerStartPending.current) return;
    const modal = readerModalActive.current;
    readerStartPending.current = true;
    setWaitingForReaderRelease(false);
    setScanNotice('Pripremam podatke za G2…');
    try {
      const preview = await prepareReaderPreview(selectedPiece.barcode || form.barcode, 'Artikal');
      if (readerModalActive.current !== modal) return;
      const response = await readerStationApi.startFind(readerStationId, crypto.randomUUID(), epc, preview);
      const created = { ...response, id: response.id || response.sessionId };
      if (readerModalActive.current !== modal) {
        void readerStationApi.cancelFind(created.id).catch(() => undefined);
        return;
      }
      readerSessionIds.current.find = created.id;
      setFindSession(created);
      setFindSignal(0);
      setScanNotice('G2 čitač traži izabrani RFID tag.');
      findSessionUnsubscribeRef.current?.();
      findSessionUnsubscribeRef.current = monitorReaderSession(created, 'find', (data, labelEdits, recovered) => {
        if (labelEdits) setForm(current => applyReaderEdits(current, labelEdits));
        if (data.status === 'completed' || data.status === 'cancelled' || data.status === 'expired') {
          const notice = data.status === 'expired' ? 'Vreme za pronalaženje je isteklo.'
            : data.status === 'completed' ? 'Traženje je završeno.' : 'Traženje je zaustavljeno.';
          setScanNotice(notice);
          readerSessionIds.current.find = null;
          findSessionUnsubscribeRef.current = null;
          setFindSession(null);
          setFindSignal(0);
        } else if (data.lastProximity) {
          const { proximity, rssi } = data.lastProximity;
          const percent = Math.round((proximity || 0) * 100);
          setFindSignal(percent);
          setScanNotice('Signal: ' + percent + '% · ' + (rssi ?? '—') + ' dBm');
        } else if (recovered && data.status === 'active') setScanNotice('G2 čitač traži izabrani RFID tag.');
      }, error => setScanNotice(error?.message || 'Reader Station veza nije dostupna.'));
    } catch (error) {
      if (readerModalActive.current !== modal) return;
      const message = error?.message || 'Ne mogu da pokrenem pronalaženje.';
      if (message.includes('Čitač je zauzet')) {
        setWaitingForReaderRelease(true);
        setScanNotice('G2 čitač je zauzet. Pratim sesiju i javiću čim se oslobodi.');
      } else setScanNotice(message);
    } finally {
      if (readerModalActive.current === modal) readerStartPending.current = false;
    }
  };

  const startReaderSession = async () => {
    if (!readerStationId) { setScanNotice('Nema online G2 čitača. Otvorite Reader Station aplikaciju na uređaju.'); return; }
    if (readerStartPending.current) return;
    const modal = readerModalActive.current;
    readerStartPending.current = true;
    setWaitingForReaderRelease(false);
    setScanNotice('Šaljem zahtev G2 čitaču…');
    const target = { index: selectedPieceIndex, removed: false };
    readerScanTarget.current = target;
    try {
      const preview = await prepareReaderPreview(form.barcode, 'Novi artikal');
      if (readerModalActive.current !== modal) return;
      const created = await readerStationApi.start(readerStationId, crypto.randomUUID(), {
        ...preview,
        description: form.description?.trim().slice(0, 1000) || undefined
      });
      if (readerModalActive.current !== modal) {
        void readerStationApi.cancel(created.id).catch(() => undefined);
        return;
      }
      readerSessionIds.current.scan = created.id;
      let appliedEpc;
      let latestStatus;
      setScanSession(created);
      setScanNotice('G2 čitač čeka EPC.');
      readerSessionUnsubscribeRef.current?.();
      readerSessionUnsubscribeRef.current = monitorReaderSession(created, 'scan', (data, labelEdits, recovered) => {
        if (labelEdits) setForm(current => applyReaderEdits(current, labelEdits));
        if (recovered && data.status === 'awaiting_epc') setScanNotice('G2 čitač čeka EPC.');
        if (data.status === 'awaiting_epc' || !data.status) return;
        if (!target.removed && data.epc && (data.status === 'completed' || data.epc !== appliedEpc)) {
          appliedEpc = data.epc;
          updatePiece(target.index, 'epc', data.epc);
        }
        if (data.status === 'awaiting_barcode') {
          if (latestStatus !== data.status) {
            setScanNotice(data.product?.found === false ? 'EPC je očitan, ali artikal nije pronađen.' : 'EPC je očitan. G2 sada čeka barkod.');
          }
          latestStatus = data.status;
          return;
        }
        if (data.status === 'completed') {
          if (!target.removed && data.barcode) updatePiece(target.index, 'barcode', data.barcode);
          setScanNotice(target.removed
            ? 'Očitavanje je završeno, ali izabrani komad više nije u artiklu.'
            : 'Očitavanje je završeno. EPC i barkod su upisani u artikal.');
        } else {
          setScanNotice(data.status === 'expired' ? 'Vreme za očitavanje je isteklo.' : 'Sesija je prekinuta.');
        }
        readerScanTarget.current = null;
        readerSessionIds.current.scan = null;
        readerSessionUnsubscribeRef.current = null;
        setScanSession(null);
      }, error => {
        latestStatus = undefined;
        setScanNotice(error?.message || 'Reader Station veza nije dostupna.');
      });
    } catch (error) {
      if (readerModalActive.current !== modal) return;
      readerScanTarget.current = null;
      const message = error?.message || 'Ne mogu da pokrenem očitavanje.';
      if (message.includes('Čitač je zauzet')) {
        setWaitingForReaderRelease(true);
        setScanNotice('G2 čitač je zauzet. Pratim sesiju i javiću čim se oslobodi.');
      } else setScanNotice(message);
    } finally {
      if (readerModalActive.current === modal) readerStartPending.current = false;
    }
  };

  const handleQuantityChange = (value) => {
    handleChange('quantity', value);
    const quantity = Math.max(1, Number(value) || 1);
    const scanTarget = readerScanTarget.current;
    if (scanTarget && scanTarget.index >= quantity) scanTarget.removed = true;
    setPieceDetails((current) =>
      Array.from({ length: quantity }, (_, index) =>
        current[index] || {
          barcode: '',
          epc: '',
          locationId: form.locationId || '',
          zoneId: form.zoneId || '',
          binId: form.binId || '',
        },
      ),
    );
    setSelectedPieceIndex((current) => Math.min(current, quantity - 1));
  };

  const selectedPiece = pieceDetails[selectedPieceIndex] || {};
  const selectedPieceLocationId = selectedPiece.locationId || form.locationId || '';
  const selectedPieceWarehouseIds = useMemo(
    () =>
      warehouseLayout.warehouses
        .filter(
          (warehouse) =>
            warehouse.active !== false && warehouse.locationId === selectedPieceLocationId,
        )
        .map((warehouse) => warehouse.id),
    [warehouseLayout.warehouses, selectedPieceLocationId],
  );
  const selectedPieceZones = useMemo(
    () =>
      warehouseLayout.zones.filter(
        (zone) =>
          zone.active !== false && selectedPieceWarehouseIds.includes(zone.warehouseId),
      ),
    [warehouseLayout.zones, selectedPieceWarehouseIds],
  );
  const selectedPieceBins = useMemo(
    () =>
      warehouseLayout.bins.filter(
        (bin) =>
          bin.active !== false &&
          bin.status !== 'inactive' &&
          bin.zoneId === selectedPiece.zoneId,
      ),
    [warehouseLayout.bins, selectedPiece.zoneId],
  );

  // --- [NOVO] Funkcije za upravljanje Feature karticama ---
  const handleFeatureChange = (index, field, val) => {
    const newFeatures = [...(form.features || [])];
    if (!newFeatures[index]) newFeatures[index] = { title: '', subtitle: '' };
    newFeatures[index][field] = val;
    setForm((prev) => ({ ...prev, features: newFeatures }));
  };

  const addFeatureRow = () => {
    setForm((prev) => ({
      ...prev,
      features: [...(prev.features || []), { title: '', subtitle: '' }],
    }));
  };

  const removeFeatureRow = (index) => {
    const newFeatures = (form.features || []).filter((_, i) => i !== index);
    setForm((prev) => ({ ...prev, features: newFeatures }));
  };
  // --------------------------------------------------------

  // The database keeps one internal sellable record, but the admin UI treats
  // it as the product's own SKU/barcode rather than a user-managed variant.
  const updateVariant = (index, field, value) =>
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.map((variant, currentIndex) =>
        currentIndex === index ? { ...variant, [field]: value } : variant,
      ),
    }));

  const handleSubmit = async (options = {}) => {
    if (submittingRef.current || imageBusy || !mediaReady || addingSpecRef.current) return;
    if (!navigator.onLine) { setFlash({ open: true, title: 'Za čuvanje proizvoda potrebna je internet veza. Unos je zadržan.', ok: false }); return; }
    if (!form.name || !form.price) return alert('Naziv i cena su obavezni.');
    if (isEyewearDepartment) {
      const invalid = Object.entries(form.specs || {}).map(([key,value]) => eyewearValueError(catalogAttributeKey(key),String(value))).find(Boolean);
      if (invalid) { setFlash({open:true,title:invalid,ok:false}); return; }
      if (form.milanoUrl) {
        try { const link=new URL(form.milanoUrl); if (!/^\/shop\/sunglasses\//i.test(link.pathname)) throw new Error(); }
        catch { setFlash({open:true,title:'Milano link mora voditi na konkretne naočare za sunce (/shop/sunglasses/).',ok:false}); return; }
      }
    }
    const shouldReconcileQuantity = !product || quantityEditedRef.current;
    const shouldPersistPlacement = !product || placementEditedRef.current;
    const quantityInput = String(form.quantity ?? '').trim();
    const requestedQuantity = Number(quantityInput);
    if (
      shouldReconcileQuantity &&
      (!quantityInput || !Number.isInteger(requestedQuantity) || requestedQuantity < 0)
    ) {
      setFlash({
        open: true,
        title: 'Količina mora biti ceo broj nula ili veći.',
        ok: false,
      });
      return;
    }
    const pieces = Array.from({ length: requestedQuantity }, (_, index) => {
      const piece = pieceDetails[index] || {};
      return {
        barcode: String(piece.barcode || '').trim(),
        epc: validateEpcInput(piece.epc || '').value,
        locationId: piece.locationId || form.locationId || '',
        zoneId: piece.zoneId || '',
        binId: piece.binId || '',
      };
    });
    const invalidPieceEpc = pieces
      .map((piece) => validateEpcInput(piece.epc || ''))
      .find((result) => result.error);
    if (epcValidation.error) {
      setFlash({ open: true, title: epcValidation.error, ok: false });
      return;
    }
    if (invalidPieceEpc) {
      setFlash({ open: true, title: invalidPieceEpc.error, ok: false });
      return;
    }
    if (gtinValidation.error) {
      setFlash({ open: true, title: gtinValidation.error, ok: false });
      return;
    }
    const brandName = String(form.brand || '').trim();
    if (!options.confirmWarnings) {
      const matches = !product && nameCheckRef.current.name === form.name.trim()
        ? nameCheckRef.current.matches : [];
      const missingBrand = !brandName;
      const missingEyewear = isEyewearDepartment && form.published ? missingEyewearFields(form) : [];
      if (matches.length || missingBrand || missingEyewear.length) {
        setSaveWarning({
          name: form.name.trim(),
          brand: brandName,
          count: matches.length,
          exact: matches.some((match) => match.exact),
          missingBrand,
          missingEyewear,
          options,
        });
        return;
      }
    }
    setSaveWarning(null);
    window.clearTimeout(nameCheckTimerRef.current);
    // saveProduct notifies the parent synchronously. Capture this before any
    // await so a parent re-render with the new (empty) EPC cannot erase the
    // value we still need to unassign.
    const epcBeforeSave = initialEpcRef.current;
    submittingRef.current = true;
    setSaveError('');
    setLoading(true);
    try {
      beginImageQueueSave(uploadQueueScope);
      onSaveStart?.({ name: form.name });
      // Validate price dates before POST/PATCH. This prevents a product from
      // being saved when its accompanying sale is invalid.
      if (pendingPrice?.saleChanged && pendingPrice.amount) {
        const saleStart = pendingPrice.from
          ? new Date(pendingPrice.from)
          : new Date();
        const saleEnd = pendingPrice.until
          ? new Date(pendingPrice.until)
          : null;
        if (
          !saleEnd ||
          Number.isNaN(saleEnd.getTime()) ||
          saleEnd <= saleStart
        ) {
          throw new Error('Kraj akcije mora biti posle početka akcije.');
        }
        if (saleEnd <= new Date()) {
          throw new Error('Kraj akcije ne može biti u prošlosti.');
        }
      }
      const finalSlug = form.slug || generateSlug(form.name);

      // [NOVO] Filtriramo prazne redove pre čuvanja
      const cleanFeatures = visibleProductFeatures(form.features);
      // The Platform accepts catalog attributes only under lowercase
      // snake_case keys. Older products may contain display labels such as
      // "Vodootpornost" or "Water resistance", which would otherwise make
      // every variant PATCH fail before a sale can be saved.
      const catalogAttributes = Object.entries(visibleProductSpecs(form.specs))
        .reduce(
        (attributes, [key, value]) => ({
          ...attributes,
          [catalogAttributeKey(key)]: value,
        }),
        {},
      );

      const payload = {
        ...form,
        ...(savedProductIdRef.current ? { id: savedProductIdRef.current } : {}),
        epc: pieces[0]?.epc || '',
        price: Number(form.price),
        image: form.mainImageUrl || form.images[0]?.url || '',
        slug: finalSlug,
        features: cleanFeatures, // [NOVO] Dodajemo u payload
        seo: cleanSeoPayload(form.seo),
        variants: [
          {
            ...(form.variants?.[0]?.id ? { id: form.variants[0].id } : {}),
            sku: form.sku?.trim() || null,
            barcode: gtinValidation.value || null,
            mpn: form.mpn?.trim() || null,
            // The POS name is independent; blank explicitly clears it.
            name: form.variantName?.trim() || null,
            // null explicitly clears the RFID relation in the variant PATCH.
            epc: pieces[0]?.epc || null,
            ...(!product || regularPriceEditedRef.current
              ? {
                  price: Number(form.price),
                  currentPriceAmount: Math.round(Number(form.price) * 100),
                }
              : {}),
            currency: form.currency || 'RSD',
            gender: form.gender || null,
            attributes: catalogAttributes,
            active: form.active !== false,
            published: form.published === true,
          },
        ],
      };

      payload.variants[0].attributes = {
        ...catalogAttributes,
        ...(pieces.some((piece) => piece.barcode)
          ? { additional_barcodes: JSON.stringify(pieces.map((piece) => piece.barcode)) }
          : {}),
        rfid_piece_placements: JSON.stringify(
          pieces.map(({ locationId, zoneId, binId }) => ({
            ...(locationId ? { locationId } : {}),
            ...(zoneId ? { zoneId } : {}),
            ...(binId ? { binId } : {}),
          })),
        ),
      };

      if (!Object.keys(payload.seo).length) {
        delete payload.seo;
      }

      // Preserve relations from older catalogue responses that contained the
      // display name but not the canonical relation IDs.
      const selectedDepartment = departments.find(
        (department) => department.slug === form.department,
      );
      const selectedBrand = brands.find((brand) => brand.name === form.brand && (!selectedDepartment?.id || brand.departmentId === selectedDepartment.id));
      const selectedCategory = cats.find(
        (category) => category.name === form.category
          && (!selectedDepartment?.id || category.departmentId === selectedDepartment.id)
          && (category.brandId || null) === (selectedBrand?.id || null),
      );
      if (payload.published && !selectedDepartment?.id) {
        throw new Error(
          'Izaberi važeće odeljenje pre objavljivanja proizvoda.',
        );
      }
      // Department is independent from brand. This is essential for products
      // such as batteries that deliberately do not have a brand.
      payload.departmentId = selectedDepartment?.id || null;
      if (selectedBrand?.id) {
        payload.brandId = selectedBrand.id;
      } else payload.brandId = null;
      if (selectedCategory?.id) {
        payload.primaryCategoryId = selectedCategory.id;
      } else payload.primaryCategoryId = null;

      if (!savedProductIdRef.current) delete payload.id;
      else payload.id = savedProductIdRef.current;

      const toPrice = (amount, type, from, until) => ({
        amountMinor: Math.round(Number(amount) * 100), currency: form.currency || 'RSD', priceType: type,
        ...(from ? { validFrom: new Date(from).toISOString() } : {}),
        ...(until ? { validUntil: new Date(until).toISOString() } : {}),
      });
      const completeInput = {
        product: payload, previousEpc: epcBeforeSave,
        stock: { quantity: requestedQuantity, reconcileQuantity: shouldReconcileQuantity, persistPlacement: shouldPersistPlacement,
          pieces: pieces.map(piece => ({ epc: piece.epc || '', locationId: piece.locationId || null, zoneId: piece.zoneId || null, binId: piece.binId || null })) },
        ...(pendingPrice?.saleChanged ? { sale: { replace: true,
          ...(pendingPrice.amount ? { price: toPrice(pendingPrice.amount, pendingPrice.type, pendingPrice.from, pendingPrice.until) } : {}) } } : {}),
        ...(pendingPrice?.costChanged && pendingPrice.costAmount ? { cost: toPrice(pendingPrice.costAmount, 'cost') } : {}),
        media: (form.images || []).map((image, position) => ({ ...image, position })).filter(image => image.mediaId).map(image => ({
          mediaId: image.mediaId, ...(image.linkId ? { linkId: image.linkId } : {}), position: image.position,
          isPrimary: image.position === 0, altText: image.altText || '',
        })),
        removedMediaLinkIds, deletedVariantIds,
        ...(reviewContext && typeof options.reviewNote === 'string' ? { reviewNote: options.reviewNote } : {}),
      };
      const signature = JSON.stringify(completeInput);
      if (completeSaveAttempt.current?.signature !== signature) completeSaveAttempt.current = { signature, requestId: crypto.randomUUID() };
      if (!product && onDraftChange) onDraftChange({ form, pieceDetails, selectedPieceIndex, workTiming: workTiming.meta, savedProductId: savedProductIdRef.current, saveAttempt: completeSaveAttempt.current });
      let completed;
      try {
        completed = await saveCompleteProduct({ ...completeInput, requestId: completeSaveAttempt.current.requestId }, product);
      } catch (error) {
        // Only a missing route permits the legacy flow. A validation or save
        // failure must never launch a second, partially committed operation.
        if (error.status !== 404 || !/Cannot POST.*admin\/catalog\/save/i.test(error.message || '')) throw error;
      }
      let savedProductId;
      if (completed) {
        savedProductId = completed.productId;
        savedProductIdRef.current = savedProductId;
        initialEpcRef.current = epcValidation.value;
        workTiming.attach(savedProductId);
        const savedImages = (completed.images || []).map(image => ({
          mediaId: image.mediaId, linkId: image.id, position: image.position, isPrimary: image.isPrimary,
          url: image.url, thumb: image.url, altText: image.altText || '',
        }));
        setForm(previous => ({ ...previous, images: savedImages }));
        setPendingPrice(null); setDeletedVariantIds([]); setRemovedMediaLinkIds([]);
        pendingUploadIdsRef.current.clear();
      } else {
      savedProductId = await saveProduct(payload);
      savedProductIdRef.current = savedProductId;
      workTiming.attach(savedProductId);
      if (!product && onDraftChange) onDraftChange({ form, pieceDetails, selectedPieceIndex, workTiming: workTiming.meta, savedProductId });
      if (savedProductId && pendingPrice) {
        const savedVariants =
          await adminCatalogApi.listVariants(savedProductId);
        const variantId = savedVariants[0]?.id;

        // An edited sale always replaces the previous one.  Clearing first
        // prevents a stale active/scheduled price from ever competing with the
        // new action price; an empty amount means the user chose "Poništi akciju".
        if (variantId && pendingPrice.saleChanged) {
          await adminCatalogApi.clearVariantSale(variantId);
          if (pendingPrice.amount) {
            await adminCatalogApi.addVariantPrice(variantId, {
              amountMinor: Math.round(Number(pendingPrice.amount) * 100),
              currency: form.currency || 'RSD',
              priceType: pendingPrice.type,
              validFrom: pendingPrice.from
                ? new Date(pendingPrice.from).toISOString()
                : undefined,
              validUntil: pendingPrice.until
                ? new Date(pendingPrice.until).toISOString()
                : null,
            });
          }
        }
        if (variantId && pendingPrice.costChanged && pendingPrice.costAmount) {
          await adminCatalogApi.addVariantPrice(variantId, {
            amountMinor: Math.round(Number(pendingPrice.costAmount) * 100),
            currency: form.currency || 'RSD',
            priceType: 'cost',
          });
        }
        setPendingPrice(null);
      }
      if (savedProductId) {
        const savedVariants =
          await adminCatalogApi.listVariants(savedProductId);
        const primaryVariant = savedVariants[0];
        if (primaryVariant?.id) {
          let taggedItem = null;
          const previousEpc = epcBeforeSave;
          const epcChanged = previousEpc !== epcValidation.value;

          // Removing an EPC from the input used to leave its RFID tag assigned
          // to the product, so the catalog query returned the old EPC again.
          // Do this for both deletion and replacement before assigning a new
          // tag. A tag that was already removed/unassigned is harmless.
          if (previousEpc && epcChanged) {
            try {
              const previousTag = await rfidApi.byEpc(previousEpc);
              await rfidApi.unassignTag(previousTag.id, {
                reason: 'EPC uklonjen ili zamenjen iz admin artikla',
              });
            } catch (error) {
              if (error?.status !== 404 && error?.status !== 409) throw error;
            }
          }

          // An unchanged EPC already belongs to this article. Re-saving its
          // location, price or description must not attempt to create it
          // again; only a new article or an explicitly changed EPC needs tag
          // registration.
          if (epcValidation.value && (!product || epcChanged)) {
            let tag;
            try {
              // A new EPC normally does not exist yet. Creating first avoids a
              // noisy, expected 404 from the lookup endpoint for every new tag.
              tag = await rfidApi.createTag({
                epc: epcValidation.value,
                variantId: primaryVariant.id,
              });
            } catch (error) {
              // The only recoverable case is an EPC already registered in this
              // organization. Reuse it; all other errors must remain visible.
              if (error?.status !== 409) throw error;
              tag = await rfidApi.byEpc(epcValidation.value);
            }
            const primaryPiece = pieces[0] || {};
            if (!tag.inventoryItemId && primaryPiece.locationId) {
              taggedItem = await inventoryApi.createItem({
                variantId: primaryVariant.id,
                locationId: primaryPiece.locationId,
                ...(primaryPiece.zoneId ? { zoneId: primaryPiece.zoneId } : {}),
                ...(primaryPiece.binId ? { binId: primaryPiece.binId } : {}),
                status: 'in_stock',
              });
              await rfidApi.assignTag(tag.id, {
                inventoryItemId: taggedItem.id,
                reason: 'Unos proizvoda iz admin modala',
              });
            }
          }
          // Additional physical pieces get their own tag and precise storage
          // placement.  They share the sellable variant, not the first
          // piece's RFID/inventory record.
          for (const piece of pieces.slice(1)) {
            if (!piece.epc) continue;
            let tag;
            try {
              tag = await rfidApi.createTag({
                epc: piece.epc,
                variantId: primaryVariant.id,
              });
            } catch (error) {
              if (error?.status !== 409) throw error;
              tag = await rfidApi.byEpc(piece.epc);
            }
            if (!tag.inventoryItemId && piece.locationId) {
              const inventoryItem = await inventoryApi.createItem({
                variantId: primaryVariant.id,
                locationId: piece.locationId,
                ...(piece.zoneId ? { zoneId: piece.zoneId } : {}),
                ...(piece.binId ? { binId: piece.binId } : {}),
                status: 'in_stock',
              });
              await rfidApi.assignTag(tag.id, {
                inventoryItemId: inventoryItem.id,
                reason: 'Unos fizičkog komada iz admin modala',
              });
            }
          }
          // Existing articles only change stock after the admin has edited the
          // quantity field.  A regular product save used to turn a missing or
          // stale form value into zero and silently remove stock.
          const primaryPlacement = pieces[0];
          if (
            primaryPlacement?.locationId &&
            (shouldReconcileQuantity || shouldPersistPlacement)
          ) {
            const balances = await inventoryApi.balances(primaryVariant.id);
            const balanceRows = Array.isArray(balances)
              ? balances
              : balances?.items || balances?.data || [];
            const locationBalances = balanceRows.filter(
                (balance) =>
                  balance.locationId === primaryPlacement.locationId ||
                  balance.location_id === primaryPlacement.locationId,
              );
            const currentQuantity = locationBalances
              .reduce(
                (total, balance) =>
                  total +
                  Number(
                    balance.quantity ??
                      balance.quantityOnHand ??
                      balance.quantity_on_hand ??
                      0,
                  ),
                0,
              );
            // Moving a stored article must retain its current count. The form
            // quantity is authoritative only for new products or after the
            // quantity input itself has been edited.
            const targetQuantity = shouldReconcileQuantity
              ? requestedQuantity
              : currentQuantity;
            const quantityDelta = targetQuantity - currentQuantity;
            const selectedZoneId = primaryPlacement.zoneId || null;
            const selectedBinId = primaryPlacement.binId || null;
            if (quantityDelta !== 0) {
              await inventoryApi.adjust({
                variantId: primaryVariant.id,
                locationId: primaryPlacement.locationId,
                zoneId: selectedZoneId,
                binId: selectedBinId,
                quantityDelta,
                sourceType: 'admin_product_quantity_change',
                metadata: {
                  previousQuantity: currentQuantity,
                  requestedQuantity: targetQuantity,
                },
              });
            }
          }
          // Publish a new catalog snapshot after inventory/EPC changes so the
          // RFID desktop app receives the current quantity and tag data.
          if (
            epcChanged ||
            epcValidation.value ||
            (primaryPlacement?.locationId && (shouldReconcileQuantity || shouldPersistPlacement))
          ) {
          await adminCatalogApi.refreshVariant(primaryVariant.id, {
              attributes: payload.variants[0].attributes,
            });
          }
          initialEpcRef.current = epcValidation.value;
        }
      }
      await Promise.all(
        deletedVariantIds.map((variantId) =>
          adminCatalogApi.deleteVariant(variantId),
        ),
      );
      setDeletedVariantIds([]);
      let savedImages = [...(form.images || [])];
      const newlyLinkedMediaIds = new Set();
      const pendingMedia = savedImages.filter(
        (image) => image.mediaId && !image.linkId,
      );
      if (savedProductId && pendingMedia.length) {
        // Persist each successful link immediately. A later failure/retry must
        // reuse it, and closing the modal must never discard an attached asset.
        for (const image of pendingMedia) {
          const position = savedImages.indexOf(image);
          const link = await mediaApi.attachToProduct(savedProductId, image.mediaId, {
            position, isPrimary: position === 0, altText: image.altText || null,
          });
          newlyLinkedMediaIds.add(link.mediaId);
          pendingUploadIdsRef.current.delete(image.mediaId);
          savedImages = savedImages.map((current) => current.mediaId === image.mediaId
            ? { ...current, mediaId: link.mediaId, linkId: link.id, position: link.position, isPrimary: link.isPrimary }
            : current);
          setForm((previous) => ({ ...previous, images: savedImages }));
        }
      }
      if (savedProductId) {
        const retainedLinks = new Set(savedImages.map((image) => image.linkId).filter(Boolean));
        const linksToDetach = removedMediaLinkIds.filter((linkId) => !retainedLinks.has(linkId));
        for (const linkId of linksToDetach) {
          await mediaApi.detachFromProduct(savedProductId, linkId);
        }
        // The first image is always the primary image; the API applies the
        // same order to the product-media links stored next to R2 assets.
        for (const [position, image] of savedImages.entries()) {
          if (!image.linkId) continue;
          const isPrimary = position === 0;
          if (newlyLinkedMediaIds.has(image.mediaId)) {
            continue;
          }
          await mediaApi.updateProductMedia(savedProductId, image.linkId, {
            position,
            isPrimary,
            altText: image.altText || '',
          });
        }
        setForm((previous) => ({ ...previous, images: savedImages }));
        setRemovedMediaLinkIds([]);
      }
      }
      pendingUploadIdsRef.current.clear();
      await commitImageQueue(uploadQueueScope, savedProductId, completed?.images || form.images || [], form.name);
      if (!product) {
        successfullySavedRef.current = true;
        nameCheckRef.current = { name: '', matches: [], unavailable: false };
        setNameCheck({ name: '', matches: [], unavailable: false });
        setNameFocused(false);
        onDraftChange?.(null);
      }
      if (!completed && reviewContext && typeof options.reviewNote === 'string') {
        await workforceApi.reviewProduct(savedProductId, 'changes_requested', options.reviewNote);
      }
      workTiming.finish(savedProductId);
      await onSuccess?.({ created: !product });
      if (onSaveStart) return true;

      setFlash({ open: true, title: options.reviewNote ? 'Sačuvano i vraćeno na doradu!' : 'Uspešno sačuvano!', ok: true });
      setTimeout(() => {
        closeModal();
      }, 500);
      return true;
    } catch (err) {
      cancelImageQueueSave(uploadQueueScope);
      console.error(err);
      setSaveError(err?.message || 'Čuvanje nije uspelo.');
      onSaveError?.(err);
      setFlash({
        open: true,
        title: err?.message || 'Čuvanje nije uspelo.',
        ok: false,
      });
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  // [NOVO] DEDICIRANI HANDLER ZA SVE PROMENE U NIZU SLIKA (Reorder, Delete, Local Upload)
  // Ovo implementira logiku da se Thumbnail/Main URL menja samo ako se promeni index 0.
  // src/pages/Admin/components/AdminProductModal.jsx

  const handleImageChange = (newImages, { cleanedMediaId } = {}) => {
    const previousImages = form.images || [];
    const imageIdentity = (image) => image.mediaId || image.url;
    const nextImageIds = new Set(newImages.map(imageIdentity).filter(Boolean));
    const newUploads = newImages.filter(
      (image) =>
        image.mediaId &&
        !image.linkId &&
        !previousImages.some((previous) => previous.mediaId === image.mediaId),
    );
    newUploads.forEach((image) => pendingUploadIdsRef.current.add(image.mediaId));
    const removed = previousImages.filter((image) => !nextImageIds.has(imageIdentity(image)));
    const removedLinks = removed.map((image) => image.linkId).filter(Boolean);
    if (removedLinks.length) {
      setRemovedMediaLinkIds((current) => [...new Set([...current, ...removedLinks])]);
    }
    const removedUploads = removed.filter(
      (image) => image.mediaId && !image.linkId && (!product || pendingUploadIdsRef.current.has(image.mediaId)),
    );
    if (removedUploads.length) {
      removedUploads.forEach((image) => pendingUploadIdsRef.current.delete(image.mediaId));
      void Promise.all(removedUploads.filter(image => image.mediaId !== cleanedMediaId).map((image) => mediaApi.discardUpload(image.mediaId))).catch(
        (error) => console.error('Brisanje uklonjene slike iz R2 nije uspelo:', error),
      );
    }
    setForm((prev) => {
      // URL prve slike pre i posle promene
      const oldPrimaryUrl = prev.images[0]?.url || '';
      const newPrimaryUrl = newImages[0]?.url || '';

      const isPrimaryImageUnchanged = newPrimaryUrl === oldPrimaryUrl;
      const isListNowEmpty = newImages.length === 0;

      let nextThumbnailUrl = prev.thumbnailUrl;
      let nextMainImageUrl = prev.mainImageUrl;

      if (!isPrimaryImageUnchanged && !isListNowEmpty) {
        // SLUČAJ 1: Slika na indexu 0 se promenila (reorderovana ili zamenjena novim LOKALNIM fajlom).
        // GUBIMO link na posvećeni resize URL, pa resetujemo oba na URL nove prve slike.
        nextMainImageUrl = newPrimaryUrl;
        nextThumbnailUrl = newImages[0]?.thumb || newPrimaryUrl;
      } else if (isListNowEmpty) {
        // SLUČAJ 2: Niz je prazan. Resetujemo sve.
        nextMainImageUrl = '';
        nextThumbnailUrl = '';
      } else {
        // SLUČAJ 3: Slika na indexu 0 je ista (promene na indexima > 0).
        // ZADRŽAVAMO postojeće dedicated URL-ove.
        nextMainImageUrl = prev.mainImageUrl;
        nextThumbnailUrl = prev.thumbnailUrl;
      }

      return {
        ...prev,
        images: newImages,
        mainImageUrl: nextMainImageUrl,
        thumbnailUrl: nextThumbnailUrl,
      };
    });
  };

  const handleRemoteImageSuccess = (res) => {
    // očekujemo da backend pošalje različite URL-ove:
    // thumbnailUrl = 500x500, mainImageUrl = original
    if (res.thumbnailUrl && res.mainImageUrl) {
      setForm((prev) => {
        const currentPrimaryUrl = prev.images?.[0]?.url || null;

        // Ako nema slika, tretiramo kao postavljanje prve (primarne) slike
        if (!currentPrimaryUrl) {
          return {
            ...prev,
            thumbnailUrl: res.thumbnailUrl,
            mainImageUrl: res.mainImageUrl,
          };
        }

        // Ako se backend-ov mainImageUrl poklapa sa URL-om slike na indexu 0,
        // znači da upravo ta slika jeste primarna → sme da se override-uje.
        if (currentPrimaryUrl === res.mainImageUrl) {
          return {
            ...prev,
            thumbnailUrl: res.thumbnailUrl,
            mainImageUrl: res.mainImageUrl,
          };
        }

        // U svim ostalim slučajevima (dodavanje slika na index > 0) NE diramo primarne URL-ove
        return prev;
      });
    }
  };

  // Filteri
  const filteredBrands = useMemo(() => {
    const departmentId = departments.find(
      (department) => department.slug === form.department,
    )?.id;
    return departmentId
      ? brands.filter((brand) => brand.departmentId === departmentId)
      : brands;
  }, [brands, departments, form.department]);

  const brandOptions = [
    { value: '', label: 'Bez brenda' },
    ...filteredBrands.map((b) => ({
      value: b.name,
      label: b.name,
      id: b.id,
    })),
  ];

  const filteredCats = useMemo(() => {
    const departmentId = departments.find(
      (department) => department.slug === form.department,
    )?.id;
    const selectedBrand = brands.find((brand) => brand.name === form.brand && (!departmentId || brand.departmentId === departmentId));
    return cats.filter((category) => {
      if (departmentId && category.departmentId !== departmentId) return false;
      return selectedBrand?.id
        ? category.brandId === selectedBrand.id
        : !category.brandId;
    });
  }, [cats, brands, departments, form.brand, form.department]);

  const catOptions = filteredCats.map((c) => ({
    value: c.name,
    label: c.name,
    id: c.id,
  }));

  const departmentOptions = useMemo(() => {
    if (departments.length) {
      return departments
        .filter((department) => department.slug)
        .map((department) => ({
          value: department.slug,
          label: department.slug === 'naocare' ? 'Naočare za sunce' : department.name,
        }));
    }
    return [
      { value: 'satovi', label: 'Satovi' },
      { value: 'daljinski', label: 'Daljinski' },
      { value: 'baterije', label: 'Baterije' },
      { value: 'naocare', label: 'Naočare za sunce' },
    ];
  }, [departments]);

  const genderOptions = [
    ...(isEyewearDepartment ? [{ value: '', label: 'Nije izabrano' }, { value: 'UNISEX', label: 'Unisex' }] : [{ value: '', label: 'Unisex' }]),
    { value: 'MUŠKI', label: 'Muški' },
    { value: 'ŽENSKI', label: 'Ženski' },
    ...(isWatchDepartment ? [{ value: 'Dečiji', label: 'Dečiji' }] : []),
  ];

  const fallbackSeoTitle = `${form.brand || ''} ${form.name || ''}`.trim();
  const effectiveSeoTitle =
    (form.seo?.metaTitle || '').trim() || fallbackSeoTitle;
  const effectiveSeoDescription = productSeoDescription(form);
  const googlePreviewUrl = `dajashop.rs/product/${form.slug || generateSlug(form.name) || 'proizvod'}`;
  const renderedSeoTitle = effectiveSeoTitle
    ? `${effectiveSeoTitle} | DajaShop`
    : 'DajaShop';
  const titleLen = renderedSeoTitle.length;
  const descLen = effectiveSeoDescription.length;
  const normalizedSeoTitle = renderedSeoTitle.trim().toLocaleLowerCase('sr-RS');
  const normalizedSeoDescription = effectiveSeoDescription.trim().toLocaleLowerCase('sr-RS');
  const hasMissingImageAlt = (form.images || []).some((image) => {
    if (typeof image === 'string') return true;
    return !String(image?.altText || image?.alt_text || '').trim();
  });
  // Normalize the catalog once, instead of scanning it on every keystroke.
  const seoIndex = useMemo(() => {
    const titles = new Set();
    const descriptions = new Set();
    for (const peer of seoPeers) {
      if (!peer?.id || peer.id === product?.id) continue;
      titles.add(`${peer.seo?.metaTitle || `${peer.brand || ''} ${peer.name || ''}`.trim()} | DajaShop`
        .trim().toLocaleLowerCase('sr-RS'));
      descriptions.add((peer.seo?.metaDescription || peer.description || '')
        .trim().toLocaleLowerCase('sr-RS'));
    }
    return { titles, descriptions };
  }, [seoPeers, product?.id]);
  const hasDuplicateSeo =
    (normalizedSeoTitle.length > 0 && seoIndex.titles.has(normalizedSeoTitle)) ||
    (normalizedSeoDescription.length > 0 && seoIndex.descriptions.has(normalizedSeoDescription));
  const seoChecks = [
    {
      label: titleLen >= 30 && titleLen <= 60 ? 'Naslov je odgovarajuće dužine' : 'Naslov treba ciljati na 30–60 znakova',
      ok: titleLen >= 30 && titleLen <= 60,
    },
    {
      label: descLen >= 70 && descLen <= 160 ? 'Opis je odgovarajuće dužine' : 'Opis treba ciljati na 70–160 znakova',
      ok: descLen >= 70 && descLen <= 160,
    },
    {
      label: form.images?.length ? 'Glavna slika je dodata' : 'Dodajte glavnu sliku proizvoda',
      ok: Boolean(form.images?.length),
    },
    {
      label: form.images?.length
        ? hasMissingImageAlt
          ? 'Dodajte alt tekst svakoj slici iz galerije'
          : 'Sve slike imaju alt tekst'
        : 'Dodajte sliku da biste uneli alt tekst',
      ok: Boolean(form.images?.length) && !hasMissingImageAlt,
    },
    {
      label:
        ogImageSize?.width >= 1200
          ? `OG slika ima preporučenu širinu (${ogImageSize.width}px)`
          : ogImageSize?.width === 0
            ? 'OG slika ne može da se učita'
            : 'Za OG sliku preporučena je širina od najmanje 1200px',
      ok: Boolean(ogImageSize?.width >= 1200),
    },
    {
      label: gtinValidation.value || !form.barcode ? 'GTIN/EAN je validan' : 'GTIN/EAN nije validan',
      ok: Boolean(gtinValidation.value || !form.barcode),
    },
    {
      label: hasDuplicateSeo ? 'Naslov ili opis se ponavlja na drugom artiklu' : 'Naslov i opis nisu duplikat u katalogu',
      ok: !hasDuplicateSeo,
    },
  ];

  return createPortal(
    <div style={{ zIndex: 3000 + stackOrder, display: loading && onSaveStart ? 'none' : undefined }} className="fixed inset-0 flex items-center justify-center p-4 bg-black/40">
      <FlashModal
        {...flash}
        onClose={() => setFlash({ ...flash, open: false })}
      />

      {/* --- IMAGE GALLERY MODAL --- */}
      {galleryIndex !== null && (
        <ImageGalleryModal
          images={form.images}
          containThumbnails={isEyewearDepartment}
          initialIndex={galleryIndex}
          onClose={() => setGalleryIndex(null)}
        />
      )}

      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        onPointerDownCapture={workTiming.interact}
        onKeyDownCapture={workTiming.interact}
        onChangeCapture={workTiming.interact}
        onScrollCapture={workTiming.interact}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.96 }}
        data-lenis-prevent
        className="w-full max-w-5xl bg-[#f5f5f7] border border-white rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-8 py-5 border-b border-neutral-200/60 bg-white flex justify-between items-center sticky top-0 z-10">
          <div>
            <h2 className="text-2xl font-extrabold text-neutral-900 tracking-tight">
              {product ? 'Izmena proizvoda' : 'Novi proizvod'}
            </h2>
            <p className="text-sm text-neutral-500">
              Popuni detalje i upravljaj inventarom.
            </p>
          </div>
          <button
            disabled={addingSpec}
            onClick={closeModal}
            className="p-2 hover:bg-neutral-100 rounded-full text-neutral-500 hover:text-neutral-900 transition"
          >
            <X size={24} />
          </button>
        </div>

        <div
          className="flex-1 overflow-y-auto custom-scrollbar p-8"
          data-lenis-prevent
        >
          {saveError && <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{saveError}</div>}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-8 flex flex-col gap-6">
              {reviewContext && <WorkforceReviewNotes product={reviewContext.product} onReturn={note => handleSubmit({ reviewNote: note })} disabled={loading || imageBusy || !mediaReady || addingSpec} />}
              <div className="bg-white p-5 rounded-xl shadow-none border border-neutral-200 grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4 [&_label>span:first-child]:mb-1 [&_label>span:first-child]:block [&_label>span:first-child]:text-xs [&_label>span:first-child]:font-bold [&_label>span:first-child]:uppercase [&_label>span:first-child]:tracking-wider [&_label>span:first-child]:text-neutral-500 [&_input]:bg-neutral-50 [&_input]:border-neutral-200 [&_input]:!rounded-xl [&_input]:px-4 [&_input]:py-3 [&_input]:text-sm">
                <div
                  className="relative z-20"
                  onFocus={() => setNameFocused(true)}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setNameFocused(false);
                  }}
                >
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                      Naziv <b className="text-emerald-700">*</b>
                    </span>
                    <input
                      ref={nameInputRef}
                      value={form.name}
                      onChange={(e) => handleChange('name', e.target.value)}
                      onBlur={(e) => {
                        window.clearTimeout(nameCheckTimerRef.current);
                        checkProductName(e.target.value);
                      }}
                      className={`w-full border rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 transition-all font-medium ${hasExactNameMatch ? '!bg-red-50 !border-red-400 focus:ring-red-200' : 'bg-neutral-50 border-neutral-200 focus:ring-neutral-200 focus:border-neutral-400'}`}
                      placeholder="Unesi naziv proizvoda..."
                    />
                  </label>
                  {!product && nameFocused && form.name.trim().length >= 4 && (
                    <div className={`absolute left-0 right-0 top-full z-50 mt-2 max-h-72 overflow-y-auto rounded-xl border p-3 text-xs shadow-xl ${hasExactNameMatch ? 'border-red-300 bg-red-100 shadow-red-900/15' : 'border-neutral-200 bg-white shadow-neutral-900/15'}`} role="status" aria-live="polite">
                      {nameCheck.unavailable && catalogError ? (
                        <p className="font-semibold text-red-700">Provera duplikata trenutno nije dostupna.</p>
                      ) : nameCheck.unavailable || nameCheck.name !== form.name.trim() ? (
                        <p className="text-neutral-600">Tražim postojeće artikle sa sličnim nazivom...</p>
                      ) : similarProducts.length ? (
                        <>
                          <p className={`mb-2 font-bold ${hasExactNameMatch ? 'text-red-800' : 'text-amber-800'}`}>
                            {hasExactNameMatch
                              ? 'Isti naziv već postoji — proveri pre dodavanja'
                              : similarProducts.some((match) => match.sameModel)
                              ? 'Mogući duplikat — proveri pre dodavanja'
                              : 'Pronađeni su slični artikli'}
                          </p>
                          <ul className="space-y-2">
                            {similarProducts.map(({ product: existing, exact, sameModel }) => (
                              <li key={existing.id} className="flex items-start justify-between gap-2 border-t border-neutral-200 pt-2">
                                <div className="min-w-0">
                                  <span className="block font-semibold text-neutral-800">{existing.name}</span>
                                  <span className="text-neutral-500">
                                    {exact ? 'Isti naziv' : sameModel ? 'Ista šifra/model' : 'Sličan naziv'}
                                    {existing.sku ? ` · SKU: ${existing.sku}` : ''}
                                  </span>
                                </div>
                                {existing.slug && existing.active !== false && existing.published !== false && (
                                  <a href={`/product/${encodeURIComponent(existing.slug)}`} target="_blank" rel="noopener noreferrer" className="shrink-0 font-semibold text-blue-700 underline">
                                    Otvori
                                  </a>
                                )}
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : (
                        <p className="font-semibold text-emerald-700">Nema sličnih artikala u učitanom katalogu.</p>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                      Naziv u kasi (opciono)
                    </span>
                    <input
                      value={form.variantName || ''}
                      inputMode="numeric"
                      onChange={(e) => handleChange('variantName', e.target.value)}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200 focus:border-neutral-400 transition-all font-medium"
                      placeholder="Unesite poseban naziv za kasu"
                    />
                  </label>
                </div>
                <div className="order-3">
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                      Šifra proizvoda (opciono)
                    </span>
                    <input
                      value={form.sku || ''}
                      inputMode="numeric"
                      onChange={(e) => handleChange('sku', e.target.value)}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-2 text-sm text-neutral-600 font-mono outline-none focus:ring-2 focus:ring-neutral-200"
                      placeholder="npr. ECB-900DB-1BER"
                    />
                  </label>
                </div>
                <div className="order-5">
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                      GTIN / EAN proizvoda
                    </span>
                    <input
                      value={form.barcode || ''}
                      onChange={(e) => handleChange('barcode', e.target.value)}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3"
                      placeholder="8, 12, 13 ili 14 cifara"
                    />
                  </label>
                </div>
                <div
                  className="relative order-4 z-10"
                  onFocus={() => { setPriceFocused(true); void loadExchangeRate(); }}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setPriceFocused(false);
                  }}
                >
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                      Cena (RSD) <b className="text-emerald-700">*</b>
                    </span>
                    <input
                      type="number"
                      value={form.price}
                      onChange={(e) => {
                        regularPriceEditedRef.current = true;
                        handleChange('price', e.target.value);
                      }}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 font-mono outline-none focus:ring-2 focus:ring-neutral-200 transition-all"
                      placeholder="0"
                    />
                  </label>
                  {priceFocused && <div className="absolute left-0 right-0 top-full z-50 mt-2 rounded-xl border border-neutral-200 bg-white p-3 text-xs text-neutral-700 shadow-xl">
                    <span className="font-semibold">Redovne cene kod dobavljača:</span>{' '}
                    {(isWatchDepartment ? [
                      ['Ekka', 'ekka', product?.supplierPriceAmount, product?.supplierPriceCurrency],
                      ['Bultime', 'bultime', product?.bultimePriceAmount, product?.bultimePriceCurrency],
                      ['Timezone', 'timezone', product?.timezonePriceAmount, product?.timezonePriceCurrency],
                      ['Stilius', 'qandq', product?.qandqPriceAmount, product?.qandqPriceCurrency],
                    ] : isLinkelDepartment ? [
                      ['Linkel', 'linkel', product?.linkelPriceAmount, product?.linkelPriceCurrency],
                    ] : isEyewearDepartment ? [
                      ['Milano Group', 'milano', product?.milanoPriceAmount, product?.milanoPriceCurrency],
                    ] : []).map(([label, provider, savedAmount, savedCurrency]) => {
                      const studio = isStudioProvider(provider);
                      const preview = studio ? studioPreview(provider) : supplierPreviews[provider];
                      const usePreview = studio || preview?.status === 'available';
                      const amount = usePreview ? preview?.priceAmount : savedAmount;
                      const currency = usePreview ? preview?.priceCurrency : savedCurrency;
                      let display = '—';
                      if (amount !== null && amount !== undefined) {
                        const numeric = Number(amount);
                        const code = String(currency || 'RSD').toUpperCase();
                        if (code === 'EUR' && eurRsdRate) {
                          display = `${(numeric * eurRsdRate).toLocaleString('sr-RS', { maximumFractionDigits: 2 })} RSD · ${numeric.toLocaleString('sr-RS', { maximumFractionDigits: 2 })} EUR`;
                        } else if (code === 'RSD' && eurRsdRate) {
                          display = `${numeric.toLocaleString('sr-RS', { maximumFractionDigits: 2 })} RSD · ${(numeric / eurRsdRate).toLocaleString('sr-RS', { maximumFractionDigits: 2 })} EUR`;
                        } else {
                          display = `${numeric.toLocaleString('sr-RS', { maximumFractionDigits: 2 })} ${code}`;
                        }
                      }
                      return <span key={provider} className="mt-1 block">
                        {label}: {display}
                      </span>;
                    })}
                    <span className="mt-1 block text-neutral-400">Prikaz: RSD i EUR po trenutnom srednjem kursu NBS. Ne menja prodajnu cenu.</span>
                    {!eurRsdRate && <span className="mt-1 block text-neutral-500">Učitavam kurs…</span>}
                  </div>}
                </div>
                <div className="order-7">
                  <RichDescription value={form.description || ''} onChange={(value) => handleChange('description', value)} maxLength={4000} />
                </div>
                {isWatchDepartment && <div className="order-8 md:col-span-2">
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">Ekka link (interno)</span>
                    <input
                      type="url"
                      value={form.supplierUrl || ''}
                      onChange={(event) => handleChange('supplierUrl', event.target.value)}
                      onBlur={(event) => previewSupplier('ekka', event.target.value)}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200"
                      placeholder="https://ekka.rs/11711-casio-a700wg-9a.html"
                    />
                    <SupplierStockPreview result={supplierPreviews.ekka} showPrice />
                  </label>
                </div>}
                {isLinkelDepartment && <div className="order-8 md:col-span-2">
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">Linkel link (interno)</span>
                    <input
                      type="url"
                      value={form.linkelUrl || ''}
                      onChange={(event) => handleChange('linkelUrl', event.target.value)}
                      onBlur={(event) => previewSupplier('linkel', event.target.value)}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200"
                      placeholder="https://www.linkel.rs/sr/..."
                    />
                    <SupplierStockPreview result={studioPreview('linkel')} />
                  </label>
                </div>}
                {isWatchDepartment && <div className="order-8 md:col-span-2">
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">Bultime link (interno)</span>
                    <input
                      type="url"
                      value={form.bultimeUrl || ''}
                      onChange={(event) => handleChange('bultimeUrl', event.target.value)}
                      onBlur={(event) => previewSupplier('bultime', event.target.value)}
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200"
                      placeholder="https://bultime.bg/index.php?route=product/product&product_id=..."
                    />
                    <SupplierStockPreview result={supplierPreviews.bultime} />
                  </label>
                </div>}
                {[
                  ...(isEyewearDepartment ? [['milano', 'Milano Group', 'https://milanogroup.eu/shop/...']] : []),
                  ...(isWatchDepartment ? [['timezone', 'Timezone', 'https://timezone-bg.com/product/...'], ['qandq', 'Stilius', 'https://stiliusltd.com/product.php?id=19894']] : []),
                ].map(([provider, label, placeholder]) => {
                  const result = isStudioProvider(provider) ? studioPreview(provider) : supplierPreviews[provider];
                  return <div key={provider} className="order-8 md:col-span-2">
                    <label className="block">
                      <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">{label} link (interno)</span>
                      <input type="url" value={form[`${provider}Url`] || ''}
                        onChange={(event) => handleChange(`${provider}Url`, event.target.value)}
                        onBlur={(event) => previewSupplier(provider, event.target.value)}
                        className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200"
                        placeholder={placeholder} />
                      <SupplierStockPreview result={result} showPrice />
                    </label>
                  </div>;
                })}
              </div>

              <div className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-100 grid grid-cols-1 md:grid-cols-3 gap-6">
                <CustomSelect
                  label="Odeljenje"
                  value={form.department}
                  options={departmentOptions}
                  onChange={(v) => handleChange('department', v)}
                />
                <CustomSelect
                  label="Brend"
                  value={form.brand}
                  options={brandOptions}
                  onChange={(v) => handleChange('brand', v)}
                  placeholder={
                    brandOptions.length === 1
                      ? 'Nema brendova'
                      : 'Izaberi brend (opciono)'
                  }
                />
                <CustomSelect
                  label="Kolekcija"
                  value={form.category}
                  options={catOptions}
                  onChange={(v) => handleChange('category', v)}
                  placeholder={
                    catOptions.length === 0
                      ? form.brand
                        ? isEyewearDepartment ? 'Bez kolekcije — opciono' : 'Nema kolekcija za ovaj brend'
                        : 'Nema opštih kolekcija'
                      : 'Izaberi kolekciju (opciono)'
                  }
                  disabled={catOptions.length === 0}
                />
                <CustomSelect
                  label="Pol"
                  value={form.gender}
                  options={genderOptions}
                  onChange={(v) => handleChange('gender', v)}
                />
                <CustomSelect
                  label="Glavna lokacija"
                  value={form.locationId || ''}
                  options={locations.map((location) => ({
                    value: location.id,
                    label: location.name || location.code,
                  }))}
                  onChange={(value) => handleChange('locationId', value)}
                  placeholder="Nije raspoređeno"
                />
                <label className="block">
                  <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                    Količina
                  </span>
                  <div className="flex h-11 overflow-hidden rounded-xl border border-neutral-200 bg-white">
                    <button
                      type="button"
                      aria-label="Smanji količinu"
                      onClick={() =>
                        handleQuantityChange(
                          Math.max(1, (Number(form.quantity) || 1) - 1),
                        )
                      }
                      disabled={(Number(form.quantity) || 1) <= 1}
                      className="w-10 shrink-0 border-r border-neutral-200 text-lg text-neutral-400 transition-colors hover:bg-neutral-50 hover:text-neutral-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min="1"
                      value={form.quantity || ''}
                      onChange={(e) => handleQuantityChange(e.target.value)}
                      placeholder="1"
                      className="min-w-0 flex-1 appearance-none border-0 bg-transparent px-2 text-center text-sm font-medium text-neutral-900 outline-none"
                    />
                    <button
                      type="button"
                      aria-label="Povećaj količinu"
                      onClick={() =>
                        handleQuantityChange((Number(form.quantity) || 1) + 1)
                      }
                      className="w-10 shrink-0 border-l border-neutral-200 text-lg text-neutral-400 transition-colors hover:bg-neutral-50 hover:text-neutral-700"
                    >
                      +
                    </button>
                  </div>
                </label>
              </div>

              <div className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-100">
                <div className="mb-4">
                  <h3 className="text-sm font-bold text-neutral-900 uppercase tracking-wider">
                    RFID podaci po komadima
                  </h3>
                  <p className="text-xs text-neutral-500 mt-1">
                    Za svaki komad odredite barkod, EPC i njegovu lokaciju u skladištu.
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-[112px_minmax(0,1fr)] gap-4">
                  <nav
                    className="flex flex-row gap-2 md:h-[228px] md:flex-col md:overflow-y-auto md:pr-1 custom-scrollbar"
                    aria-label="Fizički komadi"
                  >
                    {pieceDetails.map((_, index) => (
                      <button
                        key={index}
                        type="button"
                        onClick={() => setSelectedPieceIndex(index)}
                        className={`rounded-xl border px-3 py-3 text-left text-xs font-bold transition-colors ${
                          selectedPieceIndex === index
                            ? 'border-emerald-700 bg-emerald-50 text-neutral-900'
                            : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
                        }`}
                      >
                        Komad {index + 1}
                      </button>
                    ))}
                  </nav>
                  <div className="grid grid-cols-1 gap-3">
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                      Barkod komada {selectedPieceIndex + 1} (opciono)
                    </span>
                    <input
                      value={selectedPiece.barcode || ''}
                      onChange={(event) => updatePiece(selectedPieceIndex, 'barcode', event.target.value)}
                      placeholder="Skenirajte ili unesite barkod"
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-sm"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                      RFID EPC komada {selectedPieceIndex + 1}
                    </span>
                    <input
                      value={selectedPiece.epc || ''}
                      onChange={(event) => updatePiece(selectedPieceIndex, 'epc', event.target.value)}
                      onBlur={() => {
                        const normalized = validateEpcInput(selectedPiece.epc || '');
                        if (!normalized.error && normalized.value) {
                          updatePiece(selectedPieceIndex, 'epc', normalized.value);
                        }
                      }}
                      placeholder="Unesite RFID EPC"
                      className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 font-mono text-sm"
                    />
                  </label>
                  <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {readerStations.length > 1 ? <select value={readerStationId} disabled={Boolean(scanSession || findSession)} onChange={(event) => setReaderStationId(event.target.value)} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm"><option value="">Izaberite G2 čitač</option>{readerStations.map((station) => <option key={station.id} value={station.id}>{station.name}</option>)}</select> : <span className="text-xs font-semibold text-emerald-800">{readerStations[0]?.name || 'Nema online G2 čitača'}</span>}
                      {!scanSession ? <button type="button" disabled={waitingForReaderRelease || Boolean(findSession)} onClick={() => void startReaderSession()} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-60">{waitingForReaderRelease ? 'Čekam G2…' : 'Očitaj sa G2'}</button> : <button type="button" onClick={() => void cancelReaderSession()} className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-bold text-emerald-800">Nova sesija / promeni čitač</button>}
                      {!findSession ? <button type="button" disabled={waitingForReaderRelease || Boolean(scanSession) || !selectedPiece.epc} onClick={() => void startFindSession()} className="rounded-lg border border-emerald-700 px-3 py-2 text-sm font-bold text-emerald-800 disabled:opacity-50">Pronađi</button> : <button type="button" onClick={() => void cancelFindSession()} className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-bold text-white">Zaustavi traženje {findSignal ? `${findSignal}%` : ''}</button>}
                    </div>
                    {scanNotice ? <p className="mt-2 text-xs text-emerald-900" role="status">{scanNotice}</p> : null}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <CustomSelect
                      label="Lokacija"
                      value={selectedPieceLocationId}
                      options={locations.map((location) => ({
                        value: location.id,
                        label: location.name || location.code,
                      }))}
                      onChange={(value) => updatePiece(selectedPieceIndex, 'locationId', value)}
                      placeholder="Nije raspoređeno"
                    />
                    <CustomSelect
                      label="Zona"
                      value={selectedPiece.zoneId || ''}
                      options={selectedPieceZones.map((zone) => ({
                        value: zone.id,
                        label: zone.name || zone.code,
                      }))}
                      onChange={(value) => updatePiece(selectedPieceIndex, 'zoneId', value)}
                      placeholder={selectedPieceLocationId ? 'Bez zone' : 'Prvo izaberite lokaciju'}
                      disabled={!selectedPieceLocationId || selectedPieceZones.length === 0}
                    />
                    <CustomSelect
                      label="Polica / bin"
                      value={selectedPiece.binId || ''}
                      options={selectedPieceBins.map((bin) => ({
                        value: bin.id,
                        label: bin.name || bin.code,
                      }))}
                      onChange={(value) => updatePiece(selectedPieceIndex, 'binId', value)}
                      placeholder={selectedPiece.zoneId ? 'Bez određene police' : 'Prvo izaberite zonu'}
                      disabled={!selectedPiece.zoneId || selectedPieceBins.length === 0}
                    />
                  </div>
                  </div>
                </div>
              </div>


            </div>

            <div className="lg:col-span-4 space-y-6">

              <div id="product-image-manager" className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-100">
                {/* PROSLEĐUJEMO onImageClick */}
                <ImageManager
                  department={form.department}
                  disabled={loading}
                  galleryReady={mediaReady}
                  onBusyChange={setImageBusy}
                  images={form.images}
                  onChange={handleImageChange} // KORISTIMO DEDICIRANI HANDLER
                  onImageClick={(index) => setGalleryIndex(index)} // OTVARA GALERIJU
                  productSlug={form.slug} // <--- Dodato
                  productName={form.name} // <--- Dodato
                  onRemoteUploadSuccess={handleRemoteImageSuccess}
                  uploadQueueScope={uploadQueueScope}
                />
                <div className="mt-4 p-3 bg-blue-50 text-blue-700 text-xs rounded-lg border border-blue-100">
                  <p className="flex gap-2 items-start">
                    <span className="text-lg">💡</span>
                    <span>
                      Klikni na sliku za pregled. Prva slika je glavna.
                    </span>
                  </p>
                </div>
              </div>
              <ProductOperationsPanel
                productId={product?.id}
                variants={form.variants || []}
                basePrice={form.price}
                onBasePriceChange={(value) => {
                  regularPriceEditedRef.current = true;
                  handleChange('price', value);
                }}
                onPendingPrice={setPendingPrice}
              />
              <div className="bg-white p-5 rounded-2xl border border-neutral-100">
                <h3 className="font-bold text-neutral-900">3D model</h3>
                <p className="text-xs text-neutral-500 mt-1 mb-4">
                  Dodajte GLB model za prikaz proizvoda.
                </p>
                <label className="block">
                  <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                    URL 3D modela (.glb)
                  </span>
                  <input
                    value={form.model3DUrl}
                    onChange={(event) => handleChange('model3DUrl', event.target.value)}
                    className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-sm text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200"
                    placeholder="/models/moj-artikal.glb"
                  />
                </label>
              </div>
            </div>
            <div className="lg:col-span-12 se-specification-row">
              {isEyewearDepartment && <div className="lg:col-span-2 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-sm"><strong>Naočare za sunce</strong><p>Oblik izaberi u specifikacijama; kolekcija je opciona. Zaštitu, materijal sočiva i kategoriju filtera unesi samo prema potvrđenim podacima.</p>{eyewearModel(form.name) && <p>Osnovni model: <strong>{eyewearModel(form.name)}</strong> — druge oznake boja istog modela i brenda grupišu se automatski.</p>}</div>}
              <div id="web-specification-fields">
                <MemoizedSpecificationEditor
                  showPreview={false}
                  eyewear={isEyewearDepartment}
                  remote={form.department === 'daljinski'}
                  battery={form.department === 'baterije'}
                  api={specificationEditorApi}
                  departmentId={departments.find(d => d.slug === form.department)?.id || ''}
                  brand={form.brand || ''}
                  values={form.specs || {}}
                  onChange={changeSpecifications}
                  onEditorData={captureSpecificationData}
                  online={specOnline}
                  disabled={loading}
                  onBusyChange={changeSpecificationBusy}
                  images={specificationImages}
                  onPreview={setGalleryIndex}
                  onAddImage={scrollToImages}
                />
              </div>
              <div className="se-specification-preview-column">
                <SpecificationPreview
                  eyewear={isEyewearDepartment}
                  remote={form.department === 'daljinski'}
                  battery={form.department === 'baterije'}
                  images={(form.images || []).map(image => image.url).filter(Boolean)}
                  onPreview={setGalleryIndex}
                  onAddImage={() => document.getElementById('product-image-manager')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                  disabled={loading || !specOnline}
                />
              </div>
            </div>
            <div className="lg:col-span-8 flex flex-col gap-6">


              {isLegacyVariantPanelOpen && (
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-100">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-sm font-bold text-neutral-900 uppercase tracking-wider">
                        SKU i prodajni podaci
                      </h3>
                      <p className="text-xs text-neutral-500 mt-1">
                        SKU, cena, pol i status se čuvaju zasebno za svaku
                        varijantu.
                      </p>
                    </div>
                  </div>
                  <div className="md:col-span-3 flex gap-6 text-sm">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={form.active !== false}
                        onChange={(e) =>
                          handleChange('active', e.target.checked)
                        }
                      />{' '}
                      Aktivan proizvod
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={form.published === true}
                        onChange={(e) =>
                          handleChange('published', e.target.checked)
                        }
                      />{' '}
                      Objavi proizvod
                    </label>
                  </div>
                  {(form.variants || []).length === 0 && (
                    <p className="text-sm text-neutral-400">
                      Nema dodatnih varijanti. Cena iznad ostaje glavna
                      varijanta proizvoda.
                    </p>
                  )}
                  <div className="space-y-3">
                    {[form.variants?.[0] || {}].map((variant, index) => (
                      <div
                        key={variant.id || index}
                        className="grid grid-cols-1 md:grid-cols-5 gap-3 p-3 bg-neutral-50 border border-neutral-100 rounded-xl"
                      >
                        <input
                          value={form.sku || ''}
                          onChange={(e) => handleChange('sku', e.target.value)}
                          placeholder="SKU"
                          className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                        />
                        <input
                          value={variant.name || ''}
                          onChange={(e) =>
                            updateVariant(index, 'name', e.target.value)
                          }
                          placeholder="Naziv varijante"
                          className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                        />
                        <input
                          value={form.barcode || ''}
                          onChange={(e) =>
                            handleChange('barcode', e.target.value)
                          }
                          placeholder="GTIN / EAN"
                          className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                        />
                        <input
                          value={form.mpn || ''}
                          onChange={(e) => handleChange('mpn', e.target.value)}
                          placeholder="MPN / broj modela"
                          className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                        />
                        <input
                          type="number"
                          value={variant.price ?? ''}
                          onChange={(e) =>
                            updateVariant(index, 'price', e.target.value)
                          }
                          placeholder="Cena RSD"
                          className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                        />
                        <input
                          value={form.currency || 'RSD'}
                          onChange={(e) =>
                            handleChange(
                              'currency',
                              e.target.value.toUpperCase(),
                            )
                          }
                          placeholder="Valuta"
                          maxLength={3}
                          className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                        />
                        <select
                          value={variant.gender || ''}
                          onChange={(e) =>
                            updateVariant(index, 'gender', e.target.value)
                          }
                          className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                        >
                          {genderOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            <label className="text-xs flex items-center gap-1">
                              <input
                                type="checkbox"
                                checked={variant.active !== false}
                                onChange={(e) =>
                                  updateVariant(
                                    index,
                                    'active',
                                    e.target.checked,
                                  )
                                }
                              />{' '}
                              Aktivna
                            </label>
                            <label className="text-xs flex items-center gap-1">
                              <input
                                type="checkbox"
                                checked={variant.published !== false}
                                onChange={(e) =>
                                  updateVariant(
                                    index,
                                    'published',
                                    e.target.checked,
                                  )
                                }
                              />{' '}
                              Objavljena
                            </label>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {isLegacyVariantPanelOpen && (
                <ProductOperationsPanel
                  productId={product?.id}
                  variants={form.variants || []}
                />
              )}

              <div className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-100 order-last">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 uppercase tracking-wider">
                      SEO / Meta Tagovi
                    </h3>
                    <p className="text-xs text-neutral-500 mt-1">
                      Ova polja su opciona. Ako ostavite prazno, automatski će
                      se koristiti naziv i opis proizvoda.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSeoOpen((prev) => !prev)}
                    className="text-xs font-bold text-neutral-700 bg-neutral-100 px-3 py-2 rounded-lg hover:bg-neutral-200 transition-colors"
                  >
                    {isSeoOpen ? 'Sakrij sekciju' : 'Prikaži sekciju'}
                  </button>
                </div>

                {isSeoOpen && (
                  <div className="space-y-5">
                    <label className="block">
                      <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                        URL slug
                      </span>
                      <input
                        value={form.slug || generateSlug(form.name)}
                        onChange={(e) => handleChange('slug', e.target.value)}
                        className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-sm font-mono"
                        placeholder="automatski iz naziva"
                      />
                      <span className="text-[10px] text-neutral-400 ml-1">
                        Postojeći link se ne menja pri promeni naziva. Ako ga
                        promenite, stari link ostaje trajno preusmeren na novi.
                      </span>
                    </label>
                    {product && (
                      <button
                        type="button"
                        onClick={() => {
                          slugManuallyEditedRef.current = true;
                          setForm((prev) => ({
                            ...prev,
                            slug: generateSlug(prev.name),
                          }));
                        }}
                        className="text-xs font-bold text-blue-700 hover:text-blue-900"
                      >
                        Generiši novi link iz naziva
                      </button>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <label className="block">
                        <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                          Stanje artikla
                        </span>
                        <select
                          value={form.itemCondition || 'new'}
                          onChange={(e) => handleChange('itemCondition', e.target.value)}
                          className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-sm"
                        >
                          <option value="new">Novo</option>
                          <option value="used">Polovno</option>
                          <option value="refurbished">Obnovljeno</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                          MPN / broj modela
                        </span>
                        <input
                          value={form.mpn || ''}
                          onChange={(e) => handleChange('mpn', e.target.value)}
                          placeholder="Proizvođački broj modela"
                          className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-sm"
                        />
                      </label>
                      <label className="block md:col-span-2">
                        <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                          SEO Naslov
                        </span>
                        <input
                          value={form.seo?.metaTitle || ''}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              seo: { ...prev.seo, metaTitle: e.target.value },
                            }))
                          }
                          className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200"
                          placeholder="Automatski iz brenda i naziva"
                        />
                        <div className="text-[11px] text-neutral-400 mt-1 text-right">
                          {titleLen}/60
                        </div>
                      </label>

                      <label className="block md:col-span-2">
                        <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                          SEO Opis
                        </span>
                        <textarea
                          value={form.seo?.metaDescription || ''}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              seo: {
                                ...prev.seo,
                                metaDescription: e.target.value,
                              },
                            }))
                          }
                          rows={3}
                          className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200 resize-y"
                          placeholder="Automatski iz opisa proizvoda"
                        />
                        <div className="text-[11px] text-neutral-400 mt-1 text-right">
                          {descLen}/160
                        </div>
                      </label>

                      <label className="block">
                        <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                          OG Slika URL
                        </span>
                        <input
                          value={form.seo?.ogImage || ''}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              seo: { ...prev.seo, ogImage: e.target.value },
                            }))
                          }
                          className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200"
                          placeholder="Ostavi prazno za glavnu sliku proizvoda"
                        />
                        {form.images?.length > 0 && (
                          <div className="mt-2">
                            <button
                              type="button"
                              onClick={() =>
                                setForm((prev) => ({
                                  ...prev,
                                  seo: {
                                    ...prev.seo,
                                    ogImage: prev.images[0]?.url || '',
                                  },
                                }))
                              }
                              className="text-xs font-bold text-blue-700 hover:text-blue-900"
                            >
                              Koristi glavnu sliku iz galerije
                            </button>
                            <div className="mt-2 flex flex-wrap gap-2" aria-label="Izaberite OG sliku iz galerije">
                              {form.images.map((image, index) => {
                                const imageUrl = typeof image === 'string' ? image : image?.url;
                                const imageAlt = typeof image === 'string' ? '' : image?.altText;
                                const selected = (form.seo?.ogImage || '') === imageUrl;
                                return imageUrl ? (
                                  <button
                                    key={`${imageUrl}-${index}`}
                                    type="button"
                                    onClick={() =>
                                      setForm((prev) => ({
                                        ...prev,
                                        seo: { ...prev.seo, ogImage: imageUrl },
                                      }))
                                    }
                                    className={`h-14 w-14 overflow-hidden rounded-lg border-2 ${selected ? 'border-blue-600' : 'border-transparent hover:border-neutral-300'}`}
                                    title={`Koristi sliku ${index + 1} kao OG sliku`}
                                  >
                                    <img
                                      src={imageUrl}
                                      alt={imageAlt || `Slika ${index + 1}`}
                                      className="h-full w-full object-cover"
                                    />
                                  </button>
                                ) : null;
                              })}
                            </div>
                          </div>
                        )}
                        {(form.seo?.ogImage || form.images?.[0]?.url) && (
                          <img
                            src={form.seo?.ogImage || form.images?.[0]?.url}
                            alt="Pregled odabrane OG slike"
                            className="mt-3 h-28 w-full rounded-lg border border-neutral-200 object-cover"
                          />
                        )}
                      </label>

                      <label className="block md:col-span-2">
                        <span className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-1 block">
                          Alt Tekst Slike
                        </span>
                        <input
                          value={form.seo?.imageAltText || ''}
                          onKeyDown={keepImageClipboardShortcut}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              seo: {
                                ...prev.seo,
                                imageAltText: e.target.value,
                              },
                            }))
                          }
                          className="w-full bg-neutral-50 border border-neutral-200 rounded-xl px-4 py-3 text-neutral-900 outline-none focus:ring-2 focus:ring-neutral-200"
                          placeholder="Automatski iz brenda i naziva"
                        />
                      </label>
                    </div>

                    <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                      <p className="text-[11px] uppercase tracking-wider text-neutral-400 font-bold mb-2">
                        SEO provera
                      </p>
                      <div className="grid gap-1 text-xs">
                        {seoChecks.map((check) => (
                          <span key={check.label} className={check.ok ? 'text-emerald-700' : 'text-amber-700'}>
                            {check.ok ? '✓' : '⚠'} {check.label}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
                      <p className="text-[11px] uppercase tracking-wider text-neutral-400 font-bold mb-2">
                        Google Preview
                      </p>
                      <p className="text-base leading-snug text-blue-700 font-medium line-clamp-2">
                        {renderedSeoTitle}
                      </p>
                      <p className="text-xs text-green-700 mt-1">
                        {googlePreviewUrl}
                      </p>
                      <p className="text-sm text-neutral-600 mt-2 line-clamp-3">
                        {effectiveSeoDescription ||
                          'Opis proizvoda će biti prikazan ovde.'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* --- [NOVO] MANUAL FEATURE TEXT SEKCIJA --- */}
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-neutral-100">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-neutral-900 uppercase tracking-wider">
                      Istaknute Kartice (Technology)
                    </h3>
                    <p className="text-xs text-neutral-500 mt-1">
                      Dodaj kartice sa tekstom koje će se prikazati u mreži.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={addFeatureRow}
                    className="flex items-center gap-2 text-xs font-bold bg-neutral-100 px-3 py-2 rounded-lg hover:bg-neutral-200 transition-colors"
                  >
                    <Plus size={14} /> Dodaj red
                  </button>
                </div>

                <div className="space-y-3">
                  <AnimatePresence>
                    {(form.features || []).map((feature, index) => (
                      <motion.div
                        key={index}
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="flex gap-3 items-start"
                      >
                        <div className="flex-1">
                          <input
                            placeholder="Naslov (npr. Shock Resist)"
                            value={feature.title}
                            onChange={(e) =>
                              handleFeatureChange(
                                index,
                                'title',
                                e.target.value,
                              )
                            }
                            className="w-full p-3 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-bold placeholder:font-normal"
                          />
                        </div>
                        <div className="flex-[1.5]">
                          <input
                            placeholder="Podnaslov (npr. Zaštita od udaraca...)"
                            value={feature.subtitle}
                            onChange={(e) =>
                              handleFeatureChange(
                                index,
                                'subtitle',
                                e.target.value,
                              )
                            }
                            className="w-full p-3 bg-neutral-50 border border-neutral-200 rounded-xl text-sm"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFeatureRow(index)}
                          className="p-3 text-neutral-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors"
                        >
                          <Trash2 size={18} />
                        </button>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              </div>
              {/* --- KRAJ MANUAL FEATURE --- */}


            </div>
          </div>
        </div>

        {saveWarning?.name === form.name.trim() && saveWarning.brand === String(form.brand || '').trim() && (
          <div className={`border-t px-8 py-3 flex flex-wrap items-center gap-3 ${saveWarning.exact ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'}`} role="alert">
            <div className={`mr-auto text-sm font-semibold ${saveWarning.exact ? 'text-red-800' : 'text-amber-800'}`}>
              {saveWarning.count > 0 && <p>{saveWarning.exact
                ? 'Artikal sa istim nazivom već postoji.'
                : `Pronađeno je ${saveWarning.count} sličnih artikala.`}</p>}
              {saveWarning.missingBrand && <p>Brend nije izabran. Artikal će biti sačuvan bez brenda.</p>}
              {saveWarning.missingEyewear?.length > 0 && <p>Nedostaju podaci za naočare za sunce: {saveWarning.missingEyewear.join(', ')}. Nepotvrđene podatke ostavi praznim.</p>}
              <p>Da li ipak želite da sačuvate?</p>
            </div>
            <button type="button" onClick={() => setSaveWarning(null)} className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-semibold text-neutral-700">
              Vrati se
            </button>
            <button type="button" onClick={() => handleSubmit({ ...saveWarning.options, confirmWarnings: true })} disabled={loading || imageBusy || !mediaReady || addingSpec} className="rounded-lg bg-neutral-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
              Sačuvaj ipak
            </button>
          </div>
        )}
        <div className="px-8 py-5 bg-white border-t border-neutral-100 flex flex-wrap items-center justify-end gap-4">
          {!product && currentNameMatches.length > 0 && (
            <button
              type="button"
              onClick={() => {
                nameInputRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                nameInputRef.current?.focus();
              }}
              className={`mr-auto text-left text-xs font-semibold underline ${hasExactNameMatch ? 'text-red-700' : 'text-amber-700'}`}
            >
              {hasExactNameMatch ? 'Pažnja: isti naziv već postoji' : `Pažnja: ${currentNameMatches.length} sličnih artikala`} — pogledaj
            </button>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={form.published === true}
            onClick={() => handleChange('published', form.published !== true)}
            className="flex items-center gap-3 text-sm font-semibold text-neutral-900"
          >
            Objavi na sajt
            <span
              className={`relative h-7 w-12 rounded-full transition-colors ${
                form.published === true ? 'bg-emerald-700' : 'bg-neutral-300'
              }`}
            >
              <span
                className={`absolute left-1 top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                  form.published === true ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>
          <button
            disabled={addingSpec}
            onClick={closeModal}
            className="px-6 py-2.5 rounded-xl font-semibold text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900 transition-colors"
          >
            Otkaži
          </button>
          <button
            onClick={() => handleSubmit()}
            disabled={loading || imageBusy || !mediaReady || addingSpec}
            className="bg-neutral-900 text-white px-8 py-2.5 rounded-xl font-bold hover:bg-black hover:shadow-lg hover:shadow-neutral-200 transition-all active:scale-95 flex items-center gap-2 disabled:opacity-70 disabled:cursor-wait"
          >
            {loading ? (
              'Čuvanje...'
            ) : (
              <>
                <Save size={18} /> Sačuvaj promene
              </>
            )}
          </button>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
