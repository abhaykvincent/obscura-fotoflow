# FotoFlow Pricing & Payment Integration — Draft

> **Status:** Draft for product, finance, and engineering review  
> **Target market:** India first  
> **Target branch:** `develop-alpha`  
> **Scope:** Pricing policy, plan packaging, billing ladder, GST presentation, and Razorpay integration requirements.  
>
> This document records a proposed commercial model. Prices and entitlements are not production-approved until unit economics, product capabilities, tax configuration, and Razorpay implementation are validated.

## 1. Executive summary

FotoFlow will launch with three paid plans and three billing cycles. The pricing strategy balances affordability for individual photographers, a compelling upgrade to Pro, and predictable expansion for established studios.

- **Starter:** entry plan for an individual photographer.
- **Pro:** recommended plan for a growing photographer.
- **Studio:** premium plan for a small photography business with a team.
- **Billing:** monthly, quarterly, and yearly.
- **Tax:** 18% GST added to the displayed base subscription price at checkout, subject to applicable tax treatment.
- **Market:** India first; international pricing is outside this draft.
- **Team seats:** fixed included seats; proposed limits require product and cost validation.

## 2. Draft India pricing

All prices below are in INR and **exclude GST**. GST is added at checkout.

| Plan | Storage | Monthly | Quarterly | Yearly |
|---|---:|---:|---:|---:|
| Starter | 100 GB | ₹599 | ₹1,599 | ₹5,499 |
| Pro | 1 TB | ₹1,197 | ₹2,997 | ₹9,999 |
| Studio | 3 TB | ₹2,500 | ₹6,500 | ₹22,000 |

### 2.1 Effective monthly price

| Plan | Monthly billing | Quarterly equivalent | Yearly equivalent |
|---|---:|---:|---:|
| Starter | ₹599/mo | ₹533/mo | ₹458.25/mo |
| Pro | ₹1,197/mo | ₹999/mo | ₹833.25/mo |
| Studio | ₹2,500/mo | ₹2,166.67/mo | ₹1,833.33/mo |

Effective monthly figures are explanatory only. The customer is charged the full cycle amount upfront.

### 2.2 Savings versus monthly billing

Savings compare the quarterly or yearly charge with paying the monthly price for the same duration.

| Plan | Quarterly saving | Yearly saving |
|---|---:|---:|
| Starter | 11.0% | 23.5% |
| Pro | 16.5% | 30.4% |
| Studio | 13.3% | 26.7% |

The annual plan should be presented as **Best value**. Quarterly should be presented as a meaningful commitment discount. Monthly remains available as the flexible option.

## 3. GST and checkout presentation

### 3.1 Customer-facing price disclosure

Pricing cards should show the base subscription price and clearly disclose **+18% GST**. Do not imply that the displayed base price is the final payable amount.

Before payment, show a clear order summary containing:

1. Plan and billing cycle.
2. Subscription base amount.
3. GST rate and tax amount.
4. Total amount payable.
5. Billing frequency and renewal date/terms.
6. Applicable cancellation and refund terms.

### 3.2 Illustrative checkout totals

The following amounts assume an 18% tax rate and are rounded to the nearest rupee for display. Payment calculations should retain paise precision.

| Plan | Monthly total | Quarterly total | Yearly total |
|---|---:|---:|---:|
| Starter | ₹707 | ₹1,887 | ₹6,489 |
| Pro | ₹1,412 | ₹3,536 | ₹11,799 |
| Studio | ₹2,950 | ₹7,670 | ₹25,960 |

Example — Pro yearly:

- Base subscription: ₹9,999.00
- GST at 18%: ₹1,799.82
- Total: ₹11,798.82

**Tax implementation must be reviewed before launch.** Confirm the correct GST registration, place-of-supply, customer/business details, invoice fields, tax rate, and whether any special treatment applies to the transaction. Do not hard-code tax assumptions as a substitute for tax advice. Razorpay tax configuration and the application's invoice calculation must agree.

## 4. Proposed plan packaging

The following is a packaging proposal, not a verified list of existing production entitlements. Only ship or advertise capabilities that are implemented and tested.

| Entitlement | Starter | Pro | Studio |
|---|---:|---:|---:|
| Storage quota | 100 GB | 1 TB | 3 TB |
| Included team seats | 1 | 2 | 5 |
| Intended customer | Individual | Growing photographer | Small studio |
| Pricing-page emphasis | Get organised | Grow your workflow | Run your studio |

### Packaging principles

