// FCAI role-based access control. Roles stored in DB; permissions also seeded as rows.
export const ROLES = {
  SUPER_ADMIN: "Super Administrator",
  ADMIN: "Administrator",
  RECRUITMENT_MANAGER: "Recruitment Manager",
  INTERVIEW_MANAGER: "Interview Manager",
  RECRUITMENT_OFFICER: "Recruitment Officer",
  INTERVIEW_OFFICER: "Interview Officer",
  REPORT_VIEWER: "Report Viewer",
  EMPLOYER_USER: "Employer User",
} as const;
export type RoleName = keyof typeof ROLES;

// permission code -> roles allowed. Keep conservative: employer users never see passport/contact PII.
export const PERMISSIONS: Record<string, RoleName[]> = {
  "dashboard:view": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","INTERVIEW_MANAGER","RECRUITMENT_OFFICER","INTERVIEW_OFFICER","REPORT_VIEWER"],
  "users:manage": ["SUPER_ADMIN"],
  "settings:manage": ["SUPER_ADMIN","ADMIN"],
  "ai:configure": ["SUPER_ADMIN","ADMIN"],
  "audit:view": ["SUPER_ADMIN","ADMIN"],
  "employers:manage": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","RECRUITMENT_OFFICER"],
  "countries:manage": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","INTERVIEW_MANAGER"],
  "jobs:manage": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","RECRUITMENT_OFFICER"],
  "visas:manage": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","INTERVIEW_MANAGER"],
  "applicants:manage": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","INTERVIEW_MANAGER","RECRUITMENT_OFFICER","INTERVIEW_OFFICER"],
  "applicants:passport": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","INTERVIEW_MANAGER"], // unmasked passport
  "interviews:manage": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","INTERVIEW_MANAGER","RECRUITMENT_OFFICER","INTERVIEW_OFFICER"],
  "questions:manage": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","INTERVIEW_MANAGER","INTERVIEW_OFFICER"],
  "answers:manage": ["SUPER_ADMIN","ADMIN","INTERVIEW_MANAGER"],
  "evaluations:review": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","INTERVIEW_MANAGER","INTERVIEW_OFFICER"],
  "reports:view": ["SUPER_ADMIN","ADMIN","RECRUITMENT_MANAGER","INTERVIEW_MANAGER","INTERVIEW_OFFICER","REPORT_VIEWER","EMPLOYER_USER"],
  "recordings:view": ["SUPER_ADMIN","ADMIN","INTERVIEW_MANAGER","INTERVIEW_OFFICER"],
};
export function hasPermission(roleName: string, code: string): boolean {
  const allowed = PERMISSIONS[code];
  if (!allowed) return roleName === "SUPER_ADMIN";
  return allowed.includes(roleName as RoleName);
}
export const ALL_PERMISSION_CODES = Object.keys(PERMISSIONS);
