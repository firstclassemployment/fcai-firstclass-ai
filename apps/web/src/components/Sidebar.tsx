"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiGet, apiPost } from "@/lib/client";
import BrandLogo from "./BrandLogo";

const NAV: { href: string; label: string; icon: string; perm?: string }[] = [
  { href: "/dashboard", label: "Dashboard", icon: "◈" },
  { href: "/employers", label: "Employers", icon: "🏢" },
  { href: "/countries", label: "Countries", icon: "🌍" },
  { href: "/jobs", label: "Jobs & Occupations", icon: "💼" },
  { href: "/visas", label: "Visa Categories", icon: "🛂" },
  { href: "/applicants", label: "Applicants", icon: "👥" },
  { href: "/interviews", label: "Interviews", icon: "🎙️" },
  { href: "/questions", label: "Question Bank & Answers", icon: "❓" },
  { href: "/reports", label: "Reports", icon: "📄" },
  { href: "/users", label: "Staff & Roles", icon: "🔐", perm: "users:manage" },
  { href: "/audit", label: "Audit Log", icon: "🧾", perm: "audit:view" },
  { href: "/settings", label: "Settings & AI", icon: "⚙️" },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [perms, setPerms] = useState<string[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    apiGet("/api/auth/me").then(d => { setUser(d.user); setPerms(d.permissions || []); }).catch(() => router.push("/login"));
  }, [router]);

  async function logout() {
    if (!confirm("Sign out of FCAI?\n\nYour session will end on this device. You will need to sign in again (email+password or mobile OTP) to continue.")) return;
    await apiPost("/api/auth/logout").catch(() => null);
    router.push("/login"); router.refresh();
  }

  const visible = NAV.filter(n => !n.perm || perms.includes(n.perm) || user?.role === "SUPER_ADMIN");
  const nav = (
    <>
      <div className="flex shrink-0 items-center gap-3 px-5 py-5">
        <BrandLogo size={44} tileClassName="flex items-center justify-center rounded-xl bg-gold font-black text-brand-900" />
        <div>
          <p className="text-base font-bold leading-tight text-white">FCAI</p>
          <p className="text-[11px] leading-tight text-brand-100/80">First Class Employment (Pvt) Ltd</p>
        </div>
      </div>
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {visible.map(n => {
          const active = pathname === n.href || pathname.startsWith(n.href + "/");
          return (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-white text-brand-900 shadow" : "text-brand-100 hover:bg-white/10 hover:text-white"}`}>
              <span className="w-5 text-center">{n.icon}</span>{n.label}
            </Link>
          );
        })}
      </nav>
      <div className="shrink-0 border-t border-white/10 px-5 py-4">
        <p className="truncate text-sm font-semibold text-white">{user?.fullName || "…"}</p>
        <p className="truncate text-xs text-brand-100/70">{user?.roleName || ""}</p>
        <button onClick={logout} className="mt-3 w-full rounded-lg bg-red-600/90 px-3 py-2.5 text-sm font-bold text-white shadow hover:bg-red-500" title="End this session on this device">⏻ Sign out</button>
      </div>
    </>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-brand-900 lg:flex">{nav}</aside>
      <div className="sticky top-0 z-30 flex items-center justify-between bg-brand-900 px-4 py-3 lg:hidden">
        <span className="font-bold text-white">FCAI · First Class AI</span>
        <button onClick={() => setOpen(!open)} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm text-white">{open ? "Close" : "Menu"}</button>
      </div>
      {open && <aside className="fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-brand-900 shadow-2xl lg:hidden">{nav}</aside>}
    </>
  );
}
