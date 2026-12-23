# GA4 P0 instrumentation

**Base:** `develop-alpha`  
**Branch:** `feat/ga4-p0-event-instrumentation`

## Coverage

This change instruments the P0 product events at the relevant application boundary. The existing events `login`, `onboarding_viewed`, `studio_created`, `project_created`, `collection_created`, `gallery_viewed`, and `gallery_downloaded` were already present; project and collection creation were tightened so normal project creation is covered and collection creation fires only after the thunk succeeds.

| Event | Implementation boundary |
|---|---|
| `sign_up` | Successful onboarding completion (legacy and v2 flows) |
| `login` | Existing authentication success tracking; verify in DebugView |
| `onboarding_viewed` | Existing onboarding view tracking; parameters are centrally sanitized |
| `onboarding_step_completed` | Successful studio setup |
| `studio_created` | Existing successful studio creation tracking |
| `first_project_created` | Successful first project creation |
| `project_created` | Successful normal project creation |
| `collection_created` | Successful collection thunk completion |
| `upload_started` | Upload pipeline session start |
| `upload_completed` | All files persisted and metadata writes succeed |
| `upload_partial_success` | Some files persisted and metadata writes succeed |
| `upload_failed` | No files persisted, storage initialization fails, or metadata persistence fails |
| `gallery_published` | Collection visibility changes to visible or selection gallery activates |
| `gallery_viewed` | Existing client gallery view tracking |
| `gallery_downloaded` | Existing successful gallery download tracking |
| `selection_started` | Client enters a resolved, PIN-valid selection workflow |
| `selection_submitted` | Client completes selection submission |
| `selection_completed` | Project selection status successfully changes to selected |
| `delivery_completed` | Project status successfully changes to completed |
| `booking_submitted` | Booking Firestore thunk succeeds |
| `subscription_viewed` | Pricing/subscription page view |
| `checkout_started` | User clicks the embedded Razorpay payment submit control |
| `storage_limit_reached` | Upload is blocked by the storage quota in either upload entry point |

## Payment measurement limitation

`purchase` is intentionally **not emitted** by this PR. The current client embeds Razorpay's hosted payment-button script, but this repository does not expose a trusted payment-success callback or verified server-side webhook in the inspected flow. The existing subscription change/invoice code is not sufficient evidence of a settled payment (it can write invoice state without a verified payment result). Emitting `purchase` from a button click, client redirect, or local invoice write would overstate revenue and could double-count. Add it only after a server-verified Razorpay payment event is available, with deduplication by the provider payment/order identifier.

## Data protection and event semantics

- The shared analytics helper strips keys that may contain direct identifiers, customer content, secrets, and raw IDs; it accepts only primitive values and catches Analytics failures so product workflows continue.
- No event should contain studio/client/project IDs, emails, names, referral codes, PINs, filenames, raw URLs, or free text.
- Upload completion is based on successfully persisted photo records and collection relationships, not merely successful object-storage uploads. Failed photo persistence is excluded from collection metadata and completion events.
- Upload counts, file sizes, durations, and quota pressure use bounded buckets where appropriate.
- `selection_completed` is emitted after the project's selected status is persisted. The separate `selection_submitted` event records the client submission boundary.

## Validation still required

- Run the repository build and available tests.
- Exercise each event in Firebase Analytics DebugView on a test property.
- Verify upload all-success, partial-success, all-failed, storage-init-failure, and metadata-write-failure cases.
- Verify project/collection creation failures do not emit completion events.
- Verify checkout click tracking on the live Razorpay-hosted button.
- Wire `purchase` only after a trusted payment webhook/callback is implemented and tested.
