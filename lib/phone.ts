/**
 * Telèfon de contacte: format internacional (E.164), p. ex. +34612345678.
 * Es normalitza (sense espais, punts, guions ni parèntesis; «00» passa a «+»)
 * i es rebutja si no porta prefix internacional.
 */

const E164 = /^\+[1-9]\d{7,14}$/;

export type PhoneResult = { ok: true; value: string | null } | { ok: false; error: string };

export function normalizePhone(raw: unknown): PhoneResult {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, error: 'Telèfon no vàlid' };
  let v = raw.trim().replace(/[\s.\-()]/g, '');
  if (!v) return { ok: true, value: null };
  if (v.startsWith('00')) v = `+${v.slice(2)}`;
  if (!E164.test(v)) {
    return { ok: false, error: 'El telèfon ha de portar el prefix internacional, p. ex. +34 612 345 678' };
  }
  return { ok: true, value: v };
}

/** Enllaç de WhatsApp, o `null` si el número desat no és vàlid. */
export function whatsappUrl(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const r = normalizePhone(phone);
  return r.ok && r.value ? `https://wa.me/${r.value.slice(1)}` : null;
}
