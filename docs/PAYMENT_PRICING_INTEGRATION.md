# FotoFlow Pricing, Subscription & Payment Integration

> **Status:** Engineering specification — implementation in progress
> **Repository:** `abhaykvincent/obscura-fotoflow`
> **Mainline:** `develop-alpha`
> **Documentation branch:** `docs/payment-pricing-integration`
> **Market / currency:** India first / INR
> **Tax assumption:** 18% GST, subject to finance and tax validation
> **Scope:** Existing pricing UI, commercial catalogue, checkout, recurring billing, subscription lifecycle, entitlements, migration, operations and staged PR plan.

## 1. Product decisions and constraints

- Keep the existing public plan names: **Free, Freelancer, Studio, Enterprise**. Do not introduce Starter, Pro or other replacement names.
- Preserve the **Free** plan and its existing customer records/identifiers. PR1 must not silently change Free entitlements.
- Offer **Monthly, Quarterly and Yearly** billing for paid tiers.
- Show base prices in the pricing UI with a clear `+18% GST` disclosure; checkout must show the exact tax and total.
- Store money as integer paise in application/provider payloads. Never parse formatted display strings as amounts.
- The server is the source of truth for prices, tax, plan eligibility, payment state and entitlements.
- Existing subscription records, invoices, studio fields and historical plan identifiers must remain readable during migration.
- Pricing-page implementation and payment activation are separate milestones. PR1 does not enable live billing.

## 2. Commercial catalogue (proposed)

All amounts are INR, **excluding GST**. Proposed prices are not production-approved until unit economics, customer validation and tax review are complete.

| Existing plan name | Storage target | Monthly | Quarterly | Yearly |
|---|---:|---:|---:|---:|
| Free | Preserve current entitlement | ₹0 | — | — |
| Freelancer | 100 GB | ₹599 | ₹1,599 | ₹5,499 |
| Studio | 1 TB | ₹1,197 | ₹2,997 | ₹9,999 |
| Enterprise | 3 TB | ₹2,500 | ₹6,500 | ₹22,000 |

**Important existing-state differences to resolve before checkout:**
- `src/data/plans.js` currently displays Free as 15 GB, Freelancer as ₹899/month and ₹7,990/year, Studio as 1,024 GB and ₹1,799/month / ₹15,990/year, and Enterprise as 10,240 GB with ₹5,000+ / ₹51,110+ and contact-sales behaviour.
- `src/firebase/functions/subscription.js` contains a separate static mapping: Core/free 5,000 storage units; Freelancer ₹980/month / ₹8,000/year; Studio ₹1,020/month / ₹10,200/year; Company ₹5,000/month / ₹50,000/year. Its identifiers and names differ from the UI.
- The current public Free card and the product entitlement policy are not yet aligned. Do not replace existing Free limits (including project, photo, collection and storage caps) until a deliberate product decision and migration plan are approved.
- Enterprise currently behaves as contact-sales and maps to legacy Company in parts of the subscription code. Decide whether the proposed fixed 3 TB price replaces that sales flow or whether Enterprise remains custom. PR1 can present the proposed catalogue but must not activate a charge.

### 2.1 Customer price display

| Plan | Monthly incl. GST | Quarterly incl. GST | Yearly incl. GST |
|---|---:|---:|---:|
| Freelancer | ₹707 | ₹1,887 | ₹6,489 |
| Studio | ₹1,412 | ₹3,536 | ₹11,799 |
| Enterprise | ₹2,950 | ₹7,670 | ₹25,960 |

Exact calculation examples must retain paise precision: Freelancer base ₹5,499 + GST ₹989.82 = ₹6,488.82; display rounding is a presentation rule, not a stored amount.

Show the selected cycle's **full upfront charge** as the primary price and effective monthly equivalent as secondary context. Yearly is the strongest value incentive; quarterly is a meaningful intermediate commitment. All three cycles remain selectable. Studio is the recommended card in the current direction, subject to validation.

## 3. Upgrade journey

The preferred lifecycle is a guided path, not a restriction on customer choice:

**Freelancer Monthly → Freelancer Quarterly → Studio Quarterly → Studio Yearly → Enterprise Yearly**

Every supported plan/cycle combination remains purchasable. The UI may explain savings and recommend a next step, but must not hide alternatives or force this sequence.

## 4. Existing application audit

### Pricing UI

