import { publicPageName } from '../routing/publicPages.js';
import { isAnalyticsAllowed } from './consentStorage.js';

const SCRIPT_ID = 'dajashop-cloudflare-web-analytics';
const SCRIPT_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';
const measuredPages = new Set(['Home', 'Catalog', 'OtherCatalog', 'Collections', 'Product', 'About', 'FAQ', 'Usluge', 'ServiceDetail']);
const publicAnchors = new Set(['', '#clanci', '#brendovi', '#kolekcije', '#sve-usluge', '#o-usluzi']);
let loaded = false;

function eligibleUrl(url) {
  return measuredPages.has(publicPageName(url.pathname)) && publicAnchors.has(url.hash) &&
    ![...url.searchParams.keys()].some(key => /token|code|state|email|phone|password|^q$|query|search/i.test(key));
}

// The beacon can report the original navigation and referrer even if React
// has already moved to a different page when the visitor grants permission.
function eligibleDocument() {
  const landing = window.performance?.getEntriesByType?.('navigation')[0]?.name || window.location.href;
  if (!eligibleUrl(new URL(landing))) return false;
  if (!document.referrer) return true;
  const referrer = new URL(document.referrer);
  if (referrer.origin === window.location.origin) return eligibleUrl(referrer);
  return referrer.pathname === '/' && !referrer.search && !referrer.hash;
}

const startedOnPublicPage = analyticsPageAllowed();

export function analyticsPageAllowed() {
  return typeof window !== 'undefined' && eligibleUrl(new URL(window.location.href));
}

export function stopAnalyticsOnPrivatePage() {
  if (loaded && !analyticsPageAllowed()) {
    removeCloudflareWebAnalyticsScript();
    // The beacon retains observers after script removal. Stop them by loading
    // the sensitive route in a fresh document that does not install a beacon.
    window.location.reload();
  }
}

function configuredToken() {
  const token = import.meta.env.VITE_CLOUDFLARE_WEB_ANALYTICS_TOKEN;
  return typeof token === 'string' ? token.trim() : '';
}

/**
 * Cloudflare automatic injection is deliberately disabled.  This loader is
 * called only after the visitor has given an explicit analytics consent.
 */
export function loadCloudflareWebAnalytics() {
  if (typeof document === 'undefined') return false;
  if (!isAnalyticsAllowed() || !startedOnPublicPage || !analyticsPageAllowed() || !eligibleDocument()) return false;

  const token = configuredToken();
  if (!token) {
    if (import.meta.env.DEV) {
      console.warn('Cloudflare Web Analytics token is not configured.');
    }
    return false;
  }

  const existing = document.getElementById(SCRIPT_ID)
    || document.querySelector(`script[src^="${SCRIPT_SRC}"]`);
  if (existing) return true;

  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.type = 'module';
  script.async = true;
  script.src = SCRIPT_SRC;
  script.dataset.cfBeacon = JSON.stringify({ token, spa: false });
  loaded = true;
  document.head.appendChild(script);
  return true;
}

export function removeCloudflareWebAnalyticsScript() {
  if (typeof document === 'undefined') return;
  document.getElementById(SCRIPT_ID)?.remove();
}
