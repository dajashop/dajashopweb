import { useEffect, useState } from 'react';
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
          item.q.length >= 2 &&
          item.q.length <= 120 &&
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
const same = (a, b) => a.trim().toLocaleLowerCase('sr') === b.trim().toLocaleLowerCase('sr');
function save(list) {
  if (!isPreferenceStorageAllowed()) return;
  if (list.length) writeStoredValue(key, JSON.stringify(list), 'preferences');
  else removeStoredValue(key);
  window.dispatchEvent(new Event(eventName));
}
export function rememberSearch(text) {
  const q = text.trim().slice(0, 120);
  if (q.length >= 2 && isPreferenceStorageAllowed()) {
    withHistoryLock(() => {
      save([{ q, at: Date.now() }, ...entries().filter((item) => !same(item.q, q))].slice(0, 5));
    });
  }
}
export function forgetSearch(q) {
  withHistoryLock(() => save(q === undefined ? [] : entries().filter((item) => !same(item.q, q))));
}
export function useRecentSearches(open) {
  const [recent, setRecent] = useState([]);
  useEffect(() => {
    if (!open) {
      setRecent(emptyList);
      return;
    }
    let timer;
    let mounted = true;
    const refresh = () => {
      clearTimeout(timer);
      if (!isPreferenceStorageAllowed()) {
        setRecent(emptyList);
        return;
      }
      withHistoryLock(() => {
        if (!mounted) return;
        clearTimeout(timer);
        const list = entries();
        setRecent(list);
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
  }, [open]);
  return open && isPreferenceStorageAllowed() ? recent : emptyList;
}
