# FCAI User Manual

## Roles at a glance
**Super Administrator** (users, settings, AI config, audit) · **Administrator** (settings, all operations) ·
**Recruitment Manager** (employers/countries/jobs/visas/applicants/interviews/reports) ·
**Interview Manager** (+ questions/approved answers, passport unmasked, recordings) ·
**Recruitment/Interview Officer** (day-to-day applicants & interviews; passport masked) ·
**Report Viewer** (read reports/dashboard) · **Employer User** (restricted reports; never passport/contact PII).
Your sidebar only shows modules your role may use.

**Signing in (two options on the login page):** (1) **Email + Password** as before; or (2) **Mobile OTP** — enter the mobile number registered on your staff account (Super Admin sets it in *Staff & Roles → Edit → Mobile Number*), choose **SMS** (6-digit code texted from the “FIRST CLASS” Dialog eSMS mask) or **Email** (code emailed to your registered address from the company mailbox), then enter the code within 10 minutes (resend available after 30s; 5 attempts max). Staff without a registered mobile use email+password.

## Staff workflow
1. **Set up reference data once:** Countries (embassy, documents, procedures — verify and edit the seeded text) →
   Employers → Occupations & Jobs (the job drives Sarah's questions) → Visa Categories.
2. **Applicants → New Applicant:** personal, passport, position/job, experience, skills. Upload documents on the
   applicant page (CV, passport bio page, **Contract, PCC, Medical, Work Permit**, education/professional
   certificates, experience letters — the profile also shows a required-documents checklist for
   CV / Passport Bio / Contract / PCC / Medical / Work Permit).
3. **New Interview:** pick applicant + job; optionally override employer/country/visa, type
   (Embassy Mock / **Agency** / Employer / Technical / Communication / Practice), mode (Assessment = no coaching, scores hidden;
   Practice = feedback shown), language, schedule, assigned staff.
   **Agency Interview** = recruitment-agency screening — opportunity/employer knowledge, document readiness
   (passport, CV, certificates, PCC, medical, contract/work permit), document consistency, agreed terms
   (salary/hours/accommodation/duration), motivation and readiness to travel — plus occupation/employer/
   communication questions; it does not replace the embassy mock.
   **Pinned questions:** in **Question Bank**, click **📌 Pin** on any question to always include it in new
   interviews — pinned questions stay on top (first in the Question Bank list and asked first in the interview);
   click again to unpin. You can also click-pick questions in the
   *“Pin specific questions for this interview”* box on the New Interview form to force-include them for that
   interview only. Only active + approved questions can be pinned.
   Copy the secure link and send it to the applicant
   **through a private channel only** (email/SMS/WhatsApp to the applicant — never publicly).
   Or use **✉️ Invite applicant** (interview screen or list) to send it for you — every send generates a
   **fresh secure link** (previous links stop working): **Email** via the server's SMTP settings (if SMTP isn't
   configured yet, FCAI prepares the message/link for you to copy); **WhatsApp (no API)** prepares a `wa.me`
   message on the applicant's number for you to open and press send in WhatsApp — no WhatsApp API or key needed;
   **SMS** opens the eSMS dialog — choose **Dialog eSMS** (API **username & password**, optional sender
   mask) or **e-SMS.lk** (Bearer API token + approved sender ID), confirm the phone/message, and send. If the
   server has Dialog defaults configured (`DIALOG_ESMS_*` in `.env`: username `firstclassAPI`, approved masks
   **FIRST CLASS** and **Jobapp.lk**), the dialog pre-fills them and you may leave the password blank.
   Per-send credentials are used for that single send only and are never saved by the dialog; server `.env`
   credentials live only in the git-ignored server environment file. Email sends from
   `info@firstclassemployment.com` via Hostinger SMTP (`smtp.hostinger.com:587`, configured in `.env`). You can also write a custom
   message using `{link}` and `{reference}` placeholders.
4. **While they interview:** status moves LINK_GENERATED → STARTED → IN_PROGRESS on the Interviews list.
5. **Review:** open the interview → *Responses & Evaluation*: read each answer, AI scores (0–100 per criterion),
   positive/missing/incorrect points and suggestions. Correct any score, add a reviewer comment. Then set Staff
   Remarks + Result recommendation → **Save review**, or **Finalise review** (status REVIEWED).
   **Edit/delete on the interview detail page:** ✏️ edit a previously asked question’s wording or a recorded
   answer; the **Interview video** player shows one video for the whole interview (older interviews recorded
   per-answer play through automatically as one video, part by part; 🗑️ delete a recording/part there), an answer (question stays, shown unanswered),
   or a question (its answer + evaluation go too, remaining questions renumber and the overall score/report are
   recalculated/cleared); edit Status/Result/Remarks/**Scheduled date**/**Assigned staff** → *Save details*;
   🗑️ *Delete interview* (header, or 🗑️ Delete in the Interviews list) permanently removes the interview with its
   recordings. All deletions/edits are audit-logged and need the *interviews:manage* permission.
   **Live interviews (staff-conducted):** schedule with type **Live Interview** exactly like any other
   interview (applicant gets the same secure link/invite). At the scheduled time, staff open
   **🎥 Join live interview** on the interview page (separate window): tap Join (camera/mic), the applicant
   joins from their link into a waiting room, then talk face-to-face. Send guide questions one at a time
   from the Guide questions panel (they appear on the applicant’s screen), optionally **Record call**
   (one video saved to the interview’s Recordings; only with applicant consent), take notes, then
   **End & complete interview** to mark it Completed with duration. Applicants on mobile should open the
   link in Chrome/Safari (see above) so camera/mic work.
