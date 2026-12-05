# MudAxis redesign, 26 October 2026

This report covers changes made in the existing `/opt/dwm` application. The domain, SQLite business records, API identifiers, accounts and role rules remain in place. Pre-existing uncommitted audit changes were preserved; they are not attributed to this redesign.

## Production safety and architecture

- Express 5, EJS, Node SQLite, existing PM2 application `dwm`, loopback port 3020 and existing Nginx proxy. No separate application was created.
- Production database: `/opt/dwm/data/dwm.sqlite`, WAL mode. Admin is internally `MASTER`; Supervisors manage projects and validate reports; Operators are restricted to their assigned project and cannot edit validated reports.
- Before modification, public health returned HTTP 200, database healthy, version 0.9.2.
- Safety source archive and separately protected `.env`: `/home/ubuntu/dwm-safety/mudaxis-20261026/`. The source archive includes the pre-existing working tree. Credentials were not printed, replaced or added to Git.
- Database and uploads snapshot: `/opt/dwm/backups/dwm-full-2026-10-26T06-32-19-783Z`, also copied into the safety directory. ZIP verification passed, all five manifest entries passed checksum verification, and the restored snapshot's SQLite integrity check returned `ok`. Source archive contents were listed successfully and SHA-256 sums recorded privately.
- No reset, deletion of existing backups, unrelated application modification or unrelated service restart was performed.

## Before and after

| Area | Before | Implemented behavior |
|---|---|---|
| Identity | DWM workspace branding | MudAxis name, drilling fluids tagline, original layered M SVG mark, light/dark logos, compact symbol and SVG favicon |
| Projects | Immediate create form and tall records | Compact table; mobile horizontal rows; Add Project reveals inline form; existing prefilled edit and confirmed deletion |
| Reports | Wide list and inconsistent actions | Global `/reports` view with role-scoped server search, status/project filters, date sorting and 25-record pagination; project lists have compact filtering and pagination |
| Assets and accounts | Creation forms mixed into browsing | List-first workspace with requested creation drawers, compact controls and preserved relationships |
| Report detail | Tall well/mud cards | Four-column information grids on desktop, two columns on tablet/phone; wrapping values; secondary and destructive actions in More actions |
| Dashboard | Basic counts | Actual database totals, validation status distribution, bounded report-date activity, projects by operator and assets by status |
| Admin | Configuration examples and shell snippets | Email service status, verified-admin SMTP testing, protected backup action and history |

## Design and mobile

The anti-slop repository was retrieved from `https://github.com/miqdadbadjuber/anti-slop` and its core guidelines read. The user's instruction to follow them throughout supplies the during-mode direction. `DESIGN.md` records the brief, design read, ENERGY 1 / RHYTHM 1 / MOTION 1 and reasons for the palette, typography, spacing, tables, grids, controls, status colors and original mark.

New styles use navy, industrial blue, restrained turquoise, neutral surfaces, small consistent radii and visible focus states. Light/dark choice remains functional. Mobile navigation is in normal document flow when expanded, with Escape handling, safe-area padding and a stable sticky header. Mobile controls have 44 px targets, form inputs retain 16 px text, and information grids wrap long values. Table semantics are explicitly retained when mobile rows become CSS Grid.

## Database and security changes

Only an additive `smtp_email_verifications` table is introduced for administrator email ownership proof. It stores the user/email binding, hashed one-use challenge, expiry and verification timestamp. Existing account and operational schemas are not renamed or reset. The existing report-title setting is branded when rendered without rewriting the saved setting. Existing audit records receive actual operation results.

All new operations use existing authentication, MASTER authorization, CSRF checks, parameterized database queries and per-user rate limits. Operator report visibility and validation edit restrictions remain enforced server-side.

## SMTP

The server's existing SMTP configuration is used without exposing credentials. Administrators request a six-digit ownership challenge to their current account email, confirm it within 15 minutes, then send a test to that verified address. Changing the address invalidates proof. Verification/test requests share a five-per-15-minute limit; confirmation permits ten attempts. Success means acceptance by the mail server, never guaranteed inbox delivery. This automation did not send production email or claim a successful live SMTP test. Separate administrator activity later requested and confirmed an email-verification challenge, as recorded by the audit trail.

## Backups and Files integration

Admin backups create an online SQLite snapshot, copy application source and uploads, verify the database and per-file manifest, encrypt the ZIP with AES-256-GCM, verify the authenticated encryption round trip and record the encrypted checksum and result. Upload fingerprints before/after copying reject detected concurrent changes. Archives and metadata have mode 0600 under a 0700 directory, have no public download route, exclude credentials and never delete earlier backups.

The encryption key is private at `storage/.mudaxis-backup.key`, excluded from Git and archives. Recovery requires that key and the separately preserved `.env`. See `MUDAXIS_OPERATIONS.md` and `scripts/decrypt-operations-backup.js`.