- Starter is designed for one photographer.
- Pro supports a photographer and one collaborator.
- Studio supports a small team.
- Included seats are fixed, not unlimited.
- Additional seats and storage may be considered as future paid add-ons, after entitlement and cost modelling.
- Define precisely whether the seat count includes the owner/admin. Do not implement seat enforcement until this is settled.
- Define what happens when a customer downgrades below their current storage or seat usage.

## 5. Pricing page requirements

- Provide a three-way billing selector: Monthly, Quarterly, Yearly.
- Default to Yearly only if the default is clear and does not obscure other options.
- Keep all three billing choices equally accessible.
- Highlight Pro as the recommended plan.
- Label Yearly as Best value and show the saving against monthly billing.
- Show the actual amount charged for the selected cycle.
- Show effective monthly pricing only as secondary explanatory text.
- Display `+18% GST` near prices and show the exact tax breakdown before payment.
- State that quarterly and yearly amounts are charged upfront for the full period.
- Avoid misleading crossed-out prices or claims of savings that are not calculated from the actual monthly equivalent.
- Keep plan features and limits consistent with server-enforced entitlements.

## 6. Razorpay integration requirements

This section defines the expected integration behaviour. Confirm the exact Razorpay product and API flow against the account's enabled capabilities before implementation.

### 6.1 Plan and billing catalogue

Create a stable internal plan catalogue. Do not use displayed price strings as identifiers.

Suggested internal identifiers:

| Internal plan key | Cycle | Base amount (INR) |
|---|---|---:|
| starter_monthly | Monthly | 599 |
| starter_quarterly | Quarterly | 1599 |
| starter_yearly | Yearly | 5499 |
| pro_monthly | Monthly | 1197 |
| pro_quarterly | Quarterly | 2997 |
| pro_yearly | Yearly | 9999 |
| studio_monthly | Monthly | 2500 |
| studio_quarterly | Quarterly | 6500 |
| studio_yearly | Yearly | 22000 |

Maintain a server-side mapping from each internal key to the corresponding Razorpay plan/subscription configuration. Store provider IDs in environment-specific configuration or protected server-side records, never in client-controlled plan definitions.

### 6.2 Billing interval

Configure the provider billing interval to match the selected cycle:

- Monthly: every 1 month.
- Quarterly: every 3 months.
- Yearly: every 12 months.

Verify provider support for the intended interval, start date, trial behaviour, charge timing, and renewal semantics. Do not assume that a one-time payment link is equivalent to a recurring subscription.

### 6.3 Server-authoritative checkout

The client may request a plan key and billing cycle, but must not determine the amount charged.

Recommended flow:

1. Authenticated client requests checkout for an allowed internal plan key.
2. Backend validates the user, studio, current subscription state, and plan availability.
3. Backend loads the authoritative base price and tax configuration.
4. Backend creates the appropriate Razorpay order or subscription using server-side credentials.
5. Backend returns only the checkout details needed by the client.
6. Client completes the provider checkout.
7. Backend verifies the provider response and relies on verified webhooks for durable subscription state.
8. Backend updates the studio's subscription and entitlement records only after successful verification.

Never trust a client-supplied amount, plan entitlement, payment status, or subscription status.

### 6.4 Payment and subscription state

Model payment state separately from subscription state. At minimum, handle:

- Created / pending
- Authorized, where applicable
- Captured / paid
- Failed
- Cancelled
- Refunded / partially refunded
- Subscription active
- Subscription pending
- Subscription halted or past due
- Subscription cancelled
- Subscription completed, where applicable

Define how grace periods, failed renewals, retries, cancellation at period end, immediate cancellation, refunds, and plan changes affect access.

### 6.5 Webhook handling

- Verify webhook signatures on the server using the configured webhook secret.
- Process events idempotently; provider retries must not duplicate entitlements, invoices, or usage changes.
- Persist provider event identifiers and processing outcomes.
- Handle out-of-order events safely by reconciling against provider state where necessary.
- Acknowledge valid events promptly and process heavier work asynchronously where appropriate.
- Never grant paid access based only on a browser redirect or client callback.
- Log enough information to investigate payment issues without logging secrets or sensitive payment credentials.

Select the exact webhook events after confirming the Razorpay integration flow. Document event-to-state transitions in the implementation PR.

### 6.6 Security and data handling

- Keep Razorpay secret keys and webhook secrets in server-side secret storage.
- Never bundle secret credentials in the React application.
- Verify ownership and authorization for every subscription and studio mutation.
- Prevent users from changing another studio's plan or payment state.
- Do not store card numbers, CVV, or other raw payment credentials.
- Validate all provider IDs and webhook payloads.
- Add audit records for subscription and entitlement changes.

