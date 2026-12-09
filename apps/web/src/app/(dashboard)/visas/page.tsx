"use client";
import EntityPage from "@/components/EntityPage";
import { Badge } from "@/components/ui";
const TYPES = ["EMPLOYMENT","WORK_PERMIT","LONG_STAY","STUDENT","INTERNSHIP","OTHER"].map(v => ({ value: v, label: v.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) }));
export default function Page() {
  return <EntityPage title="Visa Categories" subtitle="Configurable per country. Immigration rules must be verified by staff — never hardcode them as fact." apiPath="/api/visas"
    columns={[
      { key: "name", label: "Visa", render: r => <span className="font-semibold text-brand-900">{r.name}<span className="block text-xs font-normal text-slate-400">{r.country?.name || "General / all countries"}</span></span> },
      { key: "type", label: "Type", render: r => <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold">{r.type}</span> },
      { key: "isActive", label: "Active", render: r => <Badge value={r.isActive ? "ACTIVE" : "INACTIVE"} /> },
    ]}
    fields={[
      { name: "name", label: "Visa Name", required: true },
      { name: "type", label: "Visa Type", type: "select", staticOptions: TYPES },
      { name: "countryId", label: "Country (blank = general)", type: "select", optionsPath: "/api/countries" },
      { name: "eligibility", label: "Eligibility Requirements", type: "textarea" },
      { name: "requiredDocuments", label: "Required Documents", type: "textarea" },
      { name: "interviewRequirements", label: "Interview Requirements", type: "textarea" },
      { name: "commonQuestions", label: "Common Interview Questions", type: "textarea" },
      { name: "topics", label: "Important Interview Topics", type: "textarea" },
      { name: "instructions", label: "Additional Instructions", type: "textarea" },
      { name: "isActive", label: "Active", type: "checkbox" },
    ]} defaults={{ isActive: true, type: "EMPLOYMENT" }} />;
}
