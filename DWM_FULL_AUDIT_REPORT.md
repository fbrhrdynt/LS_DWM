# DWM production audit and deployment

Audit date: 26 October 2026. Workspace: `/opt/dwm`. Production: https://dwm.logisourcedigital.web.id.

**Result:** implemented and deployed DWM **0.9.2** in the existing application. Local HTTP and public HTTPS health checks passed. The final isolated regression run passed **27 test groups**, including Chromium browser checks. Live database table contents matched the verified pre-change snapshot after deployment. This is a bounded production audit, not a claim that every device, integration, input combination or business scenario is defect-free.

## 1. Existing architecture and discovery

- Node.js 22.23.2, ES modules, Express 5, server-rendered EJS. Browser behavior uses plain JavaScript and shared CSS; there is no frontend bundler or separate build artifact.
- SQLite through `node:sqlite`, actual production database `/opt/dwm/data/dwm.sqlite`. WAL mode, foreign keys enabled, 5-second busy timeout. Synchronous transactions use `BEGIN IMMEDIATE`.
- PM2 application `dwm`, process ID 3 in the ubuntu user's PM2 instance, single fork, `/opt/dwm/src/server.js`, production environment, 350 MB restart threshold. Dedicated localhost listener `127.0.0.1:3020`.
- Nginx `/etc/nginx/conf.d/dwm.conf` proxies the DWM hostname to port 3020. HTTPS uses the existing Let's Encrypt certificate; HTTP redirects to HTTPS. Static resources have seven-day caching and gzip. Existing configuration was recorded, not changed or reloaded.
- Authentication: bcrypt, legacy Laravel bcrypt normalization, signed HTTP-only/Secure/SameSite=Lax cookie sessions, database-backed session versions, CSRF tokens, login/reset rate limiting. Reset tokens are hashed, expire, and are consumed transactionally.
- Roles: MASTER/Admin and Supervisor have global report/project/asset access. Operator is project-scoped. Code also retains the legacy project-scoped Staff role; production has two MASTER accounts and one Operator, no Supervisor or Staff accounts.
- Workflow: projects own daily reports and assets. Operators save reports as PENDING; managers validate or re-open them. VALIDATED freezes Operator editing while retaining report/PDF viewing. Manager saves auto-validate. Report copying advances the report date/number and clones its component rows.
- Active modules: authentication/recovery/profile; dashboard; project management; daily report editor and calculations; report validation/copy/deletion; assets; accounts; PDF branding/settings; audit/security diagnostics; system/integrity tools; WebDAV backup integration.
- Report components: `details`, `retorts`, `desanders`, `desilters`, `cuttingsbypassed`, `dailywaste`, `additional`, `personnel`. Main entities: `projects`, `wellinfo`, `xusers`, `assets_list`; security/configuration: `app_settings`, `password_reset_tokens`, `user_security`, `audit_logs`.
- Legacy maintenance, inspection and notification tables remain for historical compatibility. Their retired interfaces were not reintroduced. Legacy route redirects remain.
- Initial business record counts: 2 projects, 4 reports, 3 accounts, 0 assets; four rows in each report component table. Schema and indexes were inspected. Project/report-child lookups already have indexes. No duplicate report numbers, login names or asset numbers were found in the initial data.
- Uploads are stored under `storage/uploads`, outside the static mount. Active upload interfaces handle company/client logos; permitted PNG/JPEG uploads are decoded and normalized to PNG using Sharp. Downloads enforce authentication and project access.
- PDFKit creates daily PDFs; ExcelJS creates the 90-column well summary. Both export routes apply role/project restrictions.
- Backup/WebDAV/cleanup scripts and systemd timer examples exist. No active DWM timer or DWM entry in the current user's crontab was found. No dedicated application job worker was observed.
- Reviewed existing README, release/deployment notes, security/recovery documentation, formula/export documentation, active routes/controllers/middleware/services, UI templates/scripts/styles, PM2 logs and Nginx configuration. Historical logs contained malformed-login exceptions and an SMTP connection reset.
- Route inventory: `audit-evidence/route-inventory.txt`. Existing checks are custom Node scripts; the new regression harness adds isolated HTTP and browser coverage.

