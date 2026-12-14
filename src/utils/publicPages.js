
const publicPatterns = ['share', 'selection', 'masonry-grid','onboarding','invitation/','login','smart-gallery', 'download-app', 'booking'];
const lightModePatterns =  ['share', 'selection','smart-gallery', 'booking'];
export const isPublicPage = (pathname) => {
  const target = (pathname || window.location.href).toLowerCase();
  return publicPatterns.some(pattern => target.includes(pattern));
};

// is light mode page
export const isLightModePage = (pathname) => {
  const target = (pathname || window.location.href).toLowerCase();
  return lightModePatterns.some(pattern => target.includes(pattern));
};

// Client-facing gallery pages that carry the fixed "Made with FotoFlow" badge:
// smart gallery, public share links (which redirect to the smart gallery),
// and selection galleries. Matched on the route segment after the studio
// name so a studio literally named e.g. "selection" can't trigger it.
const madeWithFotoFlowSegments = ['smart-gallery', 'selection', 'share'];
export const isMadeWithFotoFlowPage = (pathname) => {
  const target = (pathname || '').toLowerCase();
  const segments = target.split('/').filter(Boolean);
  return madeWithFotoFlowSegments.includes(segments[1]);
};