# FCAI API Reference

All responses are JSON: `{ "success": true, "data": … }` or `{ "success": false, "error": "…" }`.
Staff APIs require the `fcai_session` HttpOnly cookie (from `POST /api/auth/login`) and role permissions (see `src/lib/rbac.ts`).
Applicant-session APIs require the one-time interview token (header `X-Interview-Token`, JSON `token`, or `?token=`).
WordPress APIs require header `X-FCAI-API-Key: <WORDPRESS_API_KEY>`.

## Auth & staff
| Method & path | Permission | Notes |
|---|---|---|
| `POST /api/auth/login` `{email,password}` | public | bcrypt verify; sets 8h HttpOnly JWT cookie; audit `LOGIN`. |
| `POST /api/auth/logout` | session | Audit `LOGOUT`. |
| `GET /api/auth/me` | session | Current user + permission codes. |
| `GET /api/dashboard/stats` | `dashboard:view` | Counts, average score, by-status, recent/applicants, upcoming, notifications. |
| `GET/POST /api/users`, `GET/PUT/DELETE /api/users/[id]` | `users:manage` | Super Admin only. Passwords bcrypt-hashed; DELETE deactivates. |
| `GET /api/roles` | session | Roles + permissions (for the Users screen). |
| `GET /api/audit` | `audit:view` | Paginated audit log. |
| `GET /api/settings` / `PUT /api/settings` | view / `settings:manage` | Scoring weights, Sarah scripts, interview rules, AI health, env flags (secrets never returned). |

## Reference data CRUD (list supports `?page&pageSize&q`, item by id)
`employers` (`employers:manage`), `countries` (`countries:manage`), `jobs` + `occupations` (`jobs:manage`),
`visas` (`visas:manage`) — each `GET/POST` on the collection and `GET/PUT/DELETE /[id]` with audit logging.

## Applicants & documents
| Path | Notes |
|---|---|
| `GET/POST /api/applicants`, `GET/PUT/DELETE /api/applicants/[id]` | `applicants:manage` to write. Passport masked unless `applicantpassport`. Auto code `APP-000001`. |
| `POST /api/applicants/[id]/documents` (multipart `file,type`) | Private upload (≤15 MB) under `STORAGE_LOCAL_PATH/applicants/…`; never public. `type` allowlist: `CV, PASSPORT_BIO, CONTRACT, PCC, MEDICAL, WORK_PERMIT, EDUCATION, PROFESSIONAL_CERT, EXPERIENCE_LETTER, OTHER` (others → 400). |
| `GET /api/applicants/[id]/documents/[docId]` | Staff download stream (`applicants:manage`). |

## Questions & approved answers
`GET/POST /api/questions` (`questions:manage` to write), `GET/PUT/DELETE /api/questions/[id]`,
`GET/POST /api/questions/[id]/approved-answers` (`answers:manage`; each POST creates a **new version**).
`POST /api/ai/generate-questions` drafts questions via the configured AI provider and saves them
**unapproved** (`isApproved=false`) for human approval.

## Interviews (staff)
| Path | Notes |
|---|---|
| `GET/POST /api/interviews` | Create selects occupation/country/employer-aware questions, generates `FCEI-DDMMYYYY-000125`, stores token **hash**, returns the link **once**. |
| `GET/PUT/DELETE /api/interviews/[id\|reference]` | Full detail (questions, responses, evaluations, recordings, report). `PUT {regenerateLink:true}` rotates the token. **tokenHash is never serialised.** |
| `POST /api/interviews/[id]/review` `{evaluations:[{id,score,reviewerComment,humanReviewStatus}], staffRemarks, result, finalise}` | Human correction; recomputes overall; `finalise` → `REVIEWED`. |
| `GET /api/recordings/[id]` | Authenticated private playback (`recordings:view`). |

## Applicant session (public, token-protected)
| Path | Notes |
|---|---|
| `POST /api/applicant/[ref]/verify` `{passportNumber, token}` | Token hash + expiry checked, then passport must match the applicant record. |
| `POST /api/applicant/[ref]/start` | Marks STARTED/IN_PROGRESS; returns Sarah greeting/introduction + Q1. |
| `POST /api/applicant/[ref]/answer` `{answer}` | Saves response, evaluates semantically (LLM → heuristic fallback), returns Sarah acknowledgement + next question (or `done`). In PRACTICE mode returns feedback; in ASSESSMENT mode scores/approved answers are **not** returned. Light rate-limit (60/10 min/ref). |
| `POST /api/applicant/[ref]/repeat` | Re-asks the current question. |
| `POST /api/applicant/[ref]/complete` | Computes overall + summary, stores `InterviewReport`, status COMPLETED. |
| `POST /api/applicant/[ref]/recording` (multipart `file,type,consent`) | Private recording upload (≤50 MB segment). |

