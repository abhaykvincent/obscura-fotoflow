/**
 * WhatsApp helpers for client → photographer deep links.
 *
 * The photographer's number is saved on the studio document. Historically it
 * has been written under a few field names (`studioPhone` in Studio Settings,
 * `phone` on gallery-facing reads, `studioContact` at onboarding), so resolve
 * all of them — in that priority order — before giving up.
 *
 * When no (usable) number is saved, the link falls back to `wa.me/?text=…`
 * with no number segment: WhatsApp then opens with the message pre-filled
 * and lets the client pick the contact themselves.
 *
 * Debugging: every step logs under the `[WhatsAppDebug]` prefix so the
 * reselection handoff can be traced from the browser console — which field
 * supplied the number, what it normalised to, whether the picker fallback
 * was used, and whether the popup was blocked.
 */

const DEBUG_PREFIX = '[WhatsAppDebug]';

export function resolvePhotographerPhone(studio) {
  if (!studio) {
    console.log(`${DEBUG_PREFIX} resolvePhotographerPhone: no studio object`, { studio });
    return { raw: '', sourceField: null };
  }
  const sourceField = ['studioPhone', 'phone', 'studioContact', 'contactNumber']
    .find((field) => studio[field]);
  const raw = sourceField ? String(studio[sourceField]) : '';
  console.log(`${DEBUG_PREFIX} resolvePhotographerPhone:`, {
    sourceField,
    raw,
    candidates: {
      studioPhone: studio.studioPhone || '',
      phone: studio.phone || '',
      studioContact: studio.studioContact || '',
      contactNumber: studio.contactNumber || '',
    },
    domain: studio.domain || null,
  });
  return { raw, sourceField };
}

export function getPhotographerPhoneNumber(studio) {
  return resolvePhotographerPhone(studio).raw;
}

/**
 * wa.me needs digits-only international format (no `+`, spaces, or dashes).
 * Bare 10-digit numbers are Indian mobiles in this app (see onboarding
 * validation), so they get the `91` country code; a leading trunk `0`
 * (11 digits) is dropped first, and a leading `00` international prefix
 * is normalised away.
 */
export function normalizeWhatsAppNumber(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  const normalized = !digits ? null
    : digits.startsWith('00') ? (digits.slice(2).length >= 7 ? digits.slice(2) : null)
    : digits.length === 10 ? `91${digits}`
    : digits.length === 11 && digits.startsWith('0') ? `91${digits.slice(1)}`
    : digits.length >= 7 ? digits
    : null;
  console.log(`${DEBUG_PREFIX} normalizeWhatsAppNumber:`, { input: phone ?? '', digits, normalized });
  return normalized;
}

export function buildReselectionWhatsAppUrl({ studio, phone, projectName = '', galleryName = '' } = {}) {
  const resolved = phone !== undefined && phone !== null
    ? { raw: String(phone), sourceField: 'phone (explicit)' }
    : resolvePhotographerPhone(studio);
  const number = normalizeWhatsAppNumber(resolved.raw);
  console.log(`${DEBUG_PREFIX} buildReselectionWhatsAppUrl inputs:`, {
    projectName,
    galleryName,
    rawNumber: resolved.raw,
    sourceField: resolved.sourceField,
    normalizedNumber: number,
  });

  const subject = projectName
    ? `my selection for "${projectName}"${galleryName ? ` (${galleryName})` : ''}`
    : 'my selection';
  const message = `Hi, I would like to request reselection for ${subject}. I have already submitted my selection but need to make some changes. Please allow me to select again. Thank you!`;

  // No saved/usable number → number-less wa.me link: WhatsApp opens with the
  // message pre-filled and the client selects the contact themselves.
  const url = number
    ? `https://wa.me/${number}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
  console.log(`${DEBUG_PREFIX} buildReselectionWhatsAppUrl result:`, {
    url,
    mode: number ? 'direct-to-photographer' : 'contact-picker-fallback (no saved number)',
    message,
  });
  return url;
}

/**
 * Opens WhatsApp to the photographer. Call synchronously from the click
 * handler (not after an `await`) so popup blockers don't swallow the tab.
 * With no saved number it opens the contact-picker fallback instead.
 * Returns the URL opened.
 */
export function openReselectionWhatsApp(options = {}, openWindow = (url) => window.open(url, '_blank', 'noopener,noreferrer')) {
  console.log(`${DEBUG_PREFIX} openReselectionWhatsApp called with:`, options);
  const url = buildReselectionWhatsAppUrl(options);
  console.log(`${DEBUG_PREFIX} opening WhatsApp:`, url);
  debugger;
  const openedWindow = openWindow(url);
  // window.open returns null when the popup was blocked (in tests the injected
  // opener returns its own value, so only flag an explicit null).
  if (openedWindow === null) {
    console.warn(`${DEBUG_PREFIX} window.open returned null — popup may have been blocked. URL:`, url);
  } else {
    console.log(`${DEBUG_PREFIX} WhatsApp tab opened successfully`);
  }
  return url;
}