## 2. Confirmed defects and fixes

| Finding | Implemented correction and evidence |
| --- | --- |
| Dashboard hid validated reports from Operators, contradicting the current handover workflow | View links remain visible; editing remains protected. Operator dashboard/detail/PDF and edit-denial tests pass. |
| Multipart CSRF deferral also applied to ordinary mutation routes, which never ran the deferred verifier | Multipart requests are accepted only on the three existing upload route patterns; other multipart mutations return 415. Regression verifies logout cannot bypass CSRF. |
| Invalid multipart CSRF left the parsed upload on disk | Deferred verifier removes the request's temporary file before returning 419. File-list comparison test passes. |
| Inline confirmation handlers were blocked by CSP `script-src-attr 'none'` | Replaced inline handlers with `data-confirm` and an external submit listener. Chromium verifies cancelling deletion does not submit. CSP was not weakened. |
| A deactivated account's old session became usable again after reactivation | Status changes bump session version within the same transaction. Old session remains rejected after deactivate/reactivate. |
| Empty/unsupported login request bodies could cause an undefined-body exception | Normalize missing parsed bodies to an empty object. Bodyless login now returns validation status 422. Historical stack trace and regression support this finding. |
| Malformed JSON and oversized payloads returned generic server errors | Parser errors return 400 or 413 without logging request-body parse exceptions. HTTP tests pass. |
| Login return targets accepted browser-normalized backslashes | Reject backslashes and CR/LF in addition to protocol-relative targets. Code-reviewed hardening; this edge case was not separately browser-tested. |
| Concurrent account creation could pass uniqueness validation before asynchronous password hashing | Re-check uniqueness after hashing and immediately before the synchronous insert. Concurrent fixture requests create one account and reject the duplicate with 422. |
| Report input, recalculation and workflow state could commit separately | Save/recalculate/copy operations now keep the dependent changes inside their transaction. Injected workflow failure verifies the report edit rolls back. |
| Report header updates accepted impossible calendar dates and duplicate project report numbers | Calendar validation and a duplicate-number check inside the write transaction return 422 while preserving the previous record. |
| Invalid asset edits returned 500 rather than a useful form error | Return 422 with submitted fields and a visible validation alert. Restrict statuses to the four existing UI options. |
| Shaker worksheet widened the whole mobile page | Add bounded horizontal scrolling to the existing worksheet container. Chromium verifies page width at all requested sizes. |
| Excel Oil/Water Ratio and E-Stability values were reversed | Map `categories1` to Oil/Water Ratio and `categories2` to E-Stability/MBT. Add explicit export assertions. |
| Long activity text could be clipped by fixed PDF boxes | Keep the compact first page; append complete overflowing rig/DWM activity text on continuation pages. Standard fixture remains one page; long fixture produces three pages. |
| Integrity diagnostics treated global MASTER accounts with legacy project ID 0 as orphaned project users | Require valid project assignment for Operator/Staff, matching access rules. No account data was rewritten. |
| Audit paths could retain query-string secrets | Store query-free paths and redact reset-token path segments. Code-reviewed hardening. |
| Upload decoder allowed an unnecessarily large default pixel budget | Limit logo decoding to 16 million pixels and reject decoder warnings. Valid image and invalid image tests pass. Extreme pixel-limit stress was not separately tested. |
| Published workflow documentation contradicted view-only access | Correct README, export and migration notes to match the existing v0.9.1 handover rules. |

## 3. UI/UX improvements

Preserved DWM name, mark, blue accent, existing theme support and business navigation. Added a fixed desktop sidebar, compact header, restrained typography, five aligned KPI cards, report validation progress, correct report links and an empty dashboard state. Shared improvements apply to existing forms, tables and settings pages.

