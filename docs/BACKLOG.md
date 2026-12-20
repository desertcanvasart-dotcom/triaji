# DoctorTrio — open backlog

_Last updated: 15 Oct 2026. Items still to do after the competitor-comparison work
(Today screen, prescription templates, calendar & days off, waiting-room screen,
assistants, billing on Today, custom exam fields — all live)._

## 1. Blocked on an outside service

| Item | Why it's blocked | Notes |
|---|---|---|
| **WhatsApp / SMS not sending** | Provider issue — owner checking | Blocks everything below that needs a code or a message. |
| Patient sign-in (`/ar/login`) | Uses a WhatsApp/SMS code | Works once messaging is back. |
| Booking confirmations, queue "your turn / almost next" messages | WhatsApp/SMS | Code is in place; nothing goes out until messaging works. |
| Doctor password reset by phone | WhatsApp/SMS | Doctors also get the code by email now, so this isn't stuck. |

## 2. Features not built yet

| # | Feature | Size | Notes |
|---|---|---|---|
| 1 | **Demo mode** — try the full product with sample data, timer bar, "Reset demo", "Create your real account" | Large | Use a separate demo clinic/doctor that is wiped and re-seeded, never real data. Write a plan first. |
| 3 | **Notify waiting patients** ("تنبيه المرضى") — e.g. "the doctor is running 30 min late" to everyone in today's queue | Small–medium | **Built** (branch `feat/comparison-backlog`): "تنبيه المرضى" on the Today screen, ready messages or free text, to those waiting or also to booked patients not yet arrived. Says plainly when WhatsApp is not set up. |
| 5 | **Doctor reports** ("الإدارة") — visits, no-show rate, income by day/month, insurance share | Medium | **Built**: `/doctor/reports` — patients seen, no-show rate, billed / collected / owed, insurance share, by day or month, by visit type and payment method. |
| 6 | **Patient sign-in button in the main header** + **book a doctor without triage** for signed-in patients | Medium | **Built**: the header already had the sign-in link; signed-in patients now book at `/appointments/new` (doctor → open time → confirm). |
| 7 | **Files in custom exam fields** | Medium | **Built**: `file` field type (PDF / image, 10 MB), stored in the private `clinical-documents` bucket. Needs migration 084. |
| 8 | **Show custom exam field values on printed documents / PDFs** | Small–medium | **Built**: printed on the consultation summary PDF. Also fixed numbers and Latin words printing mirrored inside Arabic lines on every PDF. |
| 9 | **Invoice printing / PDF** | Medium | **Built**: printable receipt (print dialog → paper or PDF) from the Today screen and from clinic billing. |
| 10 | **Walk-in "you're registered, your number is…" WhatsApp message** from the Today screen | Small | **Built**: walk-in and check-in send the number; the screen shows the number and says whether the message really went out. |
| 11 | **Structured lab results** shown on the exam page (web + mobile) | Large | **Built**: uses `health_records.lab_values` (no new table needed). Shows results of tests the doctor ordered, plus the patient's own when they shared their record. |

## 3. Loose ends and known gaps

- **Mobile app needs a new build (Expo / EAS)** so the exam-screen fix reaches phones.
- **"Today" date mismatch around midnight** — the doctor portal uses the Cairo date, the clinic panel's queue uses the UTC date, so between 00:00 and 03:00 Cairo time they disagree. Only matters for clinics open past midnight.
- **English doctor pages missing from middleware protection** (dashboard, settings, etc.). Data is still protected by the APIs; pages just don't redirect to login early.
- **Things only tested with sample data** — check on the live site: clinic public booking page (`/ar/clinic/<name>`), Today billing, assistants, exam fields, waiting-room screen chime.
- **`DISPLAY_TOKEN_SECRET`** (optional) — set on Railway if you want to be able to revoke all waiting-room screen links later.

## 4. Done in this round (for reference)

Today screen · call next / check-in / walk-ins · billing on Today + clinic-panel billing fix ·
prescription templates · drug-interaction check actually running · exam page crash fix ·
mobile exam data fix · month calendar + days off enforced everywhere · waiting-room TV screen ·
clinic public booking fix · doctor assistants · custom exam fields · admin + doctor password
reset by email · "view as assistant" toggle · visit types with their own price (migration 079).
