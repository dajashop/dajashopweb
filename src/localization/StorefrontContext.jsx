import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE_URL } from '../services/apiClient.js';
import { isNecessaryStorageAllowed, readStoredValue, writeStoredValue } from '../services/consentStorage.js';
import { formatMoney } from '../utils/currency.js';
import { translate } from '#storefront-i18n';
import { localizedPath } from './paths.js';
import { LANGUAGE_COOKIE } from './region.js';

export const LANGUAGES = [
  { code: 'sr', label: 'Srpski', short: 'SR', flag: 'rs', locale: 'sr-RS' },
  { code: 'en', label: 'English', short: 'EN', flag: 'gb', locale: 'en-GB' },
];
export const CURRENCIES = [
  { code: 'RSD', label: 'Srpski dinar', symbol: 'din.', flag: 'rs' },
  { code: 'EUR', label: 'Evro', symbol: '€', flag: 'eu' },
  { code: 'USD', label: 'Američki dolar', symbol: '$' },
  { code: 'BAM', label: 'Konvertibilna marka', symbol: 'KM' },
  { code: 'MKD', label: 'Makedonski denar', symbol: 'ден.' },
  { code: 'CHF', label: 'Švajcarski franak', symbol: 'Fr.' },
];
const LANGUAGE_KEY = 'dajashop_language';
const CURRENCY_KEY = 'dajashop_currency';
const StorefrontContext = createContext(null);
const RATE_TTL = 15 * 60_000;
const rateDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Belgrade', dateStyle: 'short' });

export function StorefrontProvider({ children, initialLanguage = 'sr' }) {
  // Language follows the URL on the server and client; stored preferences
  // must never silently change the language of an indexed page.
  const language = initialLanguage === 'en' ? 'en' : 'sr';
  const [currency, updateCurrency] = useState('RSD');
  const [rates, setRates] = useState({ RSD: 1 });
  const [rateDate, setRateDate] = useState(null);
  const [rateStatus, setRateStatus] = useState('loading');
  const rateFreshness = useRef(null);
  const rateRequest = useRef(null);
  const chosen = useRef({ currency: null });
  const restored = useRef(false);
  const locale = LANGUAGES.find(item => item.code === language)?.locale || 'sr-RS';
  const displayCurrency = rates[currency] > 0 ? currency : 'RSD';

  const setLanguage = useCallback(code => {
    if (!LANGUAGES.some(item => item.code === code)) return;
    try {
      sessionStorage.removeItem('daja:visit-language:choice');
      sessionStorage.removeItem('daja:visit-language:offer');
    } catch { /* Private browsing. */ }
    window.dispatchEvent(new Event('daja:language-offer'));
    writeStoredValue(LANGUAGE_KEY, code);
    document.cookie = `${LANGUAGE_COOKIE}=${code}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
    if (code !== language) {
      // Read the current address at the click, after any OAuth cleanup.
      const { pathname, search, hash } = window.location;
      window.location.assign(localizedPath(`${pathname}${search}${hash}`, code));
    }
  }, [language]);
  const setCurrency = useCallback(code => {
    if (!CURRENCIES.some(item => item.code === code)) return;
    chosen.current.currency = code;
    updateCurrency(code);
    writeStoredValue(CURRENCY_KEY, code);
  }, []);

  useEffect(() => {
    const restore = () => {
      if (!isNecessaryStorageAllowed() || restored.current) return;
      restored.current = true;
      const savedCurrency = chosen.current.currency || readStoredValue(CURRENCY_KEY);
      if (CURRENCIES.some(item => item.code === savedCurrency)) updateCurrency(savedCurrency);

      if (chosen.current.currency) writeStoredValue(CURRENCY_KEY, chosen.current.currency);
    };
    const sync = event => {
      if (!isNecessaryStorageAllowed()) return;
      if (event.key === CURRENCY_KEY && CURRENCIES.some(item => item.code === event.newValue)) updateCurrency(event.newValue);
    };
    restore();
    window.addEventListener('daja:consent-state', restore);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('daja:consent-state', restore);
      window.removeEventListener('storage', sync);
    };
  }, [language]);

  const retryRate = useCallback(() => {
    const now = Date.now();
    const day = rateDay.format(now);
    if (rateRequest.current?.day === day ||
        (rateFreshness.current?.day === day && now < rateFreshness.current.until)) return;
    rateRequest.current?.controller.abort();
    const controller = new AbortController();
    rateRequest.current = { controller, day };
    const timeout = setTimeout(() => controller.abort(), 15_000);
    const current = () => rateRequest.current?.controller === controller;
    setRateStatus('loading');
    fetch(`${API_BASE_URL}/public/catalog/exchange-rates`, { signal: controller.signal, credentials: 'omit' })
      .then(response => { if (!response.ok) throw new Error('Exchange rate unavailable'); return response.json(); })
      .then(payload => {
        const data = payload?.data ?? payload;
        const nextRates = { RSD: 1 };
        for (const { code } of CURRENCIES) {
          if (code === 'RSD') continue;
          const rate = Number(data?.rates?.[code] ?? (code === 'EUR' && data?.eurRsdRate > 0 ? 1 / data.eurRsdRate : NaN));
          if (Number.isFinite(rate) && rate > 0) nextRates[code] = rate;
        }
        if (Object.keys(nextRates).length === 1) throw new Error('Invalid exchange rates');
        if (!current()) return;
        rateFreshness.current = { day, until: Date.now() + RATE_TTL };
        setRates(nextRates); setRateDate(data.asOf || null); setRateStatus('ready');
      })
      .catch(() => { if (current()) { setRates({ RSD: 1 }); setRateStatus('error'); } })
      .finally(() => {
        if (current()) rateRequest.current = null;
        clearTimeout(timeout);
      });
  }, []);
  useEffect(() => () => {
    const request = rateRequest.current;
    rateRequest.current = null;
    request?.controller.abort();
  }, []);

  const t = useCallback((value, parameters) => translate(value, language, parameters), [language]);
  const money = useCallback((amount, options = {}) => formatMoney(amount, { locale, currency: displayCurrency, rates, precision: options.precision }), [locale, displayCurrency, rates]);
  const moneyRsd = useCallback(amount => formatMoney(amount, { locale, currency: 'RSD' }), [locale]);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => {
    if (currency === 'RSD') return undefined;
    const visible = () => { if (document.visibilityState === 'visible') retryRate(); };
    visible();
    const interval = setInterval(visible, RATE_TTL);
    document.addEventListener('visibilitychange', visible);
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', visible); };
  }, [currency, retryRate]);
  const localizePath = useCallback(value => localizedPath(value, language), [language]);
  const value = useMemo(() => ({ language, locale, currency, displayCurrency, setLanguage, setCurrency, rates, rateDate, rateStatus, retryRate, t, money, moneyRsd, localizePath }),
    [language, locale, currency, displayCurrency, setLanguage, setCurrency, rates, rateDate, rateStatus, retryRate, t, money, moneyRsd, localizePath]);
  return <StorefrontContext.Provider value={value}>{children}</StorefrontContext.Provider>;
}

export function useStorefront() {
  const context = useContext(StorefrontContext);
  if (!context) throw new Error('useStorefront requires StorefrontProvider');
  return context;
}