## 7. Subscription and entitlement rules to define

Before implementation, agree on:

- Whether a new subscription starts immediately or at a scheduled date.
- Whether upgrades are immediate and prorated.
- Whether downgrades apply immediately or at the next renewal.
- How unused prepaid time is handled.
- Whether cancellation stops renewal or ends access immediately.
- Failed renewal retry and grace-period policy.
- Refund and dispute handling.
- Storage over-quota behaviour.
- Seat over-limit behaviour.
- Whether archived project data counts toward the storage quota.
- How plan changes affect existing projects and client galleries.

Entitlements must be enforced by trusted backend logic and security rules, not only by hiding UI controls.

## 8. Financial validation before approval

The proposed prices are not approved until the CFO/engineering review models contribution margin under realistic usage.

Model at least three usage profiles for each paid tier:

| Profile | Storage usage | Delivery traffic | Purpose |
|---|---|---|---|
| Light | Low | Low | Lower-cost customer |
| Typical | Expected average | Expected average | Target gross margin |
| Heavy | Near plan quota | High | Cost and abuse boundary |

Include:

- Object storage and operations.
- CDN bandwidth, cache hit rate, and cache misses.
- Original-image delivery.
- Image transformation and processing.
- Firebase/GCS operations and backfill.
- Payment processing fees.
- GST accounting treatment.
- Support and operational costs.
- Refunds, disputes, and failed payments.

**Suggested target:** 75–80% gross margin at typical usage, subject to a measured cost model. Define acceptable heavy-user margin and safeguards before launch. Storage quota alone is not a sufficient cost predictor; delivery traffic must be modelled separately.

## 9. India-first launch scope

For the first release:

- Launch and validate INR pricing for Indian customers.
- Configure Razorpay for the supported Indian payment methods and subscription capabilities.
- Confirm recurring-payment authorisation and mandate requirements for the chosen payment flow.
- Confirm GST collection, invoicing, and reconciliation with a qualified tax professional.
- Keep currency and tax logic extensible, but do not launch USD pricing until international tax, payment, and support requirements are reviewed.

## 10. Approval checklist

### Commercial

- [ ] Validate all nine prices against customer research and competitor benchmarks.
- [ ] Approve quarterly and yearly discount levels.
- [ ] Confirm whether the Pro plan is the primary conversion target.
- [ ] Confirm the included seat counts and owner-seat treatment.
- [ ] Approve add-on strategy or explicitly defer it.

### Finance and tax

- [ ] Validate infrastructure unit economics for light, typical, and heavy usage.
- [ ] Confirm payment fees and expected gross margin.
- [ ] Confirm GST configuration and invoice requirements.
- [ ] Confirm rounding and paise handling.

### Engineering

- [ ] Confirm Razorpay account capabilities and the appropriate API flow.
- [ ] Create server-side plan-to-provider mappings.
- [ ] Implement server-authoritative checkout.
- [ ] Implement signed, idempotent webhook processing.
- [ ] Implement subscription lifecycle and entitlement transitions.
- [ ] Test payment success, failure, duplicate webhook, renewal, cancellation, refund, and plan-change paths.
- [ ] Verify secrets are never exposed to the client.

### Product and launch

- [ ] Verify every advertised feature exists in production.
- [ ] Implement storage and seat enforcement.
- [ ] Show GST and total payable before checkout.
- [ ] Publish clear renewal, cancellation, and refund terms.
- [ ] Complete end-to-end test payments before enabling live mode.

## 11. Decision log

| Decision | Current direction | Status |
|---|---|---|
| Primary market | India first | Confirmed |
| Currency | INR | Confirmed for initial scope |
| GST display | 18% added at checkout | Confirmed direction; tax review required |
| Billing cycles | Monthly, quarterly, yearly | Confirmed |
| Billing incentives | Quarterly and yearly encouraged; yearly strongest | Confirmed |
| Team seats | Fixed included seats | Confirmed policy |
| Seat quantities | Starter 1, Pro 2, Studio 5 | Proposed; validate |
| Positioning | Balanced value and profitability | Confirmed |
| Recommended plan | Pro | Proposed |
| Prices | Matrix in Section 2 | Draft; financial approval pending |
| Gross margin target | 75–80% at typical usage | Proposed target; validate |

---

**Approval principle:** This document is a pricing and integration specification, not permission to activate live billing. Do not enable production subscriptions until commercial, tax, security, and end-to-end payment checks are complete.
