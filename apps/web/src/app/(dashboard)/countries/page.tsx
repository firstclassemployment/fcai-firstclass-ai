"use client";
import EntityPage from "@/components/EntityPage";
import { Badge } from "@/components/ui";
export default function Page() {
  return <EntityPage title="Countries" subtitle="Country-specific embassy procedures — never assume one format fits all. All text is configurable." apiPath="/api/countries"
    columns={[
      { key: "name", label: "Country", render: r => <span className="font-semibold text-brand-900">{r.name} <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs">{r.code}</span><span className="block text-xs font-normal text-slate-400">{r.embassyName || ""} {r.embassyLocation ? `· ${r.embassyLocation}` : ""}</span></span> },
      { key: "interviewLanguage", label: "Interview Language" },
      { key: "isActive", label: "Active", render: r => <Badge value={r.isActive ? "ACTIVE" : "INACTIVE"} /> },
      { key: "_count", label: "Employers / Jobs / Visas", render: r => `${r._count?.employers ?? 0} / ${r._count?.jobs ?? 0} / ${r._count?.visas ?? 0}` },
    ]}
    fields={[
      { name: "name", label: "Country Name", required: true },
      { name: "code", label: "Country Code (e.g. GR)", required: true, hint: "ISO-style 2-letter code used for references." },
      { name: "nationality", label: "Nationality" },
      { name: "officialLanguage", label: "Official Language" },
      { name: "additionalLanguages", label: "Additional Languages" },
      { name: "interviewLanguage", label: "Interview Language" },
      { name: "embassyName", label: "Embassy Name" },
      { name: "embassyLocation", label: "Embassy Location" },
      { name: "visaCategories", label: "Visa Categories (text list)", type: "textarea" },
      { name: "instructions", label: "Country-Specific Instructions", type: "textarea" },
      { name: "requiredDocuments", label: "Required Documents", type: "textarea" },
      { name: "procedures", label: "Interview Procedures", type: "textarea", hint: "Configurable — verify with the mission before live use." },
      { name: "isActive", label: "Active", type: "checkbox" },
    ]} defaults={{ isActive: true, interviewLanguage: "English" }} />;
}
