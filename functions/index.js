const { onRequest, onCall, HttpsError } = require("firebase-functions/v2/https");
const { getPublicPricingCatalogue, calculatePriceBreakdown, findPlan } = require("./billing/catalogue");
const { validateBillingPreparationInput, getBillingOperationId, isStudioOwner } = require("./billing/operations");
const { setGlobalOptions } = require("firebase-functions/v2");
const { defineSecret } = require("firebase-functions/params");
const {
  getWebhookEventId,
  getWebhookEventSummary,
  verifyWebhookSignature,
} = require("./billing/razorpay");

const RAZORPAY_WEBHOOK_SECRET = defineSecret("RAZORPAY_WEBHOOK_SECRET");
const admin = require('firebase-admin');
const fs = require('fs');
const path = require('path');

// Initialize Admin SDK
admin.initializeApp();

/**
 * Global Options for v2 Functions
 * Set standard region and concurrency for all functions in this file
 */
setGlobalOptions({
  region: "asia-south1", 
});

/**
 * Helper to capitalize words for SEO presentation
 */
function toTitleCase(str) {
  if (!str || typeof str !== 'string') return '';
  return str.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase());
}

/**
 * Safely decodes a URI component without throwing errors on malformed input
 */
function safeDecode(val) {
  if (!val || typeof val !== 'string') return '';
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

/**
 * Escapes characters for safe inclusion in HTML attributes and content
 */
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Converts photo storage paths or URLs into canonical CDN delivery URLs
 */
function getImageUrlByQuality(url, quality = 'web') {
  if (!url || typeof url !== 'string') return '';
  const targetQuality = quality.toLowerCase();

  // If already full CDN URL
  if (url.startsWith('https://cdn.fotoflow.co/')) {
    if (url.includes('/covers/')) return url;
    for (const prefix of ['web', 'thumb', 'original']) {
      if (url.startsWith(`https://cdn.fotoflow.co/${prefix}/`)) {
        return url.replace(`https://cdn.fotoflow.co/${prefix}/`, `https://cdn.fotoflow.co/${targetQuality}/`);
      }
    }
    return url;
  }

  // Handle Firebase Storage URLs (Production & Emulator) and convert to CDN
  const storageMatch = url.match(/\/v0\/b\/([^/]+)\/o\/([^?#]+)/);
  if (storageMatch) {
    let rawPath = decodeURIComponent(storageMatch[2]);
    if (rawPath.startsWith('covers/')) {
      return `https://cdn.fotoflow.co/${rawPath}`;
    }
    for (const prefix of ['web', 'thumb', 'original']) {
      if (rawPath.startsWith(prefix + '/')) {
        rawPath = rawPath.replace(prefix + '/', `${targetQuality}/`);
        break;
      }
    }
    return `https://cdn.fotoflow.co/${rawPath}`;
  }

  // Handle encoded storage URL pattern
  const encodedMatch = url.match(/\/o\/(covers|web|thumb|original)%2F/i);
  if (encodedMatch) {
    if (encodedMatch[1].toLowerCase() === 'covers') return url;
    return url.replace(/\/o\/(web|thumb|original)%2F/i, `/o/${targetQuality}%2F`);
  }

  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }

  const cleanPath = url.replace(/^\/+/, '');
  return `https://cdn.fotoflow.co/${cleanPath}`;
}

/**
 * Extracts and decodes route parameters from gallery request
 */
function parseGalleryRequest(req) {
  let pathParts = req.path.split('/').filter(Boolean);
  if (pathParts[0] === 'serveGallery') {
    pathParts.shift();
  }

  const studioName = safeDecode(pathParts[0]);
  const routeType = pathParts[1] || '';
  const projectId = safeDecode(pathParts[2]);
  const collectionId = pathParts[3] ? safeDecode(pathParts[3]) : null;

  const queryIndex = req.url.indexOf('?');
  const queryString = queryIndex !== -1 ? req.url.slice(queryIndex) : '';

  return { studioName, routeType, projectId, collectionId, queryString };
}

/**
 * Checks if request came from a legacy Firebase default domain that should
 * canonically live on app.fotoflow.co (e.g. fotoflow-studio.web.app).
 * These hosts historically served the app directly; they must now 301 to
 * the canonical app domain while preserving serveGallery behaviour
 * (metadata fetch + suspended/inactive enforcement still runs first).
 */
function isLegacyAppHost(req) {
  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader = req.headers.host;
  const rawHost = forwardedHost || hostHeader || '';
  const host = rawHost.split(':')[0].toLowerCase().trim();

  if (!host || host === 'localhost' || host === '127.0.0.1') return false;
  // Explicit legacy hosts (add more here if old links exist)
  if (
    host === 'fotoflow-studio.web.app' ||
    host === 'fotoflow-studio.firebaseapp.com' ||
    host === 'fotoflow-cloud.web.app' ||
    host === 'fotoflow-cloud.firebaseapp.com'
  ) {
    return true;
  }
  // Catch-all for any other *.web.app / *.firebaseapp.com that serves this project
  if (host.endsWith('.web.app') || host.endsWith('.firebaseapp.com')) {
    return true;
  }
  return false;
}

/**
 * Checks if request came to the app domain vs marketing domain
 */
function isAppDomain(req) {
  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader = req.headers.host;
  const rawHost = forwardedHost || hostHeader || '';
  const host = rawHost.split(':')[0].toLowerCase();

  // Explicit marketing domain check (fotoflow.co / fotoflow-marketing)
  if (host === 'fotoflow.co' || host === 'www.fotoflow.co' || host.includes('fotoflow-marketing')) {
    return false;
  }

  // Local development or app domain
  if (host === 'app.fotoflow.co' || host.includes('fotoflow-studio') || host === 'localhost' || host === '127.0.0.1') {
    return true;
  }

  return !host.includes('fotoflow.co');
}

/**
 * Generates canonical gallery destination URL on app.fotoflow.co
 */
function buildDestinationUrl({ studioName, projectId, collectionId, queryString = '' }) {
  const cleanStudio = studioName || '';
  const cleanProject = projectId || '';
  const collectionSuffix = collectionId ? `/${collectionId}` : '';
  const targetPath = `/${cleanStudio}/smart-gallery/${cleanProject}${collectionSuffix}`;
  return `https://app.fotoflow.co${encodeURI(targetPath)}${queryString}`;
}

/**
 * Retrieves gallery metadata from Firestore.
 * Also resolves studio operational status (domain → studio → studio.status)
 * so suspended/inactive studios can be denied at the serving layer.
 */
async function fetchGalleryMetadata(studioName, projectId, collectionId) {
  const defaults = {
    title: 'Smart Gallery | Fotoflow',
    description: 'View your professional photo gallery on FotoFlow.',
    image: '',
    studioStatus: 'active',
    blocked: false,
    blockReason: null,
  };

  if (!studioName || !projectId) {    return defaults;
  }

  try {
    const db = admin.firestore();

    // Studio-status enforcement: Studio allowed + Project allowed + Collection
    // allowed → gallery visible. Suspended/inactive studios are blocked even
    // when the collection itself is active. This is the server-side boundary
    // that cannot be bypassed by calling client endpoints directly.
    if (studioName) {
      try {
        const studioDoc = await db.collection('studios').doc(studioName).get();
        if (studioDoc.exists) {
          const studioStatus = String(studioDoc.data()?.status || 'active').toLowerCase();
          defaults.studioStatus = studioStatus;
          if (studioStatus === 'suspended' || studioStatus === 'inactive') {
            defaults.blocked = true;
            defaults.blockReason = studioStatus === 'suspended' ? 'studio-suspended' : 'studio-inactive';
            defaults.title = 'Gallery Unavailable | Fotoflow';
            defaults.description = 'This gallery is currently unavailable.';
            return defaults;
          }
        }
      } catch (studioErr) {
        console.error('[serveGallery] Studio status check error:', studioErr);
      }
    }

    const projectDoc = await db
      .collection('studios')
      .doc(studioName)
      .collection('projects')
      .doc(projectId)
      .get();

    if (!projectDoc.exists) {
      console.warn(`[serveGallery] Project not found: studios/${studioName}/projects/${projectId}`);
      return defaults;
    }

    const project = projectDoc.data();
    const studioTitle = toTitleCase(studioName);
    const projectName = toTitleCase(project.name || 'Gallery');
    const projectType = project.type ? toTitleCase(project.type) : 'Photo';

    let title = `${projectName}'s ${projectType} Gallery | ${studioTitle}`;
    let description = `${projectType} photo gallery by ${studioTitle} on FotoFlow.`;
    let rawCover = project.projectCover || project.collections?.[0]?.galleryCover || '';

    if (collectionId) {
      const colDoc = await db
        .collection('studios')
        .doc(studioName)
        .collection('projects')
        .doc(projectId)
        .collection('collections')
        .doc(collectionId)
        .get();

      if (colDoc.exists) {
        const colData = colDoc.data();
        if (colData.name) {
          title = `${toTitleCase(colData.name)} - ${projectName} | ${studioTitle}`;
          description = `${toTitleCase(colData.name)} from ${projectName}'s ${projectType} gallery by ${studioTitle}.`;
        }
        if (colData.projectCover || colData.coverPhoto || colData.galleryCover) {
          rawCover = colData.projectCover || colData.coverPhoto || colData.galleryCover;
        }
      }
    }

    const image = rawCover ? getImageUrlByQuality(rawCover, 'web') : '';
    return { title, description, image };
  } catch (err) {
    console.error('[serveGallery] Firestore error:', err);
    return defaults;
  }
}

/**
 * Renders a generic blocked-gallery page (no admin details exposed).
 */
function renderBlockedPage({ title }) {
  const safeTitle = escapeHtml(title || 'Gallery Unavailable');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <meta name="robots" content="noindex, nofollow" />
  <link rel="icon" href="/favicon.png" />
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #0b0f19; color: #f3f4f6; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; text-align: center; }
    .wrapper { max-width: 480px; padding: 32px 24px; }
    h1 { font-size: 20px; font-weight: 600; margin: 0 0 8px 0; }
    p { font-size: 14px; color: #9ca3af; margin: 0; }
  </style>
</head>
<body>
  <div class="wrapper">
    <h1>${safeTitle}</h1>
    <p>This gallery is currently unavailable. Please contact the studio for assistance.</p>
  </div>
</body>
</html>`;
}

/**
 * Renders dedicated SEO page with instant JavaScript redirect for fotoflow.co
 */
function renderRedirectPage({ title, description, image, destinationUrl }) {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeUrl = escapeHtml(destinationUrl);
  const safeImage = escapeHtml(image);
  const destinationJs = JSON.stringify(destinationUrl).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <link rel="canonical" href="${safeUrl}" />

  <!-- Open Graph / Facebook / WhatsApp -->
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Fotoflow" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:url" content="${safeUrl}" />
  ${safeImage ? `<meta property="og:image" content="${safeImage}" />` : ''}
  ${safeImage ? `<meta property="og:image:secure_url" content="${safeImage}" />` : ''}
  ${safeImage ? `<meta property="og:image:alt" content="${safeTitle}" />` : ''}

  <!-- Twitter -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:site" content="@fotoflow" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  <meta name="twitter:url" content="${safeUrl}" />
  ${safeImage ? `<meta name="twitter:image" content="${safeImage}" />` : ''}

  <link rel="icon" href="/favicon.png" />

  <!-- Instant Browser Redirect to App -->
  <script>
    window.location.replace(${destinationJs});
  </script>
  <noscript>
    <meta http-equiv="refresh" content="0; url=${safeUrl}" />
  </noscript>
  <style>
    body {
      margin: 0;
      padding: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background-color: #0b0f19;
      color: #f3f4f6;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      text-align: center;
    }
    .wrapper {
      max-width: 480px;
      padding: 32px 24px;
    }
    .spinner {
      width: 36px;
      height: 36px;
      border: 3px solid rgba(255, 255, 255, 0.15);
      border-top-color: #3b82f6;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin: 0 auto 20px auto;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    h1 {
      font-size: 18px;
      font-weight: 600;
      margin: 0 0 8px 0;
    }
    p {
      font-size: 14px;
      color: #9ca3af;
      margin: 0 0 20px 0;
    }
    a {
      display: inline-block;
      padding: 10px 20px;
      background-color: #2563eb;
      color: #ffffff;
      text-decoration: none;      border-radius: 6px;
      font-size: 13px;
      font-weight: 500;
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="spinner"></div>
    <h1>${safeTitle}</h1>
    <p>Opening photo gallery...</p>
    <a href="${safeUrl}">Open Gallery</a>
  </div>
</body>
</html>`;
}

/**
 * Injects SEO metadata into built React application for app.fotoflow.co
 */
function renderAppPage(htmlTemplate, { title, description, image, destinationUrl }) {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImage = escapeHtml(image);
  const safeUrl = escapeHtml(destinationUrl);

  return htmlTemplate
    .replace(/<title>.*?<\/title>/g, `<title>${safeTitle}</title>`)
    .replace(/<meta property="og:title" content=".*?"\s*\/>/g, `<meta property="og:title" content="${safeTitle}"/>`)
    .replace(/<meta property="og:title" content=".*?"\s*>/g, `<meta property="og:title" content="${safeTitle}">`)
    .replace(/__DESCRIPTION__/g, safeDesc)
    .replace(/__IMAGE__/g, safeImage)
    .replace('</head>', `<meta property="og:url" content="${safeUrl}"/><link rel="canonical" href="${safeUrl}"/></head>`);
}

/**
 * serveGallery - v2 Cloud Function
 * Serves rich SEO previews and manages browser redirection between fotoflow.co and app.fotoflow.co
 */
exports.serveGallery = onRequest({
  concurrency: 80,
  memory: "256MiB",
  cors: true,
}, async (req, res) => {
  const { studioName, routeType, projectId, collectionId, queryString } = parseGalleryRequest(req);
  console.log(`[serveGallery] Handling: studio=${studioName}, project=${projectId}, route=${routeType}`);

  const isApp = isAppDomain(req);
  const isLegacyHost = isLegacyAppHost(req);
  const destinationUrl = buildDestinationUrl({ studioName, projectId, collectionId, queryString });

  // Handle legacy /share redirect
  if (routeType === 'share' && isApp && !isLegacyHost) {
    const targetPath = `/${studioName}/smart-gallery/${projectId}${collectionId ? `/${collectionId}` : ''}${queryString}`;
    return res.redirect(301, targetPath);
  }

  // Fetch gallery metadata from Firestore
  const metadata = await fetchGalleryMetadata(studioName, projectId, collectionId);

  // Server-side studio-status enforcement: deny blocked studios before
  // serving SEO/redirect content or the React app shell.
  if (metadata.blocked) {
    console.log(`[serveGallery] Blocked: studio=${studioName} reason=${metadata.blockReason}`);
    res.set('Cache-Control', 'no-store');
    return res.status(403).send(renderBlockedPage({
      title: metadata.blockReason === 'studio-suspended'
        ? 'This gallery is temporarily unavailable.'
        : 'This gallery is currently unavailable.',
    }));
  }

  // Legacy Firebase domains (fotoflow-studio.web.app) → canonical app domain.
  // Placed AFTER the blocked check so suspended/inactive studios still get
  // 403 on old links, and AFTER metadata fetch so logging stays intact.
  // destinationUrl already normalises /share → /smart-gallery and preserves
  // query strings, so old links land on the canonical gallery URL.
  if (isLegacyHost) {
    console.log(`[serveGallery] Legacy host redirect -> ${destinationUrl}`);
    res.set('Cache-Control', 'public, max-age=300, s-maxage=3600');
    return res.redirect(301, destinationUrl);
  }

  // When accessed via fotoflow.co, serve SEO metadata and instantly redirect browsers to app.fotoflow.co
  if (!isApp) {
    console.log(`[serveGallery] Serving SEO + redirect for fotoflow.co -> ${destinationUrl}`);
    const redirectHtml = renderRedirectPage({ ...metadata, destinationUrl });
    res.set('Cache-Control', 'public, max-age=300, s-maxage=3600');
    return res.status(200).send(redirectHtml);
  }

  // Otherwise, serve built React application on app domain with injected SEO metadata
  const indexPath = path.resolve(__dirname, './index.html');
  try {
    const htmlTemplate = fs.readFileSync(indexPath, 'utf8');
    const finalHtml = renderAppPage(htmlTemplate, { ...metadata, destinationUrl });
    res.set('Cache-Control', 'public, max-age=300, s-maxage=3600');
    return res.status(200).send(finalHtml);
  } catch (err) {
    console.error('[serveGallery] Error reading index.html:', err);
    return res.status(500).send('Application Error');
  }
});


// Public, read-only pricing catalogue. Checkout and subscription mutations are
// intentionally not exposed here; those require the authenticated billing
// domain and verified payment lifecycle in later PRs.
exports.getPublicPricingCatalogue = onCall({
  cors: true,
}, async () => {
  return getPublicPricingCatalogue();
});


// Authenticated billing preparation. This creates a quote-only operation record;
// it does not create a Razorpay order, invoice, subscription, or entitlement.
exports.prepareBillingOperation = onCall({
  cors: true,
}, async (request) => {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'Sign in to prepare billing.');
  }

  let input;
  try {
    input = validateBillingPreparationInput(request.data);
  } catch (error) {
    throw new HttpsError('invalid-argument', error.message);
  }

  const { uid } = request.auth;
  const plan = findPlan(input.planId);
  if (!plan || plan.type !== 'paid') {
    throw new HttpsError('failed-precondition', 'Select a supported paid plan.');
  }

  let price;
  try {
    price = calculatePriceBreakdown(plan.id, input.billingCycle);
  } catch (error) {
    throw new HttpsError('invalid-argument', error.message);
  }

  if (price.requiresCommercialApproval) {
    throw new HttpsError('failed-precondition', 'This plan requires commercial approval.');
  }

  const db = admin.firestore();
  const operationId = getBillingOperationId(uid, input.studioId, input.idempotencyKey);
  const operationRef = db.collection('billingOperations').doc(operationId);
  const studioRef = db.collection('studios').doc(input.studioId);
  const now = Date.now();

  try {
    const result = await db.runTransaction(async (transaction) => {
      const [studioSnapshot, operationSnapshot] = await Promise.all([
        transaction.get(studioRef),
        transaction.get(operationRef),
      ]);

      if (!studioSnapshot.exists) {
        throw new HttpsError('not-found', 'Studio not found.');
      }

      const studio = studioSnapshot.data();
      if (!isStudioOwner(studio, uid)) {
        throw new HttpsError('permission-denied', 'Only the studio owner can prepare billing.');
      }

      const studioStatus = String(studio.status || 'active').toLowerCase();
      if (['inactive', 'suspended'].includes(studioStatus)) {
        throw new HttpsError('failed-precondition', 'Billing is unavailable for this studio.');
      }

      if (operationSnapshot.exists) {
        const existing = operationSnapshot.data();
        if (
          existing.planId !== plan.id ||
          existing.billingCycle !== input.billingCycle
        ) {
          throw new HttpsError('already-exists', 'This idempotency key was used for a different billing request.');
        }
        return existing;
      }

      const operation = {
        schemaVersion: 1,
        operationId,
        studioId: input.studioId,
        userId: uid,
        planId: price.planId,
        billingCycle: price.billingCycle,
        catalogueVersion: price.catalogueVersion,
        price: {
          currency: price.currency,
          amountPaise: price.amountPaise,
          taxRateBps: price.taxRateBps,
          taxPaise: price.taxPaise,
          totalPaise: price.totalPaise,
          intervalMonths: price.intervalMonths,
        },
        status: 'quote_only',
        checkoutEnabled: false,
        provider: null,
        providerOrderId: null,
        providerSubscriptionId: null,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        expiresAt: admin.firestore.Timestamp.fromMillis(now + 15 * 60 * 1000),
      };

      transaction.create(operationRef, operation);
      return operation;
    });

    return {
      operationId: result.operationId,
      studioId: result.studioId,
      planId: result.planId,
      billingCycle: result.billingCycle,
      price: result.price,
      status: result.status,
      checkoutEnabled: false,
      message: 'Billing quote prepared. Payment checkout is not enabled yet.',
    };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error('[prepareBillingOperation] Failed to prepare billing operation:', error);
    throw new HttpsError('internal', 'Unable to prepare billing. Please try again.');
  }
});

// Razorpay webhook intake. This verifies and durably records provider events.
// It deliberately does not activate subscriptions or grant entitlements;
// those transitions require the later lifecycle processor.
exports.razorpayWebhook = onRequest({
  cors: false,
  maxInstances: 5,
  secrets: [RAZORPAY_WEBHOOK_SECRET],
}, async (req, res) => {
  if (req.method !== 'POST') {
    res.set('Allow', 'POST');
    return res.status(405).send('Method Not Allowed');
  }

  const rawBody = req.rawBody;
  const signature = req.get('X-Razorpay-Signature');
  const webhookSecret = RAZORPAY_WEBHOOK_SECRET.value();

  if (!webhookSecret || !verifyWebhookSignature({
    rawBody,
    signature,
    secret: webhookSecret,
  })) {
    return res.status(401).send('Invalid webhook signature');
  }

  const eventId = getWebhookEventId(req.headers);
  if (!eventId) {
    return res.status(400).send('Missing or invalid event ID');
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).send('Invalid webhook payload');
  }

  if (!payload || typeof payload.event !== 'string') {
    return res.status(400).send('Invalid webhook event');
  }

  const db = admin.firestore();
  const eventRef = db.collection('razorpayWebhookEvents').doc(eventId);
  const summary = getWebhookEventSummary(payload);
  const rawBodyHash = require('crypto').createHash('sha256').update(rawBody).digest('hex');

  try {
    const result = await db.runTransaction(async (transaction) => {
      const existing = await transaction.get(eventRef);
      if (existing.exists) return 'duplicate';

      transaction.create(eventRef, {
        provider: 'razorpay',
        eventId,
        ...summary,
        rawBodyHash,
        processingStatus: 'received',
        receivedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return 'received';
    });

    // A duplicate delivery is acknowledged only after the original event
    // has been durably recorded. No client-controlled payment status is trusted.
    return res.status(200).json({ received: true, duplicate: result === 'duplicate' });
  } catch (error) {
    console.error('[razorpayWebhook] Event persistence failed:', error);
    return res.status(500).send('Webhook processing unavailable');
  }
});
