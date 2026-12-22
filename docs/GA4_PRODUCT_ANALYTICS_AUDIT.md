# FotoFlow GA4 product analytics audit

**Audit baseline:** `develop-alpha`  
**Scope:** photographer workspace, onboarding/auth, project lifecycle, upload/storage, client galleries, selection, billing, marketing and reliability.  
**Purpose:** answer activation, adoption, retention, conversion, client experience and infrastructure-efficiency questions—not collect every click.

## Audit findings

- Firebase Analytics and a shared `trackEvent` helper already exist in `src/analytics/utils.js`.
- Existing event calls cover parts of login, onboarding, studio/project/event creation, gallery viewing/loading/downloads, image downloads, referral validation and financial records.
- Tracking is fragmented across components; there is no single event catalogue or documented parameter contract.
- `trackEvent` previously forwarded arbitrary parameters. Some call sites pass emails, referral codes, studio names/domains and IDs. This is a privacy and data-quality risk.
- `setUserType` is already used for Photographer, Client and Guest. Keep user properties coarse and non-identifying.
- The admin Analytics tab is a separate Firestore-derived reporting surface; it is not proof that the corresponding GA4 events exist.
- Marketing is a separate Vite app. Confirm its GA4 property/measurement ID and cross-domain configuration before treating marketing-to-app conversion as one journey.
- The repository's existing developer exclusion relies on a brittle user-agent/screen fingerprint. Configure GA4 internal/developer traffic filtering as the authoritative exclusion; do not rely on this heuristic.

## Measurement principles

1. **Business outcomes first:** prioritize activation, successful workflow completion, repeat use and paid conversion.
2. **One event per meaningful action:** do not log every render, hover, scroll or repeated image load.
3. **Success semantics:** emit completion events only after the underlying operation succeeds. Emit failure events with a stable error category, never raw error text.
4. **No direct identifiers or customer content:** never send email, phone, person/studio names, referral codes, PINs, passwords, tokens, filenames, photo metadata, free text, raw URLs or exact location.
5. **Use GA4 recommended events** where semantics match (for example `login`, `sign_up`, `purchase`); use the documented custom names otherwise.
6. **Bound cardinality:** use enums, booleans, counts and size/duration buckets. Do not send arbitrary IDs as dimensions.
7. **Separate actors:** distinguish Photographer and Client through the coarse `user_type` property; do not identify a client.
8. **Avoid double counting:** one owner for each event; avoid duplicate instrumentation in parent and child components.
9. **Do not treat GA4 as a source of truth** for billing, storage accounting, security logs or operational audit trails.
10. **Validate in DebugView** and production Realtime before relying on a metric.

## The 50 events to track

Priority: **P0** = launch-critical; **P1** = important optimization; **P2** = diagnostic/secondary. Existing means a call was found in the code audit; verify firing semantics and parameters before relying on it.

| # | GA4 event | Priority | Trigger / business question | Key safe parameters |
|---:|---|---|---|---|
| 1 | `sign_up` | P0 | Account creation succeeds; how many new accounts? | method, account_type |
| 2 | `login` | P0 | Authentication succeeds; which method converts? Existing | method |
| 3 | `login_failed` | P1 | Authentication fails; where is friction? | method, error_category |
| 4 | `onboarding_viewed` | P0 | Onboarding screen opens; funnel entry. Existing | entry_source |
| 5 | `onboarding_step_completed` | P0 | A meaningful onboarding step completes | step_name, step_index |
| 6 | `onboarding_validation_failed` | P1 | Form validation blocks progress | step_name, field_group |
| 7 | `referral_code_validated` | P1 | Invitation validation succeeds. Existing | result |
| 8 | `studio_created` | P0 | Studio creation succeeds. Existing | creation_method |
| 9 | `studio_profile_completed` | P1 | Required studio profile setup completes | completion_percent_bucket |
| 10 | `first_project_created` | P0 | First project created; activation milestone | project_type |
| 11 | `project_created` | P0 | Any project created. Existing | project_type |
| 12 | `project_status_changed` | P1 | Project lifecycle status changes | from_status, to_status |
| 13 | `project_archived` | P1 | Project archived | age_bucket |
| 14 | `project_restored` | P1 | Project restored | age_bucket |
| 15 | `event_added` | P1 | Event added to a project. Existing | event_type |
| 16 | `collection_created` | P0 | Collection created | collection_type |
| 17 | `collection_visibility_changed` | P1 | Collection shared/hidden | visibility |
| 18 | `upload_started` | P0 | Upload session begins | file_count_bucket, total_size_bucket |
| 19 | `upload_completed` | P0 | All files persist successfully | file_count_bucket, duration_bucket |
| 20 | `upload_partial_success` | P0 | Some files persist; quantify reliability | success_count_bucket, failed_count_bucket |
| 21 | `upload_failed` | P0 | No files persist | error_category, file_count_bucket |
| 22 | `photo_processing_failed` | P1 | Compression/metadata processing fails | processing_stage |
| 23 | `upload_retry` | P1 | Failed item/session retried | retry_scope |
| 24 | `gallery_published` | P0 | Client gallery becomes accessible | gallery_type |
| 25 | `gallery_viewed` | P0 | Client opens a gallery. Existing | gallery_type, user_type |
| 26 | `gallery_pin_submitted` | P1 | Client submits gallery PIN | result |
| 27 | `gallery_images_loaded` | P2 | A meaningful gallery batch becomes available; avoid per-scroll noise. Existing | batch_size_bucket |
| 28 | `gallery_download_started` | P1 | Client starts a download | download_type |
| 29 | `gallery_downloaded` | P0 | Download completes successfully. Existing | download_type, file_count_bucket |
| 30 | `image_download` | P1 | Single image download succeeds/starts; define semantics. Existing | quality |
| 31 | `selection_started` | P0 | Client enters selection flow | selection_mode |
| 32 | `photo_selected` | P1 | Client selects a photo; aggregate/batch to avoid event volume | selection_batch_bucket |
| 33 | `photo_deselected` | P2 | Client removes a selection | selection_batch_bucket |
| 34 | `selection_submitted` | P0 | Client submits final selection | selected_count_bucket |
| 35 | `selection_reopened` | P1 | Photographer reopens selection | reason_category |
| 36 | `selection_completed` | P0 | Photographer marks selection complete | selected_count_bucket |
| 37 | `design_started` | P1 | Album/design work starts | design_type |
| 38 | `design_approved` | P1 | Client approves design | revision_count_bucket |
| 39 | `delivery_completed` | P0 | Final delivery is marked complete | delivery_method |
| 40 | `booking_viewed` | P1 | Public booking page opens | booking_source |
| 41 | `booking_submitted` | P0 | Booking request successfully submitted | event_type |
| 42 | `booking_confirmed` | P1 | Photographer confirms booking | lead_to_confirm_bucket |
| 43 | `team_invitation_sent` | P1 | Team invitation sent | role |
| 44 | `team_invitation_accepted` | P1 | Invite accepted | role |
| 45 | `subscription_viewed` | P0 | Pricing/subscription page viewed | plan_context |
| 46 | `checkout_started` | P0 | Checkout begins | plan_id, billing_period |
| 47 | `purchase` | P0 | Payment confirmed by trusted billing result | transaction_id, value, currency, items |
| 48 | `subscription_cancelled` | P1 | Subscription cancellation completes | plan_id, tenure_bucket |
| 49 | `storage_limit_reached` | P0 | Upload blocked by quota | usage_percent_bucket, plan_id |
| 50 | `feature_used` | P1 | A named feature is used for adoption analysis | feature_name, user_type |

