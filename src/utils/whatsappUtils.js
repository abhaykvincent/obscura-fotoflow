/**
 * WhatsApp helpers for client → photographer deep links.
 *
 * The photographer's number is saved on the studio document. Historically it
 * has been written under a few field names (`studioPhone` in Studio Settings,
 * `phone` on gallery-facing reads, `studioContact` at onboarding), so resolve
 * all of them — in that priority order — before giving up.
 */

export function getPhotographerPhoneNumber(studio) {
  if (!studio) return '';
  return studio.studioPhone || studio.phone || studio.studioContact || studio.contactNumber || '';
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
  if (!digits) return null;
  if (digits.startsWith('00')) return digits.slice(2).length >= 7 ? digits.slice(2) : null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits.length >= 7 ? digits : null;
}

export function buildReselectionWhatsAppUrl({ studio, phone, projectName = '', galleryName = '' } = {}) {
  const number = normalizeWhatsAppNumber(phone ?? getPhotographerPhoneNumber(studio));
  if (!number) return null;

  const subject = projectName
    ? `my selection for "${projectName}"${galleryName ? ` (${galleryName})` : ''}`
    : 'my selection';
  const message = `Hi, I would like to request reselection for ${subject}. I have already submitted my selection but need to make some changes. Please allow me to select again. Thank you!`;

  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/**
 * Opens WhatsApp to the photographer. Call synchronously from the click
 * handler (not after an `await`) so popup blockers don't swallow the tab.
 * Returns the URL opened, or null when no WhatsApp URL could be built.
 */
export function openReselectionWhatsApp(options, openWindow = (url) => window.open(url, '_blank', 'noopener,noreferrer')) {
  const url = buildReselectionWhatsAppUrl(options);
  if (!url) return null;
  openWindow(url);
  return url;
}
