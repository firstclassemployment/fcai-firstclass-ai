"use client";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { apiGet, apiPost, apiPut, apiDelete, prettyStatus } from "@/lib/client";
import { PageHeader, Card, Modal, Field, TextInput, TextArea, SelectInput, FormError, EmptyState, Loading, SearchBar, btnPrimary, btnSecondary, btnDanger, Badge } from "./ui";

export interface FieldDef {
  name: string; label: string; type?: "text" | "textarea" | "select" | "checkbox" | "email" | "tel" | "url";
  optionsPath?: string; optionsLabel?: (o: any) => string; optionsValue?: string;
  staticOptions?: { value: string; label: string }[]; placeholder?: string; hint?: string; span2?: boolean; required?: boolean;
}
export interface ColumnDef { key: string; label: string; render?: (row: any) => React.ReactNode }

export default function EntityPage(props: {
  title: string; subtitle?: string; apiPath: string; columns: ColumnDef[]; fields: FieldDef[]; defaults?: Record<string, unknown>;
  renderExtra?: (row: any) => React.ReactNode;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  const [options, setOptions] = useState<Record<string, any[]>>({});
  const [confirmDelete, setConfirmDelete] = useState<any>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "25", ...(q ? { q } : {}) });
      const d = await apiGet(`${props.apiPath}?${params}`);
      setItems(d.items || d || []); setTotal(d.total ?? (d.items || []).length);
    } catch (e: any) { setErr(e.message); }
    setLoading(false);
  }, [page, q, props.apiPath]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const seen = new Set<string>();
    for (const f of props.fields) {
      if (f.type === "select" && f.optionsPath && !seen.has(f.optionsPath)) {
        seen.add(f.optionsPath);
        apiGet(`${f.optionsPath}?pageSize=100`).then(d => {
          const arr = d.items || d;
          setOptions(prev => ({ ...prev, [f.optionsPath!]: Array.isArray(arr) ? arr : [] }));
        }).catch(() => {});
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreate = () => { setEditing(null); setForm({ ...(props.defaults || {}) }); setModal(true); };
  const openEdit = (row: any) => {
    setEditing(row);
    const f: Record<string, any> = {};
    for (const field of props.fields) f[field.name] = row[field.name] ?? "";
    setForm(f); setModal(true);
  };
  async function save(ev: React.FormEvent) {
    ev.preventDefault(); setSaving(true); setErr("");
    try {
      if (editing) await apiPut(`${props.apiPath}/${editing.id}`, form);
      else await apiPost(props.apiPath, form);
      setModal(false); load();
    } catch (e: any) { setErr(e.message); } finally { setSaving(false); }
  }
  async function doDelete() {
    if (!confirmDelete) return;
    try { await apiDelete(`${props.apiPath}/${confirmDelete.id}`); setConfirmDelete(null); load(); }
    catch (e: any) { setErr(e.message); }
  }

  const pages = useMemo(() => Math.max(1, Math.ceil(total / 25)), [total]);

  return (
    <div>
      <PageHeader title={props.title} subtitle={props.subtitle}
        actions={<>
          <SearchBar value={q} onChange={v => { setQ(v); setPage(1); }} placeholder="Search…" />
          <button className={btnPrimary} onClick={openCreate}>+ Add</button>
        </>} />
      <FormError msg={err} />
      {loading ? <Loading /> : items.length === 0 ? (
        <EmptyState title={`No ${props.title.toLowerCase()} yet`} hint="Use “Add” to create the first record." action={<button className={btnPrimary} onClick={openCreate}>+ Add</button>} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead><tr className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              {props.columns.map(c => <th key={c.key} className="px-4 py-3 font-semibold">{c.label}</th>)}
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr></thead>
            <tbody>
              {items.map(row => (
                <tr key={row.id} className="border-b last:border-0 hover:bg-slate-50">
                  {props.columns.map(c => (
                    <td key={c.key} className="max-w-[260px] px-4 py-3 align-top">
                      {c.render ? c.render(row) : (row[c.key] === true ? <Badge value="ACTIVE" /> : row[c.key] === false ? <Badge value="INACTIVE" /> : String(row[c.key] ?? "—"))}
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                    <span className="inline-flex gap-1">
                      {props.renderExtra?.(row)}
                      <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => openEdit(row)}>Edit</button>
                      <button className={btnDanger} onClick={() => setConfirmDelete(row)}>Delete</button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-slate-500">
            <span>{total} record(s)</span>
            <span className="flex items-center gap-2">
              <button className={btnSecondary} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
              <span>Page {page}/{pages}</span>
              <button className={btnSecondary} disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next →</button>
            </span>
          </div>
        </Card>
      )}

      <Modal open={modal} title={editing ? `Edit ${props.title.replace(/s$/, "")}` : `Add ${props.title.replace(/s$/, "")}`} onClose={() => setModal(false)} wide>
        <form onSubmit={save}>
          <FormError msg={err} />
          <div className="grid gap-4 sm:grid-cols-2">
            {props.fields.map(f => (
              <div key={f.name} className={f.span2 || f.type === "textarea" ? "sm:col-span-2" : ""}>
                <Field label={f.label} hint={f.hint}>
                  {f.type === "textarea" ? (
                    <TextArea value={form[f.name] ?? ""} onChange={e => setForm({ ...form, [f.name]: e.target.value })} placeholder={f.placeholder} />
                  ) : f.type === "select" ? (
                    <SelectInput value={form[f.name] ?? ""} onChange={e => setForm({ ...form, [f.name]: e.target.value })}>
                      <option value="">— Select —</option>
                      {(f.staticOptions || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                      {(options[f.optionsPath || ""] || []).map(o => <option key={o.id} value={o[f.optionsValue || "id"]}>{f.optionsLabel ? f.optionsLabel(o) : (o.name || o.companyName || o.title || o.code)}</option>)}
                    </SelectInput>
                  ) : f.type === "checkbox" ? (
                    <span className="inline-flex items-center gap-2 py-2">
                      <input type="checkbox" checked={!!form[f.name]} onChange={e => setForm({ ...form, [f.name]: e.target.checked })} className="h-4 w-4" />
                      <span className="text-sm text-slate-600">{f.label}</span>
                    </span>
                  ) : (
                    <TextInput type={f.type || "text"} required={f.required} value={form[f.name] ?? ""} onChange={e => setForm({ ...form, [f.name]: e.target.value })} placeholder={f.placeholder} />
                  )}
                </Field>
              </div>
            ))}
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => setModal(false)}>Cancel</button>
            <button disabled={saving} className={btnPrimary}>{saving ? "Saving…" : editing ? "Save changes" : "Create"}</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!confirmDelete} title="Confirm delete" onClose={() => setConfirmDelete(null)}>
        <p className="text-sm text-slate-600">Delete this record? This cannot be undone. Related records may prevent deletion.</p>
        <div className="mt-5 flex justify-end gap-2">
          <button className={btnSecondary} onClick={() => setConfirmDelete(null)}>Cancel</button>
          <button className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-500" onClick={doDelete}>Delete</button>
        </div>
      </Modal>
    </div>
  );
}
export { prettyStatus };