The existing files.febro.id application was inspected read-only. Its authenticated bridge accepts other explicitly allowed service identities and does not authorize DWM/MudAxis. Browser uploads require an authenticated SSO session and origin checks. No compatible authorized backup integration is available for this application. Remote upload is therefore shown as unavailable; no endpoint or upload success is invented and no other service credentials are borrowed. The exact missing identity/private upload/integrity contract is documented in `MUDAXIS_OPERATIONS.md`.

## Verification and deployment

- Deployment completed on the existing PM2 `dwm` application, final version **0.10.1**. Public `/health` returns HTTP 200 with SQLite healthy. Only `dwm` was restarted.
- This application has no frontend bundle build. All **27 EJS templates compiled**, JavaScript syntax checks passed, and the existing `npm run release:check` suite passed, including formula, workflow, security, report sequence, export, database and PDF checks. The final minor version bump invalidates old immutable asset URLs.
- Isolated regression coverage passed: project/asset CRUD, listings/filtering, login/session/logout/reset, role/project isolation, validated-report edit freeze and reopening, copy/next/recalculation/delete, uploads, CSRF and admin operation authorization. The final combined Chromium/WebKit run recorded **32/32 passed** checks, including a nonempty asset-list fixture throughout the browser matrix. Fixtures existed only in the disposable database/application and were removed.
- Chromium and WebKit checked widths **375, 390, 430, 768, 1024 and 1440**, light/dark layouts, creation drawers, menu/Escape, search, sorting, pagination, deletion cancellation, dashboard date range and browser errors. Axe checks covered text contrast, control/link names and labels. Final production checks also passed these accessibility rules on the selected core pages in both themes.
- The actual HTTPS production UI passed **132 page/width/engine checks**, plus mobile navigation and actual PDF responses in both engines. Pages included Dashboard, Projects, global and project Reports, report detail, Assets, Accounts, Admin Operations, Security, report settings and Profile. Read-only verification used an ephemeral signed session for an existing administrator; it did not change passwords or create test accounts. Real credential login was tested on the isolated application.
- The real production admin backup POST succeeded and verified **129 files**. The archive and metadata are under `backups/mudaxis-operations/backup-2026-10-26T06-44-42-347Z-ac432f.*`; its recovery key was separately copied into the private safety directory. No SMTP delivery or remote upload success is claimed.
- Deep comparisons of every row in `projects`, `wellinfo`, `xusers` and `assets_list` matched the pre-edit snapshot exactly: **2 projects, 4 reports, 3 accounts, 0 assets**. Final SQLite integrity was `ok`, with no foreign-key violations. `.env` matched its pre-edit protected copy byte for byte.
- A broader comparison confirmed all **20 business tables / 75 rows** unchanged. Setting values also match; concurrent administrator saves changed only setting timestamps. The separate administrator activity was preserved. The production encrypted archive was authenticated/decrypted into private safety storage, ZIP-tested, extracted and verified against all **129 manifest entries** successfully.
- Evidence: `audit-evidence/mudaxis-production.json`, `mudaxis-production.log`, `mudaxis-data-preservation.json`, `mudaxis-health.json`, `mudaxis-release.log`, `mudaxis-operations.log`, `regression-results.json`, engine verification logs and production screenshots. Earlier failed attempts remain in diagnostic logs; they are not reported as final passes.

Deployment sequencing limitation: template edits were initially made in the live EJS directory before the service restart. EJS reads those files independently of already loaded controllers; I caught the mismatch risk and restarted only `dwm` to synchronize them. One immediate startup health request returned 502, then health recovered. A second final restart loaded the contrast fix into Express's production template cache and changed asset version to 0.10.1. Future deployments should prepare an isolated release directory and switch code/templates together. No business data was rolled back.

## Remaining limitations

- No project lifecycle status exists, so Active Projects is omitted and project rows say Not tracked. No fabricated status migration was introduced.
- Production assets are empty; asset CRUD and nonempty responsive records were tested in the isolated fixture.
- Live SMTP test acceptance and final inbox delivery were not exercised by this automation. Separate administrator verification activity appears in the audit trail. Mail-server acceptance remains distinguished from delivery.
- files.febro.id remote backups need a dedicated authorized service identity and the private upload/integrity contract described in `MUDAXIS_OPERATIONS.md`. Local backups work now.
- Two pre-existing decimal report-number warnings remain. Production records were preserved rather than silently renumbered.
- Browser engine coverage is Chromium and WebKit automation; physical iPhone Safari and Android Chrome devices were not available. Automated accessibility checks cover named rules and do not replace a complete assistive-technology audit.

## Anti-slop delivery review

Applied the retrieved rules with the user's explicit brand/layout direction. The following is evidence of this change's review, not a claim that every legacy screen or physical device has been exhaustively certified.

