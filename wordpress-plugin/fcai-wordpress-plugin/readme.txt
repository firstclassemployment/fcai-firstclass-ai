=== FCAI – First Class AI Interview Integration ===
Contributors: firstclassemployment
Tags: recruitment, interview, ai, embassy-mock-interview, jobapp
Requires at least: 5.8
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 1.0.4
License: GPLv2 or later

Connects JobApp.lk to the central FCAI platform by First Class Employment (Private) Limited, Sri Lanka.

== Description ==
Staff with the `fcai_manage` capability (Administrators and the FCAI Manager role) can:
* Configure the central FCAI API base URL + API key (FCAI → Settings). The key is stored in WordPress options, used only server-side, and never exposed to frontend JavaScript.
* Create interview invitations for applicants (name, passport, contact, job/position, type, language, experience).
* Generate the secure one-time applicant link (FCEI-DDMMYYYY-000125) returned by the central system.
* View interview status and advisory AI scores, and sync a single interview's latest status/result.
* View plugin logs (FCAI → Logs).

Applicants complete interviews in the central FCAI portal with Sarah, the AI interviewer — not inside WordPress.

== Installation ==
1. Upload the `fcai-wordpress-plugin` folder to `wp-content/plugins/` (or Plugins → Add New → Upload Plugin → `fcai-wordpress-plugin.zip`), then Activate.
2. Go to FCAI → Settings. Set the Central FCAI API base URL (`https://fcai.firstclassemployment.com`) and the API key matching `WORDPRESS_API_KEY` on the central server.
3. FCAI → Create Interview: fill the applicant details and create the invitation. Send the resulting secure link to the applicant through a private channel only.

== Privacy ==
Passport numbers are confidential: they are sent only to the central FCAI API over the configured connection (use HTTPS in production) and are used by the applicant to verify identity. Configure the central server with HTTPS and rotate `WORDPRESS_API_KEY` if it is ever exposed.

== Changelog ==
= 1.0.0 =
* Initial release: settings, dashboard, interview creation, status sync, logs, FCAI Manager role.
