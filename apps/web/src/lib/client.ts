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

export function scoreColor(score?: number | null): string {
  if (score === null || score === undefined) return "bg-slate-200 text-slate-600";
  if (score >= 70) return "bg-emerald-100 text-emerald-800";
  if (score >= 50) return "bg-amber-100 text-amber-800";
  return "bg-red-100 text-red-700";
}
