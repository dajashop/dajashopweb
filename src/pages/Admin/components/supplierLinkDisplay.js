export const NAMES = {
  ekka: 'Ekka',
  bultime: 'Bultime',
  timezone: 'Timezone',
  qandq: 'Stilius',
  linkel: 'Linkel',
  milano: 'Milano',
};
export const CODES = Object.keys(NAMES);
export const STATUS = {
  available: 'Dostupna stranica',
  missing: 'Stranica ne postoji',
  unverified: 'Nije provereno',
  disabled: 'Isključen',
  checking: 'Proverava se / čeka',
  paused: 'Pauza',
  waiting_confirmation: 'Čeka potvrdu',
};
export const date = (value) =>
  value ? new Date(value).toLocaleString('sr-RS', { timeZone: 'Europe/Belgrade' }) : '—';
export const number = (value) => Number(value || 0).toLocaleString('sr-RS');
export const confirmedStock = (link) =>
  link.stockConfirmationPending || link.lastError ? null : link.stockStatus;
export const hasStock = (link) => confirmedStock(link) === 'in_stock';

export function countdown(value, now) {
  if (!value) return '—';
  const delta = Date.parse(value) - now;
  if (!Number.isFinite(delta)) return '—';
  if (delta <= 0) return 'Na čekanju';
  const sec = Math.ceil(delta / 1000);
  return sec >= 86400
    ? `${Math.floor(sec / 86400)}d`
    : sec >= 3600
      ? `${Math.floor(sec / 3600)}h`
      : sec >= 60
        ? `${Math.floor(sec / 60)}m`
        : `${sec}s`;
}
