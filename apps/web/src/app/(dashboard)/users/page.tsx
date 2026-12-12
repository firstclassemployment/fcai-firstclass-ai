"use client";
import { useCallback, useEffect, useState } from "react";
import { apiGet, apiPost, apiPut, apiDelete, fmtDate } from "@/lib/client";
import { PageHeader, Card, Modal, Field, TextInput, SelectInput, FormError, Loading, SearchBar, btnPrimary, btnSecondary, btnDanger, Badge, Alert } from "@/components/ui";

export default function UsersPage() {
  const [roles, setRoles] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [r, u] = await Promise.all([apiGet("/api/roles"), apiGet(`/api/users?pageSize=100${q ? `&q=${encodeURIComponent(q)}` : ""}`)]);
      setRoles(r); setUsers(u.items || []);
    } catch (e: any) { setErr(e.message); }
    setLoading(false);
  }, [q]);
  useEffect(() => { load(); }, [load]);

  async function save(ev: React.FormEvent) {
    ev.preventDefault(); setErr("");
    try {
      if (editing) await apiPut(`/api/users/${editing.id}`, form);
      else await apiPost("/api/users", form);
      setModal(false); load();
    } catch (e: any) { setErr(e.message); }
  }
  async function toggle(user: any) {
    try { await apiPut(`/api/users/${user.id}`, { isActive: !user.isActive }); load(); } catch (e: any) { setErr(e.message); }
  }
  async function remove(user: any) {
    if (!confirm(`Deactivate ${user.fullName}? Their access will be revoked.`)) return;
    try { await apiDelete(`/api/users/${user.id}`); load(); } catch (e: any) { setErr(e.message); }
  }
  async function deletePermanently(user: any) {
    if (!confirm(`PERMANENTLY DELETE ${user.fullName} (${user.email})?\n\nThis inactive account and its details will be removed forever and cannot be recovered. Interview history is kept (staff name unlinked), and the deletion is recorded in the audit log.`)) return;
    try { await apiDelete(`/api/users/${user.id}?hard=true`); setMsg(`Permanently deleted deactivated account ${user.email}.`); load(); } catch (e: any) { setErr(e.message); }
  }

  return (
    <div>
      <PageHeader title="Staff & Roles" subtitle="Super Administrator controls user creation, activation, deactivation and permanent deletion of inactive accounts. Passwords are hashed (bcrypt) — never stored in plaintext."
        actions={<><SearchBar value={q} onChange={setQ} placeholder="Search staff…" /><button className={btnPrimary} onClick={() => { setEditing(null); setForm({ isActive: true }); setModal(true); }}>+ New Staff User</button></>} />
      <FormError msg={err} />
      {msg && <Alert tone="success">{msg}</Alert>}
      {loading ? <Loading /> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead><tr className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><th className="px-4 py-3">Staff</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Permissions</th><th className="px-4 py-3">Last login</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} className="border-b last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3"><span className="font-semibold text-brand-900">{u.fullName}</span><span className="block text-xs text-slate-400">{u.email}{u.telephone ? ` · 📱 ${u.telephone}` : ""}</span></td>
                  <td className="px-4 py-3">{u.role?.description || u.role?.name}</td>
                  <td className="max-w-[260px] px-4 py-3 text-xs text-slate-500">{(roles.find(r => r.id === u.roleId)?.permissions || []).map((p: any) => p.permission.code).join(", ") || "—"}</td>
                  <td className="px-4 py-3 text-slate-500">{fmtDate(u.lastLoginAt)}</td>
                  <td className="px-4 py-3"><Badge value={u.isActive ? "ACTIVE" : "INACTIVE"} /></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => { setEditing(u); setForm({ fullName: u.fullName, email: u.email, telephone: u.telephone || "", roleId: u.roleId, isActive: u.isActive, password: "" }); setModal(true); }}>Edit</button>{" "}
                    <button className={btnSecondary + " px-2.5 py-1 text-xs"} onClick={() => toggle(u)}>{u.isActive ? "Deactivate" : "Activate"}</button>{" "}
                    {u.isActive ? (
                      <button className={btnDanger} onClick={() => remove(u)}>Deactivate</button>
                    ) : (
                      <button className={btnDanger} onClick={() => deletePermanently(u)} title="Super Admin only: permanently delete this inactive account">Delete permanently</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {roles.map(r => (
          <Card key={r.id} className="p-4">
            <h3 className="font-bold text-brand-900">{r.description || r.name}</h3>
            <p className="text-xs text-slate-400">{r.name} · {r._count?.users ?? 0} user(s)</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {(r.permissions || []).map((p: any) => <span key={p.permission.id} className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">{p.permission.code}</span>)}
            </div>
          </Card>
        ))}
      </div>

      <Modal open={modal} title={editing ? "Edit Staff User" : "New Staff User"} onClose={() => setModal(false)}>
        <form onSubmit={save}>
          <FormError msg={err} />
          <div className="grid gap-4">
            <Field label="Full Name *"><TextInput required value={form.fullName || ""} onChange={e => setForm({ ...form, fullName: e.target.value })} /></Field>
            <Field label="Email *"><TextInput type="email" required value={form.email || ""} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Mobile Number (for OTP login)" hint="Sri Lankan number, e.g. 0771234567. This staff member can then sign in with a 6-digit SMS/email code instead of a password."><TextInput type="tel" inputMode="tel" value={form.telephone || ""} onChange={e => setForm({ ...form, telephone: e.target.value })} placeholder="0771234567" /></Field>
            <Field label={editing ? "New Password (blank = unchanged)" : "Password *"}><TextInput type="password" required={!editing} value={form.password || ""} onChange={e => setForm({ ...form, password: e.target.value })} autoComplete="new-password" /></Field>
            <Field label="Role *"><SelectInput required value={form.roleId || ""} onChange={e => setForm({ ...form, roleId: e.target.value })}><option value="">— Select role —</option>{roles.map(r => <option key={r.id} value={r.id}>{r.description || r.name} ({r.name})</option>)}</SelectInput></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.isActive} onChange={e => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4" /> Active account</label>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => setModal(false)}>Cancel</button>
            <button className={btnPrimary}>{editing ? "Save changes" : "Create user"}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