## Interview invitations
`POST /api/interviews/[id]/invite` (`interviews:manage`) — body `{channel:"email"|"whatsapp"|"sms", to?, phone?, message?, provider?("dialog"|"esmslk"), username?, password?, apiToken?, senderId?, sourceAddress?, gatewayUrl?}`.
Every call **rotates the secure link first** (previous link stops working) and returns `{link, reference, message, …}`.
- `email`: sends via SMTP env (`SMTP_*`, nodemailer). If SMTP is unconfigured, returns `sent:false, configured:false` with the ready-to-copy message/link. `to` defaults to the applicant's email.
- `whatsapp`: **no API/key** — returns a `wa.me/<number>?text=…` deep link for staff to open in WhatsApp (number normalised, Sri Lanka `07…` → `94…`).
- `sms`: `provider:"dialog"` implements the Adeona E-SMS API v3.2 exactly: login `POST https://esms.dialog.lk/api/v2/user/login` {username,password} → Bearer token (cached server-side until its 12h expiry; re-login + fresh transaction_id once on token errors 100/105/106), then send `POST https://e-sms.dialog.lk/api/v2/sms` {msisdn:[{mobile:"7XXXXXXXX"}], message, transaction_id (unique, 1–18 digits — returned in the response; reuse = error 104), sourceAddress? ≤11 chars, payment_method 0 wallet|4 package, push_notification_url? from `ESMS_DELIVERY_REPORT_URL`}. Friendly messages map error codes (115 invalid credentials, 116 locked, 117 too-many, 118 blackout ~8PM–8AM, 108 no active mask, 114 wallet balance…). `provider:"esmslk"` posts to e-SMS.lk v3 `POST {base}/sms/send` (default `https://e-sms.lk/api/v3`) with Bearer `apiToken` + approved `senderId`. Credentials are used for that single request only — **never stored or logged**; audit records channel/provider + masked phone + campaign/transaction id only. (SMS-via-GET was removed in doc v3.2; FCAI is POST-only.)
- `POST /api/esms/check-transaction` (`interviews:manage`) `{username,password,transactionId,gatewayUrl?}` → Dialog §3.1.3 status (`pending|completed|running`), credentials per-request only.
- `GET/POST /api/esms/delivery-report?campaignId=&msisdn=&status=1|2|3|4` — public Dialog callback (§3.1.4; 1 submitted, 2 submission-failed, 3 delivered, 4 failed). Appends an audit entry with masked number; returns no sensitive data. Set `ESMS_DELIVERY_REPORT_URL=https://fcai.firstclassemployment.com/api/esms/delivery-report` to enable.
Optional custom `message` may contain `{link}` / `{reference}` placeholders. Closed/cancelled interviews are rejected (400).

## Desktop update feed (public, GET)
`GET /api/desktop-updates/latest.yml` · `GET /api/desktop-updates/FCAI-Setup.exe` · `GET /api/desktop-updates/FCAI-Setup.exe.blockmap`
— serves electron-updater generic-provider artifacts from `DESKTOP_UPDATE_DIR` (default `<server>/desktop-updates/`).
Publish flow: build desktop (`npm --prefix apps/desktop run dist`), copy `release/latest.yml`, `FCAI-Setup.exe` and
`FCAI-Setup.exe.blockmap` into the server’s `desktop-updates/` directory. Desktop Settings default feed:
`https://fcai.firstclassemployment.com/api/desktop-updates` (local test: `http://localhost:3000/api/desktop-updates`).
`GET /api/branding/logo` (public) serves the uploaded central logo (404 when none); upload via
`POST /api/settings/branding-logo` (multipart, `settings:manage`) / `DELETE` to remove.

## AI
`GET /api/ai/health` — provider status (Ollama model list / Anthropic key presence / mock notice). No auth (reveals no secrets).

## WordPress integration (`X-FCAI-API-Key`)
| Path | Notes |
|---|---|
| `POST /api/wp/interviews` `{fullName, passportNumber, telephone, email, dateOfBirth, jobId, employerId, countryId, visaCategoryId, applyingPosition, type, language, scheduledAt, workExperience, …}` | Finds/creates applicant by passport, creates interview, returns `{reference, applicantCode, status, link}` (shown once — store/send privately). |
| `GET /api/wp/interviews?status=COMPLETED` / `?reference=FCEI-…` | List or single status/result/summary. |
| `GET /api/wp/lookups` | `{jobs, employers, countries, visas}` for plugin dropdowns. |

Auth accepts env `WORDPRESS_API_KEY` or the DB setting `wordpressApiKey` (FCAI → Settings). Rotate both sides together.
