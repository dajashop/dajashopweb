import { useEffect, useState } from 'react';
import { getStaffAccessToken, onStaffAccessTokenChange } from './apiClient.js';
import {
  isPreferenceStorageAllowed,
  readConsentRecord,
  readStoredValue,
  removeStoredValue,
  writeStoredValue,
} from './consentStorage.js';

const key = 'dajashop_recent_searches_v1';
const emptyList = [];
const lifetime = 30 * 86400_000;
const eventName = 'daja:recent-searches';
function localDestination(href) {
  return typeof href === 'string' && href.startsWith('/') && !href.startsWith('//') &&
    !/[\\\u0000-\u001f]/.test(href);
}

export function recentSearchKey({ q, href }) {
  if (href && !href.startsWith('/search?')) return href;
  const params = new URLSearchParams(href?.split('?')[1]);
  params.set('q', q.trim().toLocaleLowerCase('sr'));
  return '/search?' + params.toString();
}
// Staff queries can refer to hidden products. Keep them only in this tab's memory.
let staffHistory;
if (typeof window !== 'undefined') {
  window.addEventListener('daja:consent-state', () => {
    if (!isPreferenceStorageAllowed()) staffHistory = undefined;
  });
  onStaffAccessTokenChange(() => {
    if (!getStaffAccessToken()) staffHistory = undefined;
  });
}

// Serialize the read/modify/write sequence across tabs when the browser supports Web Locks.
function withHistoryLock(action) {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    void navigator.locks.request(key, action).catch(() => {});
  } else {
    action();
  }
}

function entries() {
  if (!isPreferenceStorageAllowed()) return [];
  try {
    const value = JSON.parse(readStoredValue(key, 'preferences') || '[]');
    if (!Array.isArray(value)) {
      removeStoredValue(key);
      return [];
    }
    const now = Date.now();
    const live = value
      .filter(
        (item) =>
          typeof item?.q === 'string' &&
          item.q.length >= (item.href ? 1 : 2) &&
          item.q.length <= 120 &&
          (item.href === undefined || localDestination(item.href)) &&
          Number.isFinite(item.at) &&
          item.at <= now &&
          item.at + lifetime > now,
      )
      .slice(0, 5);
    if (live.length !== value.length) {
      if (live.length) writeStoredValue(key, JSON.stringify(live), 'preferences');
      else removeStoredValue(key);
    }
    return live;
  } catch {
    removeStoredValue(key);
    return [];
  }
}
function save(list) {
  if (!isPreferenceStorageAllowed()) return;
  if (list.length) writeStoredValue(key, JSON.stringify(list), 'preferences');
  else removeStoredValue(key);
  window.dispatchEvent(new Event(eventName));
}
function latestSearches(items) {
  const list = [];
  for (const item of items.sort((a, b) => b.at - a.at)) {
    if (item.at + lifetime > Date.now() && !list.some(other => recentSearchKey(other) === recentSearchKey(item))) list.push(item);
    if (list.length === 5) break;
  }
  return list;
}
export function rememberSearch(text, staffScope = null, href) {
  const q = text.trim().slice(0, 120);
  if (!q || (!href && q.length < 2) || (href && !localDestination(href)) || !isPreferenceStorageAllowed()) return;
  const item = { q, href, at: Date.now() };
  if (staffScope) {
    const previous = staffHistory?.scope === staffScope ? staffHistory.list : emptyList;
    staffHistory = { scope: staffScope, list: latestSearches([item, ...previous]) };
    window.dispatchEvent(new Event(eventName));
    return;
  }
  withHistoryLock(() => save(latestSearches([item, ...entries()])));
}
export function forgetSearch(item, staffScope = null) {
  const keep = (other) => item && recentSearchKey(other) !== recentSearchKey(item);
  if (staffScope && staffHistory?.scope === staffScope) {
    staffHistory.list = staffHistory.list.filter(keep);
  }
  withHistoryLock(() => save(entries().filter(keep)));
}
export function useRecentSearches(open, staffScope = null) {
  const [recent, setRecent] = useState(null);
  useEffect(() => {
    if (staffHistory?.scope !== staffScope) staffHistory = undefined;
    if (!open) {
      setRecent(null);
      return;
    }
    let timer;
    let mounted = true;
    const refresh = () => {
      clearTimeout(timer);
      if (!isPreferenceStorageAllowed()) {
        setRecent(null);
        return;
      }
      withHistoryLock(() => {
        if (!mounted) return;
        clearTimeout(timer);
        const saved = entries();
        const list = staffScope && staffHistory?.scope === staffScope
          ? latestSearches([...staffHistory.list, ...saved]) : saved;
        setRecent(previous => previous?.scope === staffScope && previous.list.length === list.length &&
          list.every((item, i) => item.q === previous.list[i].q && item.href === previous.list[i].href && item.at === previous.list[i].at)
          ? previous : { scope: staffScope, list });
        if (list.length) {
          const expiry = Math.min(readConsentRecord()?.expiresAt ?? Infinity, ...list.map(item => item.at + lifetime));
          timer = setTimeout(refresh, Math.max(1, Math.min(expiry - Date.now(), 2147483647)));
        }
      });
    };
    const storage = (event) => {
      if (!event.key || event.key === key || event.key === 'dajashop_privacy_receipt') refresh();
    };
    refresh();
    window.addEventListener(eventName, refresh);
    window.addEventListener('storage', storage);
    window.addEventListener('daja:consent-state', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      mounted = false;
      clearTimeout(timer);
      window.removeEventListener(eventName, refresh);
      window.removeEventListener('storage', storage);
      window.removeEventListener('daja:consent-state', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [open, staffScope]);
  return open && recent?.scope === staffScope && isPreferenceStorageAllowed() ? recent.list : emptyList;
}
