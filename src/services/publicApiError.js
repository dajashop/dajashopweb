export function safeApiErrorMessage(status, data) {
  const fallback = status >= 500
    ? 'Usluga je privremeno nedostupna. Pokušajte ponovo kasnije.'
    : 'Zahtev nije uspeo. Proverite podatke i pokušajte ponovo.';
  // Only bounded JSON application messages from client errors reach the UI.
  const candidate = data && typeof data === 'object' ? data.message || data.error?.message : null;
  if (status < 500 && typeof candidate === 'string' && candidate.length <= 300
    && !/-----BEGIN|(?:postgres(?:ql)?|mysql):\/\/|\bat\s+\S+\s*\([^)]*:\d+:\d+\)|SQLSTATE|\b(?:SELECT|INSERT|UPDATE|DELETE)\b[\s\S]*\b(?:FROM|INTO|SET)\b/i.test(candidate)) return candidate;
  return fallback;
}

export function responseErrorMetadata(response, data) {
  const result = { status: response.status, code: data?.error?.code ?? data?.code };
  if (['CHECKOUT_PRICE_CHANGED', 'CHECKOUT_TOTAL_CHANGED', 'ORDER_VERSION_CONFLICT'].includes(result.code)) {
    result.details = data?.error?.details;
  }
  const requestId = response.headers.get('X-Request-Id') || data?.error?.requestId || data?.requestId;
  if (typeof requestId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(requestId) && requestId !== 'unknown') {
    result.requestId = requestId;
  }
  const retryAfter = response.headers.get('Retry-After');
  const delay = /^\d+$/.test(retryAfter || '') ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
  result.retryAfterMs = Number.isFinite(delay) ? Math.max(1000, delay) : 60_000;
  return result;
}