Project, report, asset and account lists now have accessible search, A–Z/Z–A sorting, result counts, empty search results and 20-row pagination. Search/sort selections persist in URL parameters. These enhance the already-authorized list delivered by the server; they do not change access control. This is client pagination, not database pagination.

Added keyboard focus indicators, skip-to-content, active navigation semantics, accessible alert roles, keyboard-focusable table scroll regions, Escape-to-close mobile navigation, required-field markers, 44px shared controls and submit progress/double-submit protection. Mobile text inputs/selects/textareas use at least 16px type. Essential table columns remain available through horizontal scrolling.

Authenticated Chromium checks covered dashboard, projects, assets, accounts, branding settings, report detail and Retort/Shaker/Well editors at 375, 390, 430, 768, 1024 and 1440px. No page overflow or browser console/page errors occurred in the final run. Desktop/mobile screenshots are under `audit-evidence/`.

## 4. Files modified

The complete list of changed pre-existing files is in `backups/audit-2026-10-26T05-52-15-666Z/changed-source-files.txt`.

- Runtime/dependencies: `package.json`, `package-lock.json`, `src/server.js`.
- Controllers: account, asset, auth, dashboard and report controllers.
- Middleware: `csrf.js`, `errors.js`.
- Services: audit, file storage, integrity, PDF report and well summary.
- Browser assets: `public/css/app.css`, `public/js/app.js`, `public/sw.js`.
- Templates: dashboard; shared head; account list; asset list/detail; project list/reports/report-detail; system settings.
- Regression checks: `scripts/export-check.js`, `scripts/pdf-layout-check.js`; new `scripts/audit-regression.js` and `npm run audit:check` command.
- Documentation: README, EXPORTS, MIGRATION_STATUS; this report and evidence artifacts.

Pre-existing deleted release documents and untracked `test-email.js` were left untouched. No Git commit, push or unrelated application change was performed.

## 5. Database changes and integrity

**No schema migrations, database reset, data repair, record renumbering or production fixtures were applied.** Existing repeatable startup compatibility statements remain.

Post-deploy production checks: SQLite integrity `ok`; zero foreign-key violations; all table contents identical to the pre-change backup. Domain integrity was evaluated against a consistent disposable copy: zero errors, two existing decimal-notation report-number warnings. Historical numbering was preserved.

Ownership restrictions remain at the route/middleware layer. SQL inputs use bound parameters; dynamic report-table/field identifiers come from application definitions. Cross-process uniqueness constraints and database pagination are future improvements if the application grows beyond its current single-process/small-data deployment.

## 6. Security/dependency review

No production secrets were printed in the report or changed. Authentication, password hashing, project scoping, manager-only administration, CSRF and security headers remain in place. Public probes for `.env`, the SQLite file, server source and upload directory returned 404. Guest dashboard/API requests redirect to login.

The initial npm audit reported four high and three moderate package findings. Patched dependencies were installed in a separate staging directory, tested, then deployed with the lockfile:

- Multer 2.5.0, Sharp 0.35.5, Nodemailer 10.2.1.
- Compatible transitive updates include Express 5.2.1, body-parser 2.4.0 and ip-address 10.7.5.

Final npm audit: **zero critical, zero high, two moderate findings**, attributed to ExcelJS and its UUID 8.3.2 dependency. The UUID advisory concerns v3/v5/v6 buffer handling; inspection found ExcelJS using UUID v4. This reduces identified exposure but is not a blanket safety guarantee. npm's suggested forced fix downgrades ExcelJS to 3.4.0 and was not applied. Track an upstream fix or separately validate a scoped dependency override.