- Hard Gate PASS, R-02/R-23/R-24/R-37: view-source scan contains no generated em dashes or visible DWM; assets and navigation follow the supplied brief; all added navigation destinations were exercised; direction is recorded in DESIGN.md.
- Hard Gate PASS, R-03/R-25/R-32/R-34: final engine matrices and production checks show no page overflow; Axe contrast/control-name/label checks pass on the audited screens in both themes; visible focus and native disclosure controls support keyboard use; menu Escape and disclosure interactions were exercised.
- Hard Gate PASS, R-17/R-18/R-36/R-38: chart values come from role-scoped SQLite queries; unsupported Active Projects is omitted; no testimonials or invented claims were added.
- Hard Gate PASS, R-26/R-27/R-28/R-33: added controls have real routes or event handlers; empty/error/busy states exist; no filler FAQ; UI changes are written in source, with no runtime source-rewriting helper.
- Run/interaction evidence PASS, R-35: application is running, release and regression checks executed, main browsing/editing/workflow interactions recorded, and production PDF fetched. Live SMTP test acceptance remains explicitly unverified by this automation; no comprehensive live-delivery pass is asserted.
- Purpose Gate PASS, R-01/R-04/R-06/R-07/R-08/R-09/R-10/R-12/R-13/R-14/R-19/R-22: no decorative gradients, glows, background patterns or stock illustrations; original M geometry, font choice, functional status badges and menu elevation have written reasons in DESIGN.md; motion is limited to feedback.
- Liveliness PASS: declared dials 1/1/1; operational heading/action focus, compact record rhythm, structural whitespace, restrained turquoise and the layered M motif are visible in the recorded screenshots.
- Craftsmanship/Quality Locks PASS, C-1..C-5 and R-05/R-11/R-15/R-16/R-20/R-21/R-29/R-30/R-31: actual operational content determines layout, restrained radius/palette and specific action labels are consistent, theme choice works, visual decisions have written reasons, and no copied product template or marketing filler was introduced.

## Rollback

For a UI/code rollback, stop only `dwm` with `pm2 stop dwm`, extract the safety `source.tar.gz` into a private staging directory, restore its application files into `/opt/dwm`, keep current production data/uploads and `.env`, install the preserved lockfile dependencies with `npm ci --omit=dev` if dependencies require restoration, then `pm2 restart dwm` and check `/health`. Move newly added files aside if necessary; do not use a destructive Git reset on the pre-existing working tree.

The additive verification table can remain during a code rollback. Database restoration is a separate data-loss operation and is unnecessary for a visual rollback. If disaster recovery is required, stop only `dwm`, preserve the current database/WAL/SHM and uploads privately, verify the selected snapshot manifest and SQLite integrity, restore the snapshot and uploads, and remove only the old active WAL/SHM after preserving them. Restore `.env` from its protected copy. Never overwrite newer business records casually. Encrypted operation archives must first be authenticated/decrypted with the separate key using the documented recovery tool.

## Files changed in this redesign

Comparison is against the protected pre-edit source archive, not Git HEAD (the working tree already contained changes).

- `.gitignore`
- `BUILD_INFO.json`
- `package-lock.json`
- `package.json`
- `public/brand/favicon.svg`
- `public/brand/logo-dark.svg`
- `public/brand/logo-light.svg`
- `public/brand/logo.svg`
- `public/brand/symbol.svg`
- `public/css/dashboard.css`
- `public/css/mudaxis.css`
- `public/js/app.js`
- `public/js/dashboard.js`
- `public/js/operations.js`
- `public/sw.js`
- `scripts/audit-regression.js`
- `scripts/decrypt-operations-backup.js`
- `scripts/mudaxis-production-check.js`
- `scripts/operations-check.js`
- `src/controllers/dashboard.controller.js`
- `src/controllers/report-list.controller.js`
- `src/controllers/system.controller.js`
- `src/routes/report.routes.js`
- `src/routes/system.routes.js`
- `src/server.js`
- `src/services/mail.service.js`
- `src/services/operations.service.js`
- `src/services/pdf-report.service.js`
- `src/services/report-settings.service.js`
- `src/services/well-summary.service.js`
- `views/accounts/index.ejs`
- `views/assets/index.ejs`
- `views/auth/forgot-password.ejs`
- `views/auth/login.ejs`
- `views/auth/profile.ejs`
- `views/auth/reset-password.ejs`
- `views/dashboard/index.ejs`
- `views/errors/400.ejs`
- `views/errors/401.ejs`
- `views/errors/403.ejs`
- `views/errors/404.ejs`
- `views/errors/500.ejs`
- `views/partials/head.ejs`
- `views/partials/nav.ejs`
- `views/projects/all-reports.ejs`
- `views/projects/index.ejs`
- `views/projects/report-detail.ejs`
- `views/projects/reports.ejs`
- `views/reports/edit.ejs`
- `views/settings/report.ejs`
- `views/settings/security.ejs`
- `views/settings/system.ejs`
- `DESIGN.md`
- `MUDAXIS_OPERATIONS.md`
- `MUDAXIS_REDESIGN_REPORT.md`