6. **Report:** *Report* tab (or Reports list) shows the branded report — use **Print / Save as PDF**. It is labelled
   advisory; share only with authorised people (passport numbers are not printed in reports).
7. **Questions:** maintain the bank by occupation/country/employer/visa. Use *Approved answer* to version answers
   (key points = what semantic evaluation looks for). *AI draft questions* creates unapproved drafts for you to approve.
8. **Settings:** scoring weights (must total 100), Sarah's greeting/introduction/closing scripts, interview rules,
   AI provider status. Restart the server after changing `.env` values (provider, keys, link base).

## Applicant guide (send with the link)
1. Open your link from First Class Employment. Enter your **passport number** exactly as on your application.
2. Read the instructions. Allow camera + microphone when asked; test speaking (the bars should move).
3. Tick the **recording consent** box if you agree (the interview is recorded securely for evaluation).
   You may continue without recording consent — answers are still submitted.
4. Press **Begin**. Sarah (our **AI interviewer**) greets you and asks one question at a time.
   By default the interview is **voice-only**: there is no typed answer box and no mic button to tap — Sarah speaks the question, the microphone opens automatically, you speak your answer, and it is **sent automatically** after a full **10-second silence pause** (every word resets the pause, so Sarah never jumps in mid-answer and you can think for 8–10 seconds between words; a live countdown shows her wait; tap **Submit answer** any time to send sooner). The auto-send tick box is not shown (auto-send is the default). Staff can turn the text box back on via Settings → Interview Rules → *Voice-only mode* (off = text box + manual “Answer by voice” button return; the box also automatically returns on browsers without speech recognition, e.g. iPhone Safari/Firefox, where typing is the only option) and can change the pause (3–30s) there too. **Android:** Chrome gives the full voice experience (Sarah speaks + applicant speaks); Samsung Internet/Opera usually behave the same where speech recognition is offered, otherwise typing appears automatically; links opened inside WhatsApp/Facebook in-app browsers block camera/mic/voice — the portal detects this, offers “Open in Chrome”, and shows the ⋮ → Site settings permission steps. Sarah’s voice can be muted with **Voice on/off**, **Hear Sarah again** repeats the current question, and **End interview now** is the red button at the bottom. Confirmation shows immediately after your last answer. (Staff: upload Sarah’s profile image in Settings → *Sarah Profile Image*; until then the default gold “S” circle is shown.)
5. Answer truthfully, consistently with your documents. There is no benefit to guessing — staff review every answer.
6. When Sarah closes the interview, note your reference (e.g. `FCEI-09122026-000125`) and close the page.

## WordPress (JobApp.lk) guide
FCAI → **Settings**: enter the central API base URL (`https://fcai.firstclassemployment.com`, no trailing path) and the
`WORDPRESS_API_KEY` shared secret. FCAI → **Create Interview**: fill applicant details (passport required), pick the
job if applicable, create — copy the secure link and send it privately. FCAI → **Interviews**: view status/scores and
*Sync status* per row. FCAI → **Logs**: plugin/API errors. Full install steps: `docs/DEPLOYMENT.md`.

## Desktop app guide
Install `FCAI-Setup.exe`, launch **FCAI – First Class AI**. The app opens its **Settings & Customiser** screen, where you can customise:
- **Connection:** central server URL (default `https://fcai.firstclassemployment.com`; use `http://localhost:3000` for local testing) with **Test connection**; whether FCAI **opens directly on startup** or Settings opens first; whether to **check for desktop updates** on startup (active only if IT configured an update feed); and the **menu-bar toggle** (toggle bar — hide/show the app menu, also in View → Menu Bar).
- **Appearance:** **upload your company logo** (PNG/JPG/SVG/WebP, max 5 MB — applied to the Settings header and the app window/taskbar icon on that computer) or remove it to restore the default FCAI logo; **accent colour** picker + preset swatches (First Class gold `#c9a227` by default) applied to the Settings branding/buttons on that computer.
- **↻ Refresh** saves your current customisations and reloads the screen; **Save settings** keeps you on the screen; **Save & open FCAI** saves and connects.
- **Diagnostics:** open the log folder, or **reset settings** to defaults (URL, gold colour, default logo, menu bar on).

Settings persist on that computer only (staff data stays on the server; the web system keeps its own First Class branding).
Inside FCAI, press **Ctrl + ,** or use the **FCAI → Settings** app menu to return here at any time
(the menu also provides Reload/Refresh, zoom, and standard Edit commands). Sign in with your staff account — everything
else works exactly as in the browser.

**Updating the desktop app (single click — no uninstall):** in Settings → **Desktop updates**, press
*Check for updates*; if a newer version is published, press *Install update* and the app downloads it (progress bar)
and restarts into the new version by itself. The feed URL defaults to
`https://fcai.firstclassemployment.com/api/desktop-updates` (served by FCAI itself); for local testing you can set it
to `http://localhost:3000/api/desktop-updates`. The *check on startup* toggle only controls the automatic startup
check — the manual buttons always work.

## Troubleshooting
- *“Invalid or expired interview link”* → the token expired (default 72h) or was regenerated. Staff: regenerate the link on the interview and resend.
- *Passport does not match* → check the applicant record's passport number (role permitting) and that the applicant typed it exactly (spaces ignored).
- *No voice recognition* → use Chrome/Edge; otherwise type answers (always available). Camera/mic blocked → allow site permissions, or continue typed.
- *Interview questions look generic* → the applicant has no job linked; link a job (occupation) on the applicant/interview so Sarah selects technical questions.
- *AI evaluation says “mock-heuristic”* → no LLM provider answered in time; the heuristic score is still stored and labelled. Check Settings → AI Provider Status / Ollama.
