"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiGet, apiPost } from "@/lib/client";
import BrandLogo from "./BrandLogo";

/**
 * Modern glass dashboard shell:
 * - Glass sidebar (frosted, translucent navy with blur + light borders) over a
 *   soft brand gradient canvas.
 * - Collapsible on desktop (icons-only rail, remembered per device).
 * - Top icon bar: collapse toggle, refresh, search shortcut is in-page,
 *   update badge (desktop app only, injected via fcaiDesktop bridge),
 *   user chip + sign-out ICON button (not pinned at the bottom).
 * - Mobile: top bar + slide-over drawer (same glass), sign-out icon inside.
 */

const NAV: { href: string; label: string; icon: string; perm?: string; svg: React.ReactNode }[] = [
  { href: "/dashboard", label: "Dashboard", icon: "◈", svg: <path d="M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" /> },
  { href: "/employers", label: "Employers", icon: "🏢", svg: <><path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" /><path d="M16 9h4a1 1 0 0 1 1 1v11" /><path d="M2 21h20" /><path d="M7 7h2M7 11h2M7 15h2M11 7h2M11 11h2M11 15h2" /></> },
  { href: "/countries", label: "Countries", icon: "🌍", svg: <><circle cx="12" cy="12" r="10" /><path d="M2 12h20" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></> },
  { href: "/jobs", label: "Jobs & Occupations", icon: "💼", svg: <><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" /></> },
  { href: "/visas", label: "Visa Categories", icon: "🛂", svg: <><rect x="2" y="5" width="20" height="14" rx="2" /><circle cx="8" cy="11" r="2" /><path d="M5.5 16c.7-1.2 1.5-1.8 2.5-1.8s1.8.6 2.5 1.8" /><path d="M14 9h5M14 13h5" /></> },
  { href: "/applicants", label: "Applicants", icon: "👥", svg: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></> },
  { href: "/interviews", label: "Interviews", icon: "🎙️", svg: <><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><path d="M12 19v3" /></> },
  { href: "/questions", label: "Question Bank & Answers", icon: "❓", svg: <><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></> },
  { href: "/reports", label: "Reports", icon: "📄", svg: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M16 13H8M16 17H8M10 9H8" /></> },
  { href: "/users", label: "Staff & Roles", icon: "🔐", perm: "users:manage", svg: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="m16 11 2 2 4-4" /></> },
  { href: "/audit", label: "Audit Log", icon: "🧾", perm: "audit:view", svg: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M9 15l2 2 4-4" /></> },
  { href: "/settings", label: "Settings & AI", icon: "⚙️", svg: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></> },
];

function NavIcon({ path, className = "h-5 w-5" }: { path: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{path}</svg>
  );
}

export default function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [perms, setPerms] = useState<string[]>([]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<{ available: boolean; version?: string } | null>(null);

  useEffect(() => {
    apiGet("/api/auth/me").then(d => { setUser(d.user); setPerms(d.permissions || []); }).catch(() => router.push("/login"));
    try {
      const raw = localStorage.getItem("fcaiSidebarCollapsed");
      if (raw === "1") setCollapsed(true);
    } catch { /* ignore */ }
    // Desktop app only: the Electron bridge exposes a one-click update check.
    const bridge: any = typeof window !== "undefined" ? (window as any).fcaiDesktop : undefined;
    if (bridge?.checkForUpdates) {
      bridge.checkForUpdates().then((r: any) => {
        if (r?.ok && r.updateAvailable) setUpdateInfo({ available: true, version: r.version });
      }).catch(() => null);
    }
  }, [router]);

  function toggleCollapsed() {
    setCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem("fcaiSidebarCollapsed", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

  async function logout() {
    if (!confirm("Sign out of FCAI?\n\nYour session will end on this device. You will need to sign in again (email+password or mobile OTP) to continue.")) return;
    await apiPost("/api/auth/logout").catch(() => null);
    router.push("/login"); router.refresh();
  }

  function refresh() {
    router.refresh();
    try { window.location.reload(); } catch { /* ignore */ }
  }

  async function openDesktopSettings() {
    const part: any = typeof window !== "undefined" ? (window as any) : {};
    const bridge: any = part?.fcaiDesktop;
    if (!bridge) { router.push("/settings"); return; }
    if (updateInfo?.available) {
      if (confirm(`Desktop update v${updateInfo.version} is available. Install it now with one click? The app will download, restart into the new version, and keep your settings.`)) {
        try { await bridge.installUpdate?.(); } catch { /* ignore */ }
        return;
      }
    } else if (bridge.showSettings) {
      bridge.showSettings().catch(() => router.push("/settings"));
    }
  }

  useEffect(() => { setMobileOpen(false); }, [pathname]);

  const visible = NAV.filter(n => !n.perm || perms.includes(n.perm) || user?.role === "SUPER_ADMIN");
  const initials = (user?.fullName || "?").split(" ").map((s: string) => s[0]).slice(0, 2).join("").toUpperCase();

  const sidebarBody = (isCollapsed: boolean, onNavigate?: () => void) => (
    <>
      <div className={`flex shrink-0 items-center gap-3 px-4 py-4 ${isCollapsed ? "justify-center px-2" : ""}`}>
        {isCollapsed ? (
          <BrandLogo size={40} />
        ) : (
          <>
            <BrandLogo size={44} />
            <div className="min-w-0">
              <p className="truncate text-base font-bold leading-tight text-brand-900">FCAI</p>
              <p className="truncate text-[11px] leading-tight text-slate-600">First Class Employment (Pvt) Ltd</p>
            </div>
          </>
        )}
      </div>
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {visible.map(n => {
          const active = pathname === n.href || pathname.startsWith(n.href + "/");
          return (
            <Link key={n.href} href={n.href} onClick={onNavigate} title={isCollapsed ? n.label : undefined}
              className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-medium transition ${isCollapsed ? "justify-center" : ""} ${active ? "bg-white/90 text-brand-900 shadow-lg shadow-black/15 ring-1 ring-white/70 backdrop-blur-md" : "text-slate-800 hover:bg-white/35 hover:text-brand-900 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]"}`}>
              <NavIcon path={n.svg} className="h-5 w-5 shrink-0" />
              {!isCollapsed && <span className="truncate">{n.label}</span>}
            </Link>
          );
        })}
      </nav>
      <div className={`shrink-0 border-t border-white/40 px-4 py-3 ${isCollapsed ? "flex justify-center px-2" : ""}`} title={isCollapsed && user ? `${user.fullName} · ${user.roleName || ""}` : undefined}>
        {isCollapsed ? (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/60 text-sm font-bold text-brand-900 ring-1 ring-white/70" aria-label={user?.fullName || "User"}>{initials}</span>
        ) : (
          <>
            <p className="truncate text-sm font-semibold text-brand-900">{user?.fullName || "…"}</p>
            <p className="truncate text-xs text-slate-600">{user?.roleName || ""}</p>
          </>
        )}
      </div>
    </>
  );

  const glass = "fcai-glass-dark";

  return (
    <div className="fcai-canvas min-h-screen text-slate-100">
      {/* Desktop floating white liquid-glass sidebar */}
      <aside className={`fixed bottom-4 left-4 top-4 z-40 hidden flex-col rounded-[28px] lg:flex ${glass} ${collapsed ? "w-[76px]" : "w-64"} transition-[width] duration-300`}>
        {sidebarBody(collapsed)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-label="Menu">
          <button type="button" aria-label="Close menu" onClick={() => setMobileOpen(false)} className="absolute inset-0 bg-brand-950/55 backdrop-blur-sm" />
          <aside className={`absolute bottom-3 left-3 top-3 flex w-72 max-w-[85vw] flex-col rounded-[28px] ${glass}`}>
            <button type="button" onClick={() => setMobileOpen(false)} className="absolute right-3 top-3 rounded-lg bg-white/60 px-2.5 py-1.5 text-xs font-semibold text-brand-900 shadow">Close</button>
            {sidebarBody(false, () => setMobileOpen(false))}
          </aside>
        </div>
      )}

      <div className={`${collapsed ? "lg:pl-[108px]" : "lg:pl-[288px]"} transition-[padding] duration-300`}>
        {/* Floating white liquid-glass top bar with icon actions */}
        <header className="fcai-glass sticky top-4 z-30 mx-6 mt-4 rounded-[24px]">
          <div className="flex items-center gap-2 px-3 py-2.5 sm:px-6">
            <button type="button" onClick={() => (window.innerWidth < 1024 ? setMobileOpen(true) : toggleCollapsed())}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-700 shadow-sm hover:bg-white" title={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-label="Toggle sidebar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5"><path d="m14 6-6 6 6 6" /></svg>
            </button>
            <span className="font-bold text-brand-900">FCAI · First Class AI</span>
            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              {updateInfo?.available && (
                <button type="button" onClick={() => void openDesktopSettings()} title={`Desktop update v${updateInfo.version} available — click to install (single click)`}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white shadow hover:bg-emerald-500">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></svg>
                  <span className="hidden sm:inline">Update v{updateInfo.version}</span>
                </button>
              )}
              <button type="button" onClick={refresh} title="Refresh page" aria-label="Refresh page"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white/80 text-slate-700 shadow-sm hover:bg-white">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>
              </button>
              <span className="hidden items-center gap-2 sm:flex" title={user ? `${user.fullName} · ${user.roleName || ""}` : undefined}>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">{initials}</span>
                <span className="hidden max-w-[150px] truncate text-sm font-semibold text-slate-700 xl:inline">{user?.fullName || ""}</span>
              </span>
              <button type="button" onClick={logout} title="Sign out (end this session)" aria-label="Sign out"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-red-600 text-white shadow hover:bg-red-500">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
              </button>
            </div>
          </div>
        </header>

        <main className="fcai-sheet fcai-glass mx-4 my-5 max-w-none rounded-[28px] px-4 py-6 sm:mx-6 sm:px-6">{children}</main>
        <footer className="border-t border-white/15 px-6 py-4 text-center text-xs text-slate-300/80">
          FCAI – First Class AI · First Class Employment (Private) Limited, Sri Lanka · AI evaluations are advisory and require human review.
        </footer>
      </div>
    </div>
  );
}