- `src/data/plans.js` is the visible catalogue. It stores formatted price strings and has only monthly/yearly values.
- `src/components/Subscription/Subscription.jsx` uses a two-option monthly/annual selector. The annual selection is stored as `annually`, while card logic reads `yearlyPrice`.
- `src/components/Subscription/PlanCard.jsx` formats and selects legacy display values, calls `changeSubscriptionPlan` from the browser, and renders hardcoded Razorpay payment-button IDs for existing plans.
- `src/components/Subscription/UpgradeModal.jsx` reuses PlanCard but does not currently pass the pricing page's billing-cycle state.
- `src/components/Subscription/RazorpayButton.jsx` injects Razorpay's hosted payment-button script with hardcoded provider IDs. It is not a complete server-authoritative recurring checkout flow.

### Subscription and billing data

- `src/firebase/functions/subscription.js` has a second static plan catalogue and a client-side `changeSubscriptionPlan` flow.
- The existing change flow writes subscription and invoice documents from the client, calculates a charge/proration, has the Razorpay charge path commented out, and can update plan state without verified payment. It also sets `autoRenew:false` and has no quarterly date handling.
- Existing reads use `studios/{studioId}`, `subscriptions/{subscriptionId}`, and `invoices/{invoiceId}`. Studio fields include `planName`, `subscriptionId`, `subscriptionHistory` and storage quota. Legacy field spelling includes `paymentRecived`.
- `src/app/slices/studioSlice.js` contains billing fields such as `razorpayCustomerId`, `razorpaySubscriptionId`, `planId`, `status`, `currentPeriodEnd`, `trialEnd`, `cancelAtPeriodEnd`, `quantity` and `subscriptionHistory`.
- `src/firebase/functions/pricing.js` and Admin Pricing manage Firestore `pricings` custom pricing groups. This is separate from the static public catalogue and subscription mapping.

### Required architecture change

Converge public plan presentation, backend price resolution and admin management on a versioned canonical catalogue. Keep legacy records readable through an explicit mapping layer. Do not let Firestore custom pricing groups silently override public prices.

## 5. Target architecture

**Pricing catalogue → Pricing UI → Authenticated checkout request → Server validation → Razorpay order/subscription → Verified webhook → Subscription state → Entitlements → Invoice/history**

### Canonical plan model

Use stable IDs and structured values. Example shape (illustrative; exact schema is part of PR1):

```js
{
  id: "freelancer",
  name: "Freelancer",
  type: "paid",
  entitlements: { storageBytes: 100 * 1024 ** 3 },
  prices: {
    monthly: { amountPaise: 59900, intervalMonths: 1 },
    quarterly: { amountPaise: 159900, intervalMonths: 3 },
    yearly: { amountPaise: 549900, intervalMonths: 12 }
  },
  currency: "INR",
  taxCode: "GST_STANDARD"
}
```

Use exact integer storage units (bytes) and paise. Separate display metadata from entitlement and billing values. Keep provider plan IDs in server-only configuration.

## 6. Checkout and Razorpay

1. Client sends only an internal plan ID and billing cycle.
2. Backend authenticates the user and verifies studio ownership/role.
3. Backend loads canonical price, tax policy and current subscription state.
4. Backend creates the supported Razorpay order or subscription using server credentials.
5. Backend returns minimum required checkout data.
6. Client opens Razorpay checkout.
7. Backend verifies signature and provider identifiers.
8. A signed webhook is the durable source of payment/subscription lifecycle changes.
9. Only verified backend transitions can activate paid entitlements.

Do not assume a one-time order is equivalent to recurring subscription billing. Confirm the Razorpay account's enabled subscription product, interval support, mandate/authorisation behaviour, UPI recurring support, start date and renewal semantics before choosing the flow.

### Security requirements

- Razorpay key secret and webhook secret stay in server-side secret storage.
- Never trust client amounts, tax, entitlement, payment status or subscription status.
- Verify studio ownership and authorization on every mutation.
- Verify webhook signatures against the raw request body as required by the provider.
- Persist provider event IDs and process events idempotently.
- Handle duplicate and out-of-order events safely; reconcile provider state when necessary.
- Do not store card number, CVV or raw payment credentials.
- Log useful payment references without secrets or sensitive credentials.
- Restrict client writes to subscription, invoice, billing and entitlement fields. Use trusted Cloud Functions/Admin SDK paths.

## 7. Lifecycle and business rules

| Scenario | Target behaviour |
|---|---|
| New paid subscription | Pending until verified payment/activation; then grant entitlements |
| Free plan | No payment; preserve existing free access and records |
| Upgrade | Immediate after payment confirmation; define fair proration/credit policy |
| Downgrade | Schedule for next renewal; warn about storage/seats above new limits |
| Cancel | Stop renewal; access remains until paid-through date unless policy says otherwise |
| Renewal success | Extend period and issue/reconcile invoice |
| Renewal failure | Past-due state, provider retries, defined grace period and notices |
| Refund / dispute | Reconcile payment and entitlement state with auditable actions |
| Expiry | Apply documented restrictions without deleting customer data |
| Over-quota | Block new uploads or apply an explicit grace policy; never silently delete files |