**Important:** this is the target measurement catalogue, not a claim that all 50 are already wired. The audit found only a subset of existing calls. Implement each event at the authoritative success/failure boundary listed above, then mark it instrumented in this document.

## Core KPI definitions

- **Activation rate:** studios reaching `first_project_created` and a successful `upload_completed` within 7 days of `sign_up`.
- **Time to First Upload (TTFU):** elapsed time from `sign_up` to first successful `upload_completed`.
- **Project adoption:** studios with at least one `project_created` in the selected period.
- **Upload reliability:** successful upload sessions / all upload sessions; report partial success separately.
- **Gallery engagement:** unique gallery viewers, repeat views, download conversion and selection conversion.
- **Selection conversion:** unique galleries with `selection_submitted` / unique galleries with `selection_started`.
- **Delivery throughput:** projects reaching `delivery_completed` and median time from project creation.
- **Paid conversion:** studios with confirmed `purchase` / eligible studios entering `checkout_started`.
- **Retention:** cohort-based active studios with meaningful events (project, upload, gallery, selection), not login-only activity.
- **Storage pressure:** studios reaching quota buckets and upload failures caused by quota; use Firestore/storage telemetry for exact bytes.

## Implementation and ownership

### Analytics working group (virtual review roles)

- **Product Analytics Lead:** owns KPI definitions, funnel logic and event naming.
- **Frontend Instrumentation Engineer:** adds calls at React workflow boundaries; prevents duplicate events.
- **Firebase / Data Engineer:** validates Firebase Analytics initialization, GA4 property, DebugView, user properties and data export.
- **Privacy & Security Reviewer:** reviews every parameter; blocks identifiers, client content and secrets.
- **QA / Experimentation Lead:** tests success, failure, partial-success and repeat-navigation cases.

This is a role-based review team for this repository—not a claim that additional GitHub users or human agents have been assigned.

### Rollout sequence

1. Verify the production GA4 measurement ID, consent/privacy notice, Firebase Analytics initialization and marketing/app property relationship.
2. Validate existing events in DebugView; correct duplicate or misleading semantics.
3. Instrument P0 events at successful persistence/payment/transition boundaries.
4. Add P1 events; keep P2 events sampled or aggregated where event volume is high.
5. Add GA4 custom dimensions only for low-cardinality safe parameters.
6. Build funnels and cohorts; compare GA4 with Firestore operational counts before using metrics for decisions.
7. Review event quality, privacy and event volume monthly.

### QA checklist

- [ ] Every event fires once per user action and only after success where named as completion.
- [ ] Upload success, partial success and all-failed outcomes are distinct.
- [ ] Failed network requests never emit completion events.
- [ ] Route changes do not double count page views.
- [ ] Client and photographer events have the correct coarse `user_type`.
- [ ] No email, phone, person/studio name, IDs, referral code, PIN, filename, EXIF, raw URL or free text reaches GA4.
- [ ] Production DebugView/Realtime confirms expected parameters.
- [ ] GA4 internal traffic filters exclude developer/test traffic.
- [ ] Marketing-to-app attribution is tested across domains and consent state.
- [ ] GA4 counts are reconciled against backend records for billing, uploads and selections.

## Repository implementation in this PR

- Hardened the shared `trackEvent` helper so existing event call sites have their parameters centrally filtered.
- Added defensive handling so Analytics failures cannot interrupt application workflows.
- Restricted user-type values to a small allowlist.
- Added this 50-event measurement plan and role-based audit workflow.

**Not included:** wiring all 50 events. Several require authoritative workflow boundaries (especially upload persistence, payment confirmation, selection submission and delivery state); instrumenting them from UI clicks would create misleading metrics.