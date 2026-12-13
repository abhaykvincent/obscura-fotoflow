// Top-level destinations reachable from the sidebar. Only these pages show the
// mobile hamburger; detail/editor screens (project, gallery, invitation, etc.)
// keep their own header controls instead.
const STUDIO_MAIN_PAGE_SEGMENTS = new Set([
  'home',
  'projects',
  'storage',
  'settings',
  'packages',
  'notifications',
  'team',
  'subscription',
  'store',
  'calendar',
  'invoices',
  'accounts',
  'portfolio-editor',
]);

// Pages that are not scoped to a studio segment.
const STANDALONE_MAIN_PAGE_SEGMENTS = new Set(['admin', 'tools', 'search']);

export const isMainPage = (pathname) => {
  const segments = (pathname || '')
    .toLowerCase()
    .split('?')[0]
    .split('/')
    .filter(Boolean);

  if (segments.length === 0) return false;

  if (STANDALONE_MAIN_PAGE_SEGMENTS.has(segments[0])) return true;

  // Studio-scoped routes are shaped as /:studioName/:page/...
  return segments.length >= 2 && STUDIO_MAIN_PAGE_SEGMENTS.has(segments[1]);
};
