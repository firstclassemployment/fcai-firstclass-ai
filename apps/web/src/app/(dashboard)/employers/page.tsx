"use client";
import EntityPage from "@/components/EntityPage";
import { Badge } from "@/components/ui";
export default function Page() {
  return <EntityPage title="Employers" subtitle="Employers in any country, each with their own interview configuration." apiPath="/api/employers"
    columns={[
      { key: "companyName", label: "Company", render: r => <span className="font-semibold text-brand-900">{r.companyName}<span className="block text-xs font-normal text-slate-400">{r.country?.name || r.countryName || ""} · {r.industry || ""}</span></span> },
      { key: "contactPerson", label: "Contact", render: r => <span>{r.contactPerson || "—"}<span className="block text-xs text-slate-400">{r.email || ""} {r.telephone || ""}</span></span> },
      { key: "status", label: "Status", render: r => <Badge value={r.status} /> },
      { key: "_count", label: "Jobs / Interviews", render: r => `${r._count?.jobs ?? 0} / ${r._count?.interviews ?? 0}` },
    ]}
    fields={[
      { name: "companyName", label: "Company Name", required: true, span2: true },
      { name: "countryId", label: "Country", type: "select", optionsPath: "/api/countries" },
      { name: "countryName", label: "Country (free text fallback)" },
      { name: "industry", label: "Industry" },
      { name: "contactPerson", label: "Contact Person" },
      { name: "email", label: "Email", type: "email" },
      { name: "telephone", label: "Telephone", type: "tel" },
      { name: "website", label: "Website", type: "url" },
      { name: "address", label: "Company Address", type: "textarea" },
      { name: "description", label: "Company Description", type: "textarea" },
      { name: "interviewRequirements", label: "Interview Requirements", type: "textarea" },
      { name: "interviewInstructions", label: "Interview Instructions (for Sarah/applicants)", type: "textarea" },
      { name: "notes", label: "Notes", type: "textarea" },
      { name: "status", label: "Status", type: "select", staticOptions: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }] },
    ]} defaults={{ status: "ACTIVE" }} />;
}
