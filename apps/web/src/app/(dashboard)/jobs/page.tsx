"use client";
import { useEffect, useState } from "react";
import EntityPage from "@/components/EntityPage";
import { Badge, btnSecondary } from "@/components/ui";
import { apiGet } from "@/lib/client";

export default function Page() {
  const [tab, setTab] = useState<"jobs" | "occupations">("jobs");
  return (
    <div>
      <div className="no-print mb-4 flex gap-2">
        <button className={tab === "jobs" ? btnSecondary + " border-brand-600 bg-brand-50 text-brand-700" : btnSecondary} onClick={() => setTab("jobs")}>Jobs</button>
        <button className={tab === "occupations" ? btnSecondary + " border-brand-600 bg-brand-50 text-brand-700" : btnSecondary} onClick={() => setTab("occupations")}>Occupations</button>
      </div>
      {tab === "jobs" ? <JobsTab /> : <OccupationsTab />}
    </div>
  );
}

function JobsTab() {
  return <EntityPage title="Jobs" subtitle="Each job drives Sarah's occupation-specific questions. Add unlimited occupations under the Occupations tab." apiPath="/api/jobs"
    columns={[
      { key: "title", label: "Job", render: r => <span className="font-semibold text-brand-900">{r.title}<span className="block text-xs font-normal text-slate-400">{r.occupation?.name || r.occupationCategory || ""} · {r.country?.name || ""} · {r.workLocation || ""}</span></span> },
      { key: "employer", label: "Employer", render: r => r.employer?.companyName || "—" },
      { key: "salary", label: "Salary / Contract", render: r => <span>{r.salary || "—"}<span className="block text-xs text-slate-400">{r.contractDuration || ""}</span></span> },
      { key: "interviewType", label: "Interview Type" },
      { key: "status", label: "Status", render: r => <Badge value={r.status} /> },
    ]}
    fields={[
      { name: "title", label: "Job Title", required: true, span2: true },
      { name: "employerId", label: "Employer", type: "select", optionsPath: "/api/employers", optionsLabel: o => o.companyName },
      { name: "countryId", label: "Country", type: "select", optionsPath: "/api/countries" },
      { name: "occupationId", label: "Occupation", type: "select", optionsPath: "/api/occupations" },
      { name: "occupationCategory", label: "Occupation Category (free text)" },
      { name: "interviewType", label: "Interview Type", type: "select", staticOptions: [
        { value: "EMBASSY_MOCK", label: "Embassy Mock" }, { value: "AGENCY", label: "Agency Interview" }, { value: "LIVE", label: "Live (staff-conducted)" }, { value: "EMPLOYER", label: "Employer" }, { value: "TECHNICAL", label: "Technical" },
        { value: "COMMUNICATION", label: "Communication" }, { value: "PRACTICE", label: "Practice" } ] },
      { name: "interviewLanguage", label: "Interview Language" },
      { name: "salary", label: "Salary" },
      { name: "contractDuration", label: "Contract Duration" },
      { name: "workLocation", label: "Work Location" },
      { name: "description", label: "Job Description", type: "textarea" },
      { name: "responsibilities", label: "Responsibilities", type: "textarea" },
      { name: "requiredExperience", label: "Required Experience", type: "textarea" },
      { name: "requiredQualifications", label: "Required Qualifications", type: "textarea" },
      { name: "requiredSkills", label: "Required Skills", type: "textarea" },
      { name: "employmentConditions", label: "Employment Conditions", type: "textarea" },
      { name: "status", label: "Status", type: "select", staticOptions: [{ value: "OPEN", label: "Open" }, { value: "CLOSED", label: "Closed" }, { value: "DRAFT", label: "Draft" }] },
    ]} defaults={{ status: "OPEN", interviewType: "EMBASSY_MOCK", interviewLanguage: "English" }} />;
}

function OccupationsTab() {
  return <EntityPage title="Occupations" subtitle="Electrician, Pipe Fitter, Welder, Chef, Caregiver… Sarah asks occupation-specific questions from the bank." apiPath="/api/occupations"
    columns={[
      { key: "name", label: "Occupation", render: r => <span className="font-semibold text-brand-900">{r.name}<span className="block text-xs font-normal text-slate-400">{r.category || ""}</span></span> },
      { key: "description", label: "Description" },
      { key: "_count", label: "Jobs / Questions", render: r => `${r._count?.jobs ?? 0} / ${r._count?.questions ?? 0}` },
    ]}
    fields={[
      { name: "name", label: "Occupation Name", required: true },
      { name: "category", label: "Category" },
      { name: "description", label: "Description", type: "textarea" },
    ]} />;
}
