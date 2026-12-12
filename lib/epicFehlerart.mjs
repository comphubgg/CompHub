/** Nur feste Kategorien ausgeben. Keine IDs, Antworttexte, Header oder Zugangsdaten protokollieren. */
export function epicFehlerart(contentType, body) {
  if (/html/i.test(contentType ?? '')) return 'HTML';
  if (!/json/i.test(contentType ?? '')) return 'anderes Format';
  const code = typeof body?.errorCode === 'string' ? body.errorCode : '';
  if (/too_many_sessions/i.test(code)) return 'JSON: Sitzungsgrenze';
  if (/throttled|rate_limit/i.test(code)) return 'JSON: Anfragelimit';
  if (/invalid_grant|invalid_account_credentials|invalid_device_auth/i.test(code)) return 'JSON: Zugang abgelehnt';
  if (/permission|access_denied|not_allowed|forbidden/i.test(code)) return 'JSON: Zugriff verweigert';
  return 'JSON: sonstiger Fehler';
}

/** Mindestens zehn Minuten Ruhe nach einer Ablehnung, laengere Retry-After respektieren. */
export function epicPause(retryAfter, now = Date.now()) {
  const ms = /^\d+$/.test(retryAfter || '') ? Number(retryAfter)*1000 : Date.parse(retryAfter || '') - now;
  return Math.max(600000, Number.isFinite(ms) ? ms : 0);
}
