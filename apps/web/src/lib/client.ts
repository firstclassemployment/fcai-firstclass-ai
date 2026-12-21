export async function api(path: string, opts: RequestInit = {}) {
  const res = await fetch(path, { credentials: "same-origin", headers: { "Content-Type": "application/json", ...(opts.headers || {}) }, ...opts });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.success === false) throw new Error(j.error || `Request failed (${res.status})`);
  return j.data;
}
export const apiGet = (p: string) => api(p);
export const apiPost = (p: string, body?: unknown) => api(p, { method: "POST", body: JSON.stringify(body || {}) });
export const apiPut = (p: string, body?: unknown) => api(p, { method: "PUT", body: JSON.stringify(body || {}) });
export const apiDelete = (p: string) => api(p, { method: "DELETE" });

export function fmtDate(v?: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  return isNaN(d.getTime()) ? String(v) : d.toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
export function fmtDateOnly(v?: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

/* ---- Sri Lanka time (Asia/Colombo, UTC+5:30, no DST) for interview scheduling ---- */
export const SRI_LANKA_TZ = "Asia/Colombo";
export interface SlWallParts { date: string; hour12: number; minute: number; ampm: "AM" | "PM"; hour24: number }

export function slWallParts(when: Date = new Date()): SlWallParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SRI_LANKA_TZ, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(when);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  const hour24 = parseInt(get("hour"), 10) % 24;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour12,
    minute: parseInt(get("minute"), 10) || 0,
    ampm: hour24 < 12 ? "AM" : "PM",
    hour24,
  };
}

/** Convert a Sri Lanka wall-clock date + 12-hour time to a UTC ISO string. */
export function slWallToIso(date: string, hour12: number, minute: number, ampm: "AM" | "PM"): string {
  const [y, m, d] = date.split("-").map((n) => parseInt(n, 10));
  const hour24 = ampm === "PM" ? (hour12 % 12) + 12 : hour12 % 12;
  // Asia/Colombo is UTC+05:30 year-round.
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1, hour24, minute || 0) - (5 * 60 + 30) * 60000).toISOString();
}

/** "21 Dec 2026, 2:30 PM" in Sri Lanka time, 12-hour with AM/PM. */
export function fmtScheduled(v?: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: SRI_LANKA_TZ, day: "2-digit", month: "short", year: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  }).format(d);
}

export function fmtScheduledDate(v?: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return new Intl.DateTimeFormat("en-US", { timeZone: SRI_LANKA_TZ, day: "2-digit", month: "short", year: "numeric" }).format(d);
}
export const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800", OPEN: "bg-emerald-100 text-emerald-800", COMPLETED: "bg-emerald-100 text-emerald-800", REVIEWED: "bg-violet-100 text-violet-800",
  PASS_RECOMMENDED: "bg-emerald-100 text-emerald-800", DEVELOPMENT_RECOMMENDED: "bg-amber-100 text-amber-800", BORDERLINE_REVIEW: "bg-orange-100 text-orange-800",
  PENDING: "bg-amber-100 text-amber-800", LINK_GENERATED: "bg-sky-100 text-sky-800", INVITATION_SENT: "bg-sky-100 text-sky-800", NOT_STARTED: "bg-slate-200 text-slate-700",
  STARTED: "bg-blue-100 text-blue-800", IN_PROGRESS: "bg-blue-100 text-blue-800", DRAFT: "bg-slate-200 text-slate-700", EXPIRED: "bg-red-100 text-red-700",
  CANCELLED: "bg-red-100 text-red-700", INACTIVE: "bg-slate-200 text-slate-600", CLOSED: "bg-slate-200 text-slate-600",
};
export function prettyStatus(s?: string | null): string {
  if (!s) return "—";
  return s.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}
