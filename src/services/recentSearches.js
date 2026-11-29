import { useEffect, useState } from 'react';
import {
  isPreferenceStorageAllowed,
  readStoredValue,
  removeStoredValue,
  writeStoredValue,
} from './consentStorage.js';

const key = 'dajashop_recent_searches_v1';
const lifetime = 30 * 86400_000;
const eventName = 'daja:recent-searches';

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
    save([{ q, at: Date.now() }, ...entries().filter((item) => !same(item.q, q))].slice(0, 5));
  }
}
export function forgetSearch(q) {
  save(q === undefined ? [] : entries().filter((item) => !same(item.q, q)));
}
export function useRecentSearches(open) {
  const [recent, setRecent] = useState([]);
  useEffect(() => {
    if (!open) return;
    let timer;
    const refresh = () => {
      clearTimeout(timer);
      const list = entries();
      setRecent(list);
      if (list.length) {
        const until = Math.min(...list.map((item) => item.at + lifetime)) - Date.now();
        timer = setTimeout(refresh, Math.max(1, Math.min(until, 2147483647)));
      }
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
      clearTimeout(timer);
      window.removeEventListener(eventName, refresh);
      window.removeEventListener('storage', storage);
      window.removeEventListener('daja:consent-state', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [open]);
  return open && isPreferenceStorageAllowed() ? recent : [];
}