Still to approve: proration rules, retry schedule, grace duration, refund policy, cancellation timing, downgrade handling, seat limits and archived-data accounting. Existing 30-day storage grace logic must be reviewed rather than assumed correct.

## 8. Entitlements and storage

Entitlements must be enforced by backend logic and Firebase security rules, not only by hiding UI controls. Define and test:
- Storage quota and exact byte accounting.
- Project creation limits and billing-period reset semantics.
- Collections, photo counts, team seats and feature flags.
- Whether archived projects count toward quota.
- Upload behaviour when over quota and after downgrade.
- Owner/admin inclusion in seat count.
- Existing project/gallery access after expiry or cancellation.
- Add-on storage/seats only after a separate cost and enforcement design.

## 9. Data migration and compatibility

- Inventory all current plan IDs and aliases: Core / core-free / Free, Freelancer, Studio, Company / Enterprise.
- Preserve subscription and invoice documents; never rewrite historical invoice amounts to current catalogue prices.
- Store an immutable plan/price snapshot on each invoice and subscription period.
- Add a versioned mapping from legacy IDs and plan names to canonical IDs.
- Reconcile each studio's `planName`, `subscriptionId`, `subscriptionHistory`, `usage.storage.quota` and nested `billing` fields.
- Make migration idempotent, dry-run capable, logged and reversible where possible.
- Do not auto-charge or silently move an existing customer to a new paid plan.
- Test representative legacy records, including free, paid, expired, trial and custom Enterprise cases.

## 10. Admin and operations

Separate four concerns:
1. **Public catalogue:** customer-visible plan names, entitlements and prices.
2. **Custom offers:** manually negotiated studio-specific terms, with explicit scope and expiry.
3. **Subscription operations:** view state, period, plan, customer and provider references; audited manual corrections.
4. **Payment operations:** payments, refunds, disputes, webhook failures and reconciliation.
Admin changes require authorization, audit history and validation. Public prices should be versioned and effective-dated. Avoid mutating historical invoice snapshots.

## 11. Delivery plan — PR sequence

### PR 0 — Specification and baseline audit (this document)
- Record commercial direction, existing implementation gaps, lifecycle rules, architecture and migration requirements.
- Confirm plan names and retain Free.
- Identify open decisions and prevent payment activation before controls are ready.

### PR 1 — Canonical Pricing Catalogue & Frontend
**Branch:** `feat/pricing-catalogue-frontend` from `develop-alpha`.
- Replace duplicated display-price literals with one structured frontend catalogue.
- Preserve Free and the existing names Free / Freelancer / Studio / Enterprise.
- Add Monthly / Quarterly / Yearly selection for paid tiers.
- Display cycle total, effective monthly equivalent, savings and GST disclosure.
- Keep Studio recommended; make all cycles accessible.
- Remove unsafe client-side subscription mutation and hardcoded Razorpay buttons from the pricing-card path. Use a clearly non-live CTA until checkout PRs are ready.
- Keep legacy subscription records and backend untouched in this PR.
- Update pricing page and upgrade modal consistently.
- Add unit/component coverage for cycle selection, price math, GST display, Free card and Enterprise behaviour.
**Acceptance:** no payment is initiated; no client-side subscription record is changed; all displayed prices derive from the catalogue; responsive layout remains usable.

### PR 2 — Server Billing Domain and Canonical Backend Catalogue
- Introduce server-side canonical plan/price definitions and versioning.
- Add callable/HTTP endpoints for checkout preparation and subscription operations.
- Add authorization, validation, structured errors and audit records.
- Define Firestore schema and restrict direct client writes.
- Keep provider credentials server-side.
**Acceptance:** backend independently resolves the correct price and entitlement for every valid plan/cycle; invalid or unauthorized requests fail safely.

### PR 3 — Razorpay Checkout and Webhooks
- Confirm Razorpay product/API and mandate support.
- Implement server-created order/subscription and client checkout handoff.
- Verify payment signatures.
- Add signed, idempotent webhook endpoint and event ledger.
- Map provider events to payment and subscription states.
- Test success, failure, duplicate, replay, out-of-order and renewal events.
**Acceptance:** paid access cannot be granted by browser callback alone; duplicate webhook delivery cannot duplicate invoices or entitlements.