Primary references: [Multer advisory](https://github.com/advisories/GHSA-q7qp-rjg7-q26m), [body-parser advisory](https://github.com/advisories/GHSA-27r3-jxmh-p828), [Sharp release](https://github.com/lovell/sharp/releases/tag/v0.35.5), [UUID advisory](https://github.com/advisories/GHSA-w5hq-g745-h8pq). Full audit JSON and installed versions are in `audit-evidence/`.

## 7. Reporting and performance

PDF and Excel authorization, response types and attachment behavior passed isolated HTTP tests. The existing 90-column summary was preserved with the corrected mud-property mapping. Normal PDF layout remains compact A4 portrait; long rig/DWM activity text is retained in an appendix. Arbitrary long text in every other fixed-size PDF field, unusual Unicode glyphs and physical print layout were not exhaustively validated.

Dashboard report/pending/validated counts now use one aggregate query instead of three, reducing dashboard statements from six to four. No latency improvement is claimed from a four-report production dataset. Existing indexes, compression and static caching were retained. Release version URLs and DWM service-worker cache keys were advanced to 0.9.2; cache cleanup is restricted to DWM cache names. No new runtime framework or UI dependency was added.

## 8. Tests passed

Final isolated run: **27/27 groups passed**. It covers role-based login/session persistence, unauthorized routes, Operator project isolation/edit freeze, validated report viewing/PDF, manager Excel export, request validation, ordinary/multipart CSRF, session revocation on account status changes, handover workflow, dates/numbers, concurrent account creation, transaction rollback, report copy/new/recalculation/deletion, all 15 editor sections, management/settings pages, project/asset CRUD, upload cleanup, reset token single-use/session invalidation, valid/invalid logo decoding, logout and SQLite integrity.

The existing release suite passed: syntax, database structure, security-token hashing, report sequences, formulas, workflow, export structure/mapping, soft integrity diagnostics and PDF tests. Note that the existing integrity command uses `--soft`; fixtures deliberately missing child rows produce warnings, so the command alone is not evidence of clean production data. Separate production-copy integrity results are recorded above.

Additional checks: JavaScript syntax/EJS compilation across 99 inspected files; `git diff --check`; credential/storage preservation; verified backup hashes; public Chromium login/recovery pages at all six widths (12 page checks); public dashboard authentication redirect; no public browser page errors.

Reproduce isolated browser/API tests:

```bash
cd /opt/dwm
DWM_SKIP_WEBKIT=1 \
DWM_PLAYWRIGHT_PATH=/tmp/febro-browser/node_modules/playwright/index.mjs \
npm run audit:check
```

The Playwright path is host-specific and not a project dependency. Without it, the harness runs HTTP/release checks. The harness backs up SQLite through the SQLite backup API, copies runtime/upload files to a private temporary directory, seeds only that copy, uses real login requests, disables outbound SMTP and removes the copy afterward. No authentication bypass or production test account was used.

Evidence: `audit-evidence/regression-results.json`, `regression-run.log`, `release-check.log`, `production-http.json`, `production-browser.json`, `production-integrity-after.json`, `production-domain-integrity.json` and screenshots. Isolated runtime logs include a deliberately injected transaction-failure exception used to test rollback.

## 9. Failed, corrected and unavailable tests

Initial browser attempts exposed worksheet page overflow and an overbroad test selector that treated checkboxes as text inputs. The worksheet was fixed and the selector corrected. Initial new tests also assumed a particular textual SQLite number representation and the old Sharp package entrypoint; both test assumptions were corrected. The final Chromium/API run has no failing groups.

**WebKit could not launch** because host libraries are missing, including GTK4, GStreamer and related dependencies. Its initial failed launch is retained in `audit-evidence/initial-results.json`; it is explicitly excluded by `DWM_SKIP_WEBKIT=1` in the final run. Safari and physical iPhone/Android/tablet testing remain unverified. Chromium viewport testing is not equivalent to real-device testing.

## 10. Deployment status

Deployed on 26 October 2026 around 06:05 UTC / 13:05 Asia/Jakarta. Stopped only PM2 `dwm`, retained its original dependency directory, installed the tested staged dependencies/package manifests, and restarted only `dwm`. No Nginx or unrelated service restart occurred.

There is no bundler build step for this application. Release checks, syntax/EJS compilation and isolated runtime/browser tests are its deployment verification gates.

Verified after restart:

- PM2 online, version 0.9.2, production environment, correct script/cwd/listener.
- Local `/health` and public HTTPS `/health`: 200, `ok:true`, `db:true`, version 0.9.2.
- Public `/login` and `/forgot-password`: 200.
- Public `/dashboard` and `/api/assets`: 302 to login for guests.
- Versioned CSS/JavaScript: 200.
- Public secret/source/database probes: 404.
- Database integrity, foreign keys and snapshot table-content comparison: passed.
- New process startup shows the existing Node experimental SQLite warning; no new application exception was observed during post-deploy probes.

A deployment script included automatic restoration of the previous source/dependencies if startup/public checks failed. It was not triggered. Exact output is retained privately in the backup directory.

## 11. Remaining limitations and recommendations

- No production account credentials were supplied. Live authenticated login, dashboard rendering, CRUD and exports were not exercised as a production user. Those workflows were tested through real authentication in the disposable copy.
- Actual SMTP delivery is unverified. Historical logs showed `ECONNRESET`; reset generation/consumption was tested with SMTP disabled. Nodemailer was updated, but no claim is made that the provider/network delivery issue is resolved.
- WebDAV connectivity/upload, off-host backup restore, security cleanup/repair actions and operational backup scheduling were not executed. No credentials were changed or external storage written.
- Account profile password-change submission, every account-edit combination, every retired compatibility redirect, every PDF field/Unicode edge case, large-volume load and multi-process races were not exhaustively integration-tested.
- Two moderate dependency findings remain as explained above. Signed cookie sessions remain the existing architecture; server-tracked per-device revocation and stricter absolute replay expiry deserve a separate hardening review. CSP still permits inline script blocks for existing rendering behavior; event-handler restrictions remain intact.
- Client-side filtering/pagination still loads the authorized server list in full. Add server pagination if production volume warrants it. Submit protection prevents ordinary repeated UI submission; server-side idempotency for report creation remains a possible improvement for network retries.
- Two pre-existing report-number formatting warnings remain. No speculative business-data repair was applied.

## 12. Backup and rollback

Verified pre-modification backup:

`/opt/dwm/backups/audit-2026-10-26T05-52-15-666Z`

Includes a consistent SQLite snapshot verified with `PRAGMA integrity_check`, source archive including existing working-tree state, upload/storage archive, separately protected `.env`, PM2/Nginx configuration, baseline health, SHA-256 manifest and original dependency archive. Directory permissions are 0700. `node_modules.previous` retains the exact pre-deploy installed dependencies. Archive listings and SHA-256 checks passed. Original credentials and all five stored files were compared byte-for-byte before deployment.

For application-only rollback, run as the DWM service owner:

```bash
cd /opt/dwm
DWM_BACKUP=/opt/dwm/backups/audit-2026-10-26T05-52-15-666Z
pm2 stop dwm
mv node_modules "$DWM_BACKUP/node_modules.release-0.9.2"
mv "$DWM_BACKUP/node_modules.previous" node_modules
# Extract only files changed by this audit. The archive uses ./ prefixes.
sed 's#^#./#' "$DWM_BACKUP/changed-source-files.txt" > "$DWM_BACKUP/restore-files.txt"
tar -xzf "$DWM_BACKUP/source.tar.gz" -C /opt/dwm -T "$DWM_BACKUP/restore-files.txt"
pm2 restart dwm
curl -fsS http://127.0.0.1:3020/health
curl -fsS https://dwm.logisourcedigital.web.id/health
```

This restores the original package manifests, source and templates while preserving the current database, credentials and uploads. New report/evidence/test files can remain without affecting the restored application. If `node_modules.previous` is unavailable, extract `node_modules.tar.gz` while DWM is stopped.

No database restoration is needed for these code changes. If disaster recovery requires restoring the database, first make a fresh consistent backup of the current database, stop only DWM, move the live database and its WAL/SHM files together into a protected recovery directory, and restore `database.sqlite` to the configured database path before restarting. Restoring this snapshot would discard subsequent writes; make that recovery decision explicitly. Never overwrite newer uploads or restore `.env` unnecessarily. Full production restore was not performed as a test.
