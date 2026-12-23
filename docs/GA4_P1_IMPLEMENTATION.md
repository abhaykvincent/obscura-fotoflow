# FotoFlow GA4 P1 instrumentation

**Base:** `develop-alpha`  
**Branch:** `feat/ga4-p1-event-instrumentation`

## Implemented events

| Event | Instrumentation boundary |
|---|---|
| `login_failed` | Google authentication failure in both onboarding implementations; no raw error text or identity data |
| `onboarding_validation_failed` | Studio setup form blocks submission; records only a bounded field-group category |
| `studio_profile_completed` | Studio and initial subscription documents are successfully persisted |
| `project_status_changed` | Project status update succeeds and the status actually changes |
| `project_archived` | Project archive transaction completes; already-archived retries do not emit |
| `project_restored` | Project restore transaction completes; no-op restores do not emit |
| `collection_visibility_changed` | Collection visibility/status changes after Firestore update |
| `photo_processing_failed` | Image compression fails; stage is recorded without filename or error text |
| `upload_retry` | Derivative upload enters an exponential-backoff retry |
| `gallery_pin_submitted` | Client submits a gallery PIN; only success/failure is recorded |
| `gallery_download_started` | Bulk ZIP download begins after eligibility checks |
| `photo_selected` | A photo is successfully selected in the selection gallery |
| `selection_reopened` | Photographer successfully reopens a selection gallery |
| `booking_viewed` | Public booking page mounts |
| `booking_confirmed` | Project moves from `draft` to `active`, the current UI's booking-confirmation transition |
| `subscription_cancelled` | Studio billing status is explicitly updated to `cancelled` or `canceled` |
| `feature_used` | Named feature actions currently tracked: bulk gallery download and selection reopen |

## Not instrumented: product workflow not present

These four catalogue events were not fabricated because the inspected `develop-alpha` code does not expose a corresponding invitation or design workflow with a trustworthy completion boundary:

- `team_invitation_sent`
- `team_invitation_accepted`
- `design_started`
- `design_approved`

The current project crew operations are not equivalent to sending/accepting a team invitation. Likewise, no design approval lifecycle was found. Add these when those workflows have explicit persisted states or server-confirmed actions.

## Existing P1 events retained

- `referral_code_validated`
- `event_added`
- `image_download`

These were already present in the code audit and were not duplicated.

## Privacy and event semantics

- No raw IDs, PINs, names, emails, filenames, URLs, or error messages are added to event parameters.
- Events are emitted after successful persistence where the event represents a completed state change.
- `project_status_changed` only fires for a real transition.
- Archive/restore events avoid no-op retries.
- Upload retry and processing events use stable categories rather than raw exception text.
- `photo_selected` currently fires per successful selection action. Review event volume in DebugView; if selection traffic is high, aggregate at a batch boundary before creating custom dimensions.

## Validation still required

- Run the production build and available tests.
- Exercise all event boundaries in Firebase Analytics DebugView.
- Verify archive/restore idempotency and project status transitions.
- Verify invalid and valid PIN submissions without exposing the PIN.
- Test compression failure and derivative retry paths.
- Confirm cancellation tracking only occurs on a persisted cancelled billing status.
- Add team invitation and design events after their product workflows exist.