### PR 4 — Subscription Lifecycle and Entitlement Enforcement
- Implement upgrade, downgrade, cancellation, renewal, expiry, refund and grace-period rules.
- Implement storage/project/collection/seat/feature enforcement.
- Add over-quota and downgrade user experiences.
- Ensure backend and security rules enforce access.
**Acceptance:** lifecycle tests demonstrate correct access before, during and after every state transition.

### PR 5 — Billing History, Invoices and Admin Operations
- Improve subscription overview and billing history.
- Show invoices, payment status, provider references and tax breakdown.
- Add safe admin views/actions for catalogue, custom offers, subscription and payment operations.
- Add audit trail and reconciliation tools.
**Acceptance:** customer and admin views agree with verified backend records; all manual changes are auditable.

### PR 6 — Migration, QA and Production Readiness
- Run read-only inventory and dry-run migration.
- Migrate/map legacy identifiers without altering historical invoices.
- Run end-to-end sandbox tests and security review.
- Validate GST invoice fields, payment fees, refund/dispute handling and reconciliation.
- Configure alerts, webhook retry monitoring and operational runbooks.
- Enable live mode only after explicit commercial, tax, security and product sign-off.
**Acceptance:** migration is repeatable and verified; rollback/incident procedures exist; live launch checklist is signed off.

## 12. PR1 implementation checklist

- [ ] Create branch from current `develop-alpha`.
- [ ] Define canonical frontend plan IDs, names, storage and integer paise prices.
- [ ] Preserve current Free plan and feature text; flag unresolved Free quota alignment.
- [ ] Add quarterly option and standardize cycle identifiers to `monthly`, `quarterly`, `yearly`.
- [ ] Calculate GST and total display consistently without floating-point currency drift.
- [ ] Update pricing cards and upgrade modal to use the same catalogue/cycle.
- [ ] Replace active payment buttons and browser-side plan mutation with non-live checkout placeholder.
- [ ] Keep Enterprise sales/custom status explicit until fixed public pricing is approved.
- [ ] Add tests and run production build.
- [ ] Open PR targeting `develop-alpha`; do not merge without review.

## 13. Financial, tax and launch validation

Model light, typical and heavy usage for every paid plan. Include storage class, object operations, CDN egress/cache misses, original-image delivery, transformations, Firebase/GCS operations, payment fees, support, refunds and disputes. Storage alone does not predict delivery cost. A 75–80% gross-margin target at typical usage is a proposal, not a verified outcome.

Before live billing:
- Validate price and discount ladder with customers and cost data.
- Confirm GST registration, place of supply, customer/business fields, invoice numbering and tax treatment with a qualified tax professional.
- Confirm Razorpay fees, supported payment methods, recurring mandate behaviour and settlement reconciliation.
- Publish renewal, cancellation, refund and data-retention terms.
- Test sandbox success/failure, renewal, cancellation, refund, duplicate webhook, dispute and recovery paths.
- Confirm secrets, Firestore rules, Functions permissions, logs, monitoring and incident response.

## 14. Decision register

| Topic | Direction | Status |
|---|---|---|
| Plan names | Free, Freelancer, Studio, Enterprise | Confirmed |
| Free plan | Retain existing plan and records | Confirmed |
| Paid storage | 100 GB / 1 TB / 3 TB | Proposed |
| Paid prices | Section 2 | Proposed; validate economics |
| Billing cycles | Monthly / Quarterly / Yearly | Confirmed direction |
| Recommended tier | Studio | Proposed |
| GST | 18% display and checkout assumption | Tax review required |
| Enterprise | Fixed public price vs contact-sales | Open |
| Free entitlement mismatch | Existing UI vs product policy | Open; preserve current behaviour in PR1 |
| Team seats | Existing feature text vs proposed limits | Open; do not enforce until approved |
| Proration / grace / refund | Explicit lifecycle policy | Open |
| Razorpay recurring capability | Confirm exact account/API support | Open |

**Release rule:** this specification does not authorize live billing. Do not enable production payments until commercial, tax, security, entitlement, migration and end-to-end checks are complete.


## 15. GitHub execution tracking