export function parseList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === "string" && v.startsWith("[")) { try { const j = JSON.parse(v); if (Array.isArray(j)) return j.map(String); } catch {} return v.split(/\n|;/).filter(Boolean); }
  if (typeof v === "string") return v.split(/\n|;/).map(x => x.trim()).filter(Boolean);
  return [];
}
// Applicant document categories (upload types). Keep in sync with the API allowlist.
export const DOCUMENT_TYPES = [
  { value: "CV", label: "CV" },
  { value: "PASSPORT_BIO", label: "Passport Bio Page" },
  { value: "CONTRACT", label: "Contract" },
  { value: "PCC", label: "PCC (Police Clearance)" },
  { value: "MEDICAL", label: "Medical" },
  { value: "WORK_PERMIT", label: "Work Permit" },
  { value: "EDUCATION", label: "Education Certificates" },
  { value: "PROFESSIONAL_CERT", label: "Professional Certificates" },
  { value: "EXPERIENCE_LETTER", label: "Experience Letters" },
  { value: "OTHER", label: "Other" },
] as const;
export const REQUIRED_DOCUMENT_TYPES = ["CV", "PASSPORT_BIO", "CONTRACT", "PCC", "MEDICAL", "WORK_PERMIT"] as const;
export function docTypeLabel(t?: string | null): string {
  return DOCUMENT_TYPES.find((d) => d.value === t)?.label || t || "Other";
}

export type AttendanceKind = "attended" | "inprogress" | "awaiting" | "notattended" | "cancelled";
export interface AttendanceInfo {
  kind: AttendanceKind;
  label: string;
  longLabel: string;
  /** Tailwind classes for the traffic-light label (green / blue / yellow / orange / red). */
  classes: string;
  /** Solid dot colour for the list indicator. */
  dot: string;
}

const ATTENDANCE_MAP: Record<AttendanceKind, Omit<AttendanceInfo, "kind">> = {
  attended: { label: "Attended", longLabel: "Attended & completed", classes: "bg-emerald-100 text-emerald-800", dot: "bg-emerald-500" },
  inprogress: { label: "In progress", longLabel: "Attended — in progress", classes: "bg-blue-100 text-blue-800", dot: "bg-blue-500" },
  awaiting: { label: "Awaiting", longLabel: "Not yet attended", classes: "bg-yellow-100 text-yellow-800", dot: "bg-yellow-400" },
  notattended: { label: "Not attended", longLabel: "Did not attend / skipped", classes: "bg-orange-100 text-orange-800", dot: "bg-orange-500" },
  cancelled: { label: "Cancelled mid-way", longLabel: "Cancelled mid-interview", classes: "bg-red-100 text-red-700", dot: "bg-red-500" },
};

/**
 * Traffic-light attendance state for an interview (derived from status + timestamps):
 *  🟢 green  — Attended (completed, or reviewed after completion)
 *  🔵 blue   — Attended, interview in progress
 *  🟡 yellow — Awaiting (link sent / scheduled, not started yet)
 *  🟠 orange — Not attended / skipped (expired without starting, or still pending past schedule)
 *  🔴 red    — Cancelled mid-way (cancelled after starting/answering)
 */
export function attendanceInfo(it: { status?: string | null; startedAt?: string | null; completedAt?: string | null; scheduledAt?: string | null; tokenExpiresAt?: string | null; _count?: { responses?: number } | null; responses?: unknown[] | null } | null | undefined): AttendanceInfo {
  const kind: AttendanceKind = (() => {
    if (!it) return "awaiting";
    const responses = Array.isArray(it.responses) ? it.responses.length : (it._count?.responses ?? 0);
    switch (it.status) {
      case "COMPLETED":
      case "REVIEWED":
        return "attended";
      case "STARTED":
      case "IN_PROGRESS":
        return "inprogress";
      case "CANCELLED":
        return it.startedAt || responses > 0 ? "cancelled" : "notattended";
      case "EXPIRED":
        return it.startedAt || responses > 0 ? "cancelled" : "notattended";
      default: {
        const now = Date.now();
        const sched = it.scheduledAt ? new Date(it.scheduledAt).getTime() : NaN;
        const exp = it.tokenExpiresAt ? new Date(it.tokenExpiresAt).getTime() : NaN;
        const overdue = (Number.isFinite(exp) && now > exp) || (Number.isFinite(sched) && now > sched + 24 * 3600 * 1000);
        return overdue ? "notattended" : "awaiting";
      }
    }
  })();
  return { kind, ...ATTENDANCE_MAP[kind] };
}

export function scoreColor(score?: number | null): string {
  if (score === null || score === undefined) return "bg-slate-200 text-slate-600";
  if (score >= 70) return "bg-emerald-100 text-emerald-800";
  if (score >= 50) return "bg-amber-100 text-amber-800";
  return "bg-red-100 text-red-700";
}
