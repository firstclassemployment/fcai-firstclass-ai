import Sidebar from "@/components/Sidebar";
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <Sidebar />
      <div className="lg:pl-64">
        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
        <footer className="border-t border-slate-200 px-6 py-4 text-center text-xs text-slate-400">
          FCAI – First Class AI · First Class Employment (Private) Limited, Sri Lanka · AI evaluations are advisory and require human review.
        </footer>
      </div>
    </div>
  );
}