| PR | Branch | Scope | Status |
|---|---|---|---|
| [#30 — Pricing and payment integration specification](https://github.com/abhaykvincent/obscura-fotoflow/pull/30) | `docs/payment-pricing-integration` | This specification, current-state audit and PR0–PR6 plan | Open |
| [#31 — Canonical pricing catalogue and three billing cycles](https://github.com/abhaykvincent/obscura-fotoflow/pull/31) | `feat/pricing-catalogue-frontend` from `develop-alpha` | PR1 frontend catalogue, billing-cycle UI, tax display and tests | Draft |

**PR1 validation note:** source changes and Jest coverage have been committed to the PR branch. Build and test execution still need to be run in a repository environment before the draft can be marked ready for review. PR1 deliberately does not connect live Razorpay checkout or mutate subscription records.


### PR2 — Server-side Pricing Catalogue Foundation

[PR #32](https://github.com/abhaykvincent/obscura-fotoflow/pull/32) — `feat/server-pricing-catalogue` → `session/206` (draft)

- Adds a versioned server-side catalogue, canonical plan IDs and legacy aliases.
- Uses integer paise for prices and bytes for storage.
- Adds a read-only Firebase callable for the public catalogue.
- Adds server-side GST breakdown logic and Node built-in tests.
- Does not create Razorpay payments or mutate subscription, invoice or studio records.
- Checkout remains disabled; client-side subscription mutation and Firestore rule hardening remain later prerequisites.
- Run `cd functions && npm run test:billing` and emulator validation before review.


### PR3 — Authenticated Billing Operations & Secure Payment Preparation

**Branch:** `feat/authenticated-billing-preparation` from `session/206`.

- Adds `prepareBillingOperation`, a Firebase callable that requires an authenticated Firebase user.
- Authorizes the recorded `studios/{studioId}.ownerId` only. Team roles are deliberately not inferred until the repository's membership model is formally verified.
- Accepts only `studioId`, `planId`, `billingCycle` and a client-generated `idempotencyKey`; rejects client-supplied prices, tax, entitlements and provider fields.
- Resolves price and GST from the PR2 server catalogue and persists an immutable price snapshot in `billingOperations/{operationId}`.
- Scopes idempotency to the authenticated UID + studio + idempotency key. Reusing a key with a different plan/cycle is rejected.
- Creates a short-lived `quote_only` operation (15-minute expiry). The catalogue currently has checkout disabled, so the callable does not create a Razorpay order or subscription.
- Does not write subscription, invoice, studio billing or entitlement documents.
- Adds unit tests for input allowlisting, malformed requests, idempotency scoping and owner authorization.

**Important boundary:** this PR is secure payment preparation only. It is not checkout, payment confirmation, subscription activation or entitlement enforcement. Razorpay remains disabled.

**Validation:** run `cd functions && npm run test:billing`, then Functions emulator tests. Confirm Firestore rules do not grant clients write access to `billingOperations`; Admin SDK writes bypass rules, but client access should remain denied. Validate the deployed studio ownership field before production rollout.

### PR4 — Razorpay Subscription Webhook Security Foundation

**Branch:** `feat/razorpay-subscription-infrastructure`, stacked on `feat/authenticated-billing-preparation` (PR #33).

**Implementation in this PR**
- Adds isolated HMAC-SHA256 utilities for Razorpay subscription checkout signatures and webhook signatures.
- Subscription checkout signature verification uses Razorpay's documented `payment_id|subscription_id` payload order. The subscription ID must be loaded from the server-side billing operation; a client-supplied ID is not authoritative.
- Adds a Firebase HTTPS webhook endpoint using the exact `req.rawBody` bytes and the `X-Razorpay-Signature` header.
- Requires `X-Razorpay-Event-Id`; stores a minimal event summary and raw-body hash in `razorpayWebhookEvents/{eventId}`.
- Uses a Firestore transaction to make event intake idempotent. Duplicate event IDs are acknowledged without creating another record.
- Restricts client read/write access to `razorpayWebhookEvents`, including the overlapping catch-all rule.
- Adds Node tests for subscription signature ordering, constant-time comparison, raw-body webhook validation, event-ID validation and payload summarisation.

**Secrets**
- Configure Firebase Functions secret `RAZORPAY_WEBHOOK_SECRET` before deploying the webhook function.
- Never place the webhook secret in frontend configuration or source control.

**Important boundary**
- This is a verified webhook intake and event-ledger foundation only.
- It does not create Razorpay plans or subscriptions, open Checkout, confirm a captured payment, activate subscriptions, issue invoices or grant entitlements.
- The canonical catalogue still has `checkoutEnabled: false`; no live payment path is enabled.
- Event records enter `processingStatus: received`. A later lifecycle processor must implement verified, idempotent state transitions and safe handling of out-of-order events.
- The recurring billing term count, tax treatment in Razorpay plan amounts, mandate behaviour and provider plan-ID provisioning still require explicit decisions and sandbox validation.

**Validation**
- Run `cd functions && npm run test:billing`.
- Run Functions and Firestore Emulator tests, including duplicate event delivery and invalid signatures.
- Configure a Razorpay test-mode webhook and confirm raw-body verification.
- No tests or emulator checks were executed during this GitHub editing session.
