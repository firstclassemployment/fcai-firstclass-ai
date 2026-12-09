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
| `POST /api/applicants/[id]/documents` (multipart `file,type`) | Private upload (≤15 MB) under `STORAGE_LOCAL_PATH/applicants/…`; never public. |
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

## AI
`GET /api/ai/health` — provider status (Ollama model list / Anthropic key presence / mock notice). No auth (reveals no secrets).

## WordPress integration (`X-FCAI-API-Key`)
| Path | Notes |
|---|---|
| `POST /api/wp/interviews` `{fullName, passportNumber, telephone, email, dateOfBirth, jobId, employerId, countryId, visaCategoryId, applyingPosition, type, language, scheduledAt, workExperience, …}` | Finds/creates applicant by passport, creates interview, returns `{reference, applicantCode, status, link}` (shown once — store/send privately). |
| `GET /api/wp/interviews?status=COMPLETED` / `?reference=FCEI-…` | List or single status/result/summary. |
| `GET /api/wp/lookups` | `{jobs, employers, countries, visas}` for plugin dropdowns. |

Auth accepts env `WORDPRESS_API_KEY` or the DB setting `wordpressApiKey` (FCAI → Settings). Rotate both sides together.
