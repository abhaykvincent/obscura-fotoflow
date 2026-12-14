import {
  getPhotographerPhoneNumber,
  normalizeWhatsAppNumber,
  buildReselectionWhatsAppUrl,
  openReselectionWhatsApp,
} from './whatsappUtils';

describe('getPhotographerPhoneNumber', () => {
  it('prefers the saved studioPhone over legacy fields', () => {
    expect(getPhotographerPhoneNumber({ studioPhone: '111', phone: '222' })).toBe('111');
  });

  it('falls back to phone / studioContact / contactNumber', () => {
    expect(getPhotographerPhoneNumber({ phone: '222' })).toBe('222');
    expect(getPhotographerPhoneNumber({ studioContact: '333' })).toBe('333');
    expect(getPhotographerPhoneNumber({ contactNumber: '444' })).toBe('444');
    expect(getPhotographerPhoneNumber({})).toBe('');
    expect(getPhotographerPhoneNumber(null)).toBe('');
  });
});

describe('normalizeWhatsAppNumber', () => {
  it('adds the 91 country code to a bare 10-digit mobile', () => {
    expect(normalizeWhatsAppNumber('98765 43210')).toBe('919876543210');
  });

  it('drops a trunk 0 from an 11-digit number', () => {
    expect(normalizeWhatsAppNumber('09876543210')).toBe('919876543210');
  });

  it('keeps an international number, stripping formatting', () => {
    expect(normalizeWhatsAppNumber('+91 98765-43210')).toBe('919876543210');
    expect(normalizeWhatsAppNumber('0091 98765 43210')).toBe('919876543210');
  });

  it('rejects missing or too-short numbers', () => {
    expect(normalizeWhatsAppNumber('')).toBeNull();
    expect(normalizeWhatsAppNumber(undefined)).toBeNull();
    expect(normalizeWhatsAppNumber('12345')).toBeNull();
  });
});

describe('buildReselectionWhatsAppUrl', () => {
  it('builds a wa.me link to the saved studio number with a reselection request', () => {
    const url = buildReselectionWhatsAppUrl({
      studio: { studioPhone: '9876543210' },
      projectName: 'Aarav Wedding',
      galleryName: 'Highlights',
    });
    expect(url.startsWith('https://wa.me/919876543210?text=')).toBe(true);
    const message = decodeURIComponent(url.split('?text=')[1]);
    expect(message).toContain('request reselection');
    expect(message).toContain('Aarav Wedding');
    expect(message).toContain('Highlights');
  });

  it('falls back to a number-less wa.me link when no number is saved, so WhatsApp lets the client pick the contact', () => {
    const fromEmptyStudio = buildReselectionWhatsAppUrl({ studio: {}, projectName: 'X' });
    const fromNoArgs = buildReselectionWhatsAppUrl({});
    const fromUnusable = buildReselectionWhatsAppUrl({ studio: { studioPhone: '123' }, projectName: 'X' });
    for (const url of [fromEmptyStudio, fromNoArgs, fromUnusable]) {
      expect(url.startsWith('https://wa.me/?text=')).toBe(true);
      expect(decodeURIComponent(url.split('?text=')[1])).toContain('request reselection');
    }
  });
});

describe('openReselectionWhatsApp', () => {
  it('opens the built URL and returns it', () => {
    const opened = [];
    const url = openReselectionWhatsApp(
      { studio: { phone: '+91 98765 43210' }, projectName: 'X' },
      (u) => opened.push(u),
    );
    expect(opened).toEqual([url]);
    expect(url.startsWith('https://wa.me/919876543210?text=')).toBe(true);
  });

  it('opens the contact-picker fallback without a saved number', () => {
    const opened = [];
    const url = openReselectionWhatsApp({ studio: {}, projectName: 'X' }, (u) => opened.push(u));
    expect(url.startsWith('https://wa.me/?text=')).toBe(true);
    expect(opened).toEqual([url]);
  });
});
