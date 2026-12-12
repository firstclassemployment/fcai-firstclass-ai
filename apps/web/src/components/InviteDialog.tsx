"use client";
import { useEffect, useState } from "react";
import { apiPost, apiGet } from "@/lib/client";
import { Modal, Field, TextInput, TextArea, SelectInput, FormError, Alert, btnPrimary, btnSecondary, CopyButton } from "./ui";

export interface InviteInterview {
  id: string; reference: string; status: string;
  applicant?: { fullName?: string; email?: string | null; telephone?: string | null } | null;
}

type Channel = "email" | "whatsapp" | "sms";

/**
 * Invite applicant dialog: email (SMTP), WhatsApp via wa.me (no API/key needed),
 * and SMS via Dialog eSMS username/password or e-SMS.lk token.
 * Every action generates a FRESH secure link server-side (previous link stops working).
 * SMS credentials are entered here, sent once to the FCAI server, and never stored.
 */
export default function InviteDialog({ interview, open, onClose }: { interview: InviteInterview | null; open: boolean; onClose: () => void }) {
  const [channel, setChannel] = useState<Channel>("email");
  const [emailTo, setEmailTo] = useState("");
  const [phone, setPhone] = useState("");
  const [provider, setProvider] = useState<"dialog" | "esmslk">("dialog");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [senderId, setSenderId] = useState("");
  const [gatewayUrl, setGatewayUrl] = useState("");
  const [customMessage, setCustomMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<any>(null);
  const [serverMasks, setServerMasks] = useState<string[]>([]);
  const [hasServerDialogPassword, setHasServerDialogPassword] = useState(false);

  useEffect(() => {
    if (open && interview) {
      setChannel("email");
      setEmailTo(interview.applicant?.email || "");
      setPhone(interview.applicant?.telephone || "");
      setCustomMessage("");
      setResult(null);
      setErr("");
      setPassword("");
      // Prefill Dialog defaults configured on the server (.env): username + approved masks.
      apiGet("/api/settings").then((d: any) => {
        const f = d?.envFlags || {};
        if (f.dialogEsmsUsername) setUsername((prev) => prev || f.dialogEsmsUsername);
        const masks: string[] = Array.isArray(f.dialogEsmsMasks) ? f.dialogEsmsMasks : [];
        setServerMasks(masks);
        setHasServerDialogPassword(!!f.hasDialogEsmsPassword);
        if (masks.length) setSenderId((prev) => prev || masks[0]);
      }).catch(() => null);
    }
  }, [open, interview]);

  if (!interview) return null;

  const closed = ["COMPLETED", "REVIEWED", "CANCELLED"].includes(interview.status);

  async function act() {
    setBusy(true); setErr(""); setResult(null);
    try {
      const body: Record<string, unknown> = { channel, message: customMessage || undefined };
      if (channel === "email") body.to = emailTo;
      if (channel === "whatsapp") body.phone = phone;
      if (channel === "sms") {
        body.provider = provider;
        body.phone = phone;
        body.username = username;
        body.password = password;
        body.apiToken = password;
        body.senderId = senderId;
        body.gatewayUrl = gatewayUrl || undefined;
      }
      const r = await apiPost(`/api/interviews/${interview!.id}/invite`, body);
      setResult(r);
      setPassword(""); // never keep credentials in component state longer than needed
    } catch (e: any) {
      setErr(e.message);
    }
    setBusy(false);
  }

  const primaryLabel = channel === "email" ? "✉️ Generate link & send email" : channel === "whatsapp" ? "💬 Generate link & prepare WhatsApp" : "📱 Generate link & send SMS";

  return (
    <Modal open={open} title={`Invite applicant — ${interview.reference}`} onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap gap-2">
        {([["email", "Email"], ["whatsapp", "💬 WhatsApp (no API)"], ["sms", "📱 SMS (eSMS)"]] as [Channel, string][]).map(([c, label]) => (
          <button key={c} type="button" onClick={() => { setChannel(c); setErr(""); }}
            className={channel === c ? btnPrimary : btnSecondary}>
            {c === "email" && (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`h-4 w-4 ${channel === c ? "text-white" : "text-brand-600"}`} aria-hidden="true">
                <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" />
              </svg>
            )}
            {label}
          </button>
        ))}
      </div>

      <Alert tone="warn">
        Sending generates a <strong>fresh secure link</strong> for this interview — any previous link stops working.
        The applicant verifies with their passport number, and the link expires per Settings (default 72 hours).
      </Alert>
      <FormError msg={err} />
      {closed && <FormError msg="This interview is completed/cancelled, so a new invitation link cannot be issued." />}

      {channel === "email" && (
        <Field label="Send to email">
          <TextInput type="email" value={emailTo} onChange={e => setEmailTo(e.target.value)} placeholder="applicant@example.com" />
        </Field>
      )}

      {channel === "whatsapp" && (
        <div>
          <Field label="WhatsApp number (Sri Lanka or international)" hint="No WhatsApp API or key needed: FCAI prepares a wa.me message link — you press send in WhatsApp.">
            <TextInput value={phone} onChange={e => setPhone(e.target.value)} placeholder="07XXXXXXXX" />
          </Field>
        </div>
      )}

      {channel === "sms" && (
        <div className="space-y-4">
          <Field label="SMS gateway">
            <SelectInput value={provider} onChange={e => setProvider(e.target.value as "dialog" | "esmslk")}>
              <option value="dialog">Dialog eSMS — API username &amp; password</option>
              <option value="esmslk">e-SMS.lk v3 — Bearer API token</option>
            </SelectInput>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            {provider === "dialog" ? (
              <>
                <Field label="Dialog eSMS API username" hint="API users keep their original username (portal users now use username-web).">
                  <TextInput value={username} onChange={e => setUsername(e.target.value)} placeholder="947xxxxxxxx" autoComplete="off" />
                </Field>
                <Field label="Dialog eSMS API password" hint={hasServerDialogPassword ? "Leave blank to use the server-saved password (.env)." : undefined}>
                  <TextInput type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="off" placeholder={hasServerDialogPassword ? "•••••••• (saved on server)" : ""} />
                </Field>
                <Field label="Sending mask / source address (optional, max 11 chars)" hint={serverMasks.length ? `Approved masks on this account: ${serverMasks.join(", ")}` : undefined}>
                  <TextInput value={senderId} onChange={e => setSenderId(e.target.value)} placeholder="FIRST CLASS" list="fcai-dialog-masks" />
                  <datalist id="fcai-dialog-masks">{serverMasks.map((m) => <option key={m} value={m} />)}</datalist>
                </Field>
              </>
            ) : (
              <>
                <Field label="e-SMS.lk API token" hint="From your e-SMS.lk dashboard under API tokens. Sent only for this request.">
                  <TextInput type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="off" />
                </Field>
                <Field label="Approved sender ID (required, max 11 chars)">
                  <TextInput value={senderId} onChange={e => setSenderId(e.target.value)} placeholder="FCE" />
                </Field>
              </>
            )}
            <Field label="Phone number">
              <TextInput value={phone} onChange={e => setPhone(e.target.value)} placeholder="07XXXXXXXX" />
            </Field>
            <Field label="Gateway base URL (advanced, optional)">
              <TextInput value={gatewayUrl} onChange={e => setGatewayUrl(e.target.value)} placeholder={provider === "dialog" ? "https://esms.dialog.lk" : "https://e-sms.lk/api/v3"} />
            </Field>
          </div>
          <p className="text-xs text-slate-400">Credentials are forwarded to the gateway for this single send only — they are never stored in FCAI, shown again, or written to logs. SMS cost is charged by your gateway provider per segment.</p>
        </div>
      )}

      <div className="mt-4">
        <Field label="Message (optional custom text)" hint="Leave blank for the standard FCAI invitation. You may use {link} and {reference} placeholders.">
          <TextArea rows={4} value={customMessage} onChange={e => setCustomMessage(e.target.value)}
            placeholder={"Hello {firstName}, please attend your mock interview: {link} (Ref: {reference})"} />
        </Field>
      </div>

      {result && (
        <div className="mt-4 space-y-3">
          <Alert tone={result.sent ? "success" : "info"}>
            {result.resultMessage || result.error || (result.prepared ? "WhatsApp invitation prepared — open WhatsApp below to send it (no API/key needed)." : "Invitation prepared.")}
            {result.campaignId ? <span className="block text-xs">Provider campaign/reference: {result.campaignId}</span> : null}
            {result.transactionId ? <span className="block text-xs">Dialog transaction_id: {result.transactionId} (use “Check status” via API /api/esms/check-transaction)</span> : null}
          </Alert>
          {result.link && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Fresh secure link (copy now if you need to send manually)</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-lg bg-slate-50 px-3 py-2 text-xs">{result.link}</code>
                <CopyButton text={result.link} />
              </div>
            </div>
          )}
          {result.waUrl && (
            <a href={result.waUrl} target="_blank" rel="noreferrer" className={btnPrimary}>💬 Open WhatsApp with this message →</a>
          )}
          {result.message && (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Message used</p>
              <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 px-3 py-2 text-xs">{result.message}</pre>
            </div>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" className={btnSecondary} onClick={onClose}>Close</button>
        <button type="button" className={btnPrimary} disabled={busy || closed} onClick={act}>{busy ? "Working…" : primaryLabel}</button>
      </div>
    </Modal>
  );
}
