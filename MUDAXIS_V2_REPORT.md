# MudAxis V2 implementation and deployment

Date: 26 October 2026. Release: 0.11.0. Production: https://dwm.logisourcedigital.web.id.

## Production status and data preservation

Deployed successfully through the existing PM2 `dwm` process and Nginx proxy. Only `dwm` was restarted. Local and public HTTPS health checks return HTTP 200, SQLite healthy, version 0.11.0. Production passed 144 authenticated page/width/browser checks plus asynchronous search, mobile navigation, light/dark accessibility checks and actual PDF downloads. No rollback was necessary.

Architecture remains Node.js 22, Express, EJS, SQLite (`data/dwm.sqlite`), static CSS/JavaScript, PDFKit and Nodemailer. No new framework, runtime dependency, database schema change or index was introduced. This application has no frontend bundle build; all 29 EJS templates compiled and the release checks ran.

The working directory already contained extensive uncommitted application changes. They were preserved, including the existing MudAxis logo. No Git reset, database reset, report removal, renumbering or unrelated application modification was performed.

Backups created before implementation:

- `backups/dwm-full-2026-10-26T07-10-25-651Z/`: SQLite online backup, uploaded files and manifest. `npm run backup:verify` passed for all five manifest files. The corresponding ZIP is beside this directory.
- `backups/mudaxis-v2-source/source.tar.gz`: pre-change source, configuration, public assets and existing uncommitted work. `gzip -t` passed.
- `backups/mudaxis-v2-source/env`: separate private `.env` snapshot. Its SHA-256 matches the live `.env` after deployment. The source snapshot directory is private.

The first post-deployment comparison with the backup confirmed exact row equality for all 13 checked tables: projects, wellinfo, details, retorts, desanders, desilters, dailywaste, additional, personnel, cuttingsbypassed, assets_list, xusers and app_settings. This includes 4 reports, 2 projects, 3 users and all 7 saved report settings. During final verification, a concurrent administrator invoked the existing `/settings/system/repair` action at 07:34:44 UTC. Its audited maintenance action normalized `urut` from `1.0` to `1` on reports 1 and 4 and updated their timestamps. Numeric report numbers and every other report field are unchanged; all other 12 tables still match exactly. This administrator action was preserved, not reverted. `v2-data-preservation.json` distinguishes those audited changes from deployment changes and confirms operational data preservation. Authentication roles, report calculations, workflow and historical content remain intact. Production browser verification used an ephemeral signed session for an existing administrator without modifying accounts. Audit history was not removed; ordinary application activity can append audit entries.

## PDF header root cause and correction

The end-to-end investigation found the settings form and database contained the administrator's correct custom values. The saved production title was `HALLIBURTON DWM DAILY REPORT NO. {report_no}`. Two defects changed the visible result:

1. `getReportSettings()` explicitly replaced every `DWM` token in a saved title with `MudAxis`. The default title was also incorrectly branded. This altered an operational document setting during retrieval, without changing the stored value.
2. The PDF header used a fixed 13.5-point title, a narrow fixed-height box and `ellipsis: true`. A downloaded pre-deployment production PDF visibly contained `HALLIBURTON MudAxis DAILY REPORT…`, hiding the configured suffix and report number. Company header lines also used truncating boxes.

The retrieval rewrite was removed. The fallback is now `DWM DAILY REPORT NO. {report_no}`, used only when no nonblank saved title exists. Existing custom titles were not migrated or overwritten. Placeholder replacement and the existing append-number behavior for titles without a placeholder remain unchanged. Header title and company lines now size their text to fit the available width without ellipsis, retaining the compact operational PDF layout.

Flow verification:

| Stage | Result |
| --- | --- |
| Settings form | Existing multipart form and all configurable fields retained |
| Validation | Required fields and six-digit hex accent validation retained; invalid accent returns 422 |
| Persistence | Text setting writes now commit together in a SQLite transaction |
| Refresh | Saved title, both company lines, accent and configurable labels return unchanged |
| Retrieval | Saved operational terminology is returned verbatim; fallback only for absent/blank title |
| Renderer | Reads current settings on every generated PDF; title, lines, accent, labels and company logo are consumed |
| Download | Generates a fresh PDF with `Cache-Control: private, no-store`; no cached PDF artifact is returned |

No PDF-cache defect was reproduced: the previous download route already used `no-store`. The company-logo preview response was changed from five-minute caching to `private, no-store` to avoid stale logo previews. PDF metadata now uses the configured report title and company header. The automatically inserted MudAxis footer branding was removed. Spreadsheet document terminology was restored to DWM where an earlier branding change had inserted MudAxis.

Regression testing submitted two configurations through the actual authenticated multipart settings endpoint on a disposable production database copy, refreshed the form, downloaded each PDF, and extracted its text and drawing colors with PyMuPDF. Tests verified the full configured title including report number, both company lines, engineer/activity labels, accent color, absence of inserted MudAxis text, invalid-input rejection, and unchanged report row. The longer production-style title is included in the regression.

The actual deployed PDF was downloaded in Chromium and WebKit and inspected both programmatically and visually. Its title is `HALLIBURTON DWM DAILY REPORT NO. 1`, both saved company lines are present, its metadata matches the configured title, its saved red accent is retained, and it contains no inserted MudAxis text. Evidence: `audit-evidence/v2-before.pdf`, `v2-configured-report.pdf`, `v2-production-chromium.pdf`, `v2-production-webkit.pdf` and `v2-production-pdf.png`. PDF files contain operational data and remain in the private evidence directory.

## Branding and HTML email

Website identity remains MudAxis, with `by LogiSource Digital` in the application header, authentication screens and footer. Browser title uses MudAxis; application-name and description metadata identify the same brand. Existing logo and favicon assets are retained. Website branding does not rewrite company names, saved titles, client data or operational document records.

`src/services/email-template.service.js` is the centralized renderer. It returns a consistent `MudAxis: ...` subject, table-based responsive HTML with inline CSS, and a plain-text alternative. Templates contain an inline CID PNG version of the existing logo, brand signature, heading, description, content, optional prominent OTP, optional CTA and fallback URL, expiry, security notice and footer. HTML values are escaped and action URLs must use HTTP/HTTPS.

All existing email send paths use the shared renderer: administrator email verification and SMTP test in `sendAdminOperationalEmail`, and password reset in `sendPasswordResetEmail`. The existing application has no separate general-user verification mail sender. The reusable sender also supports account security notifications without adding an unrelated notification workflow. OTP expiry remains 15 minutes. Reset mail uses the existing expiring single-use link; passwords are never included. SMTP configuration and credentials are unchanged. Rejected SMTP recipients now fail explicitly, including password reset delivery, and existing controllers retain their error/audit handling and generic password-reset response.

Tests captured outgoing messages through a mocked Nodemailer transport and verified verification OTP, administrator verification, password reset, SMTP test and reusable security notification rendering, logo attachment, HTML/plain alternatives, consistent subjects, escaping, URL rejection and delivery rejection. No live email was sent to an administrator or customer. Actual inbox delivery and Gmail/Outlook rendering were not tested; compatibility is based on table layout, inline styling, CID PNG and plain-text alternatives.

## Dashboard and analytics

The compact dashboard now has five distinct KPI cards for projects, reports, validated reports, pending validation and assigned assets. Purpose-specific SVGs depict layers, a document, a check shield, a clock and equipment. Navy, blue, teal, restrained amber and neutral borders communicate operational categories without gradients, floating cards or new icon dependencies.

Reports by Status is now an SVG donut with database-aggregated status counts, total reports, percentages and a readable text legend. Unknown statuses retain their own labels rather than being counted as drafts. Missing/blank statuses are grouped as Draft. Empty data has an explicit message. Arc count follows status groups, never report count. Totals and grouping retain manager/operator project scopes. Activity remains a bounded date-bucket chart; project/operator and asset/status analytics remain bounded comparisons.

Status aggregation and scoped recent-report queries were tested with 0, 10, 100, 1,000 and 100,000 report fixtures. Exact total counts, unknown states, draft states, operator isolation and a maximum five-row default recent list were verified.

Recent reports is now a compact responsive table with Report, Project/Client, Date, Status and Actions. It defaults to 5 records, offers search/date sorting and asynchronous pagination, and links to View all reports. Phone rows keep the report/client/date together and Open visible.

## Reusable data tables and instant filters

`src/services/data-table.service.js` supplies parameterized SQL search, allowed sorting, authorization scopes, status filters, bounded LIMIT/OFFSET pagination, clamped page numbers, total counts and stable ID tie-breaking. Shared EJS control and pagination partials are used by Projects, Assets, Users, project Reports, dashboard Recent Reports and Audit Trail. Global Reports retains its project selector and compact report/action table while using the same asynchronous interaction layer and page-size choices.

`public/js/data-tables.js` progressively enhances GET forms and pagination links. Dropdowns and checkboxes update on change; valid date-type inputs are supported by the same change handler. Search debounces at 300 ms. AbortController cancels older requests and a sequence guard ignores late responses. The existing table remains visible while a request is pending. Errors appear in a live status region instead of replacing content or opening an overlay. URL query state is updated with pushState and restored by Back/Forward. Search focus and selection are restored within the matching filter form. Pagination, sort and search do not navigate to a new document.

Rows default to 10, with 10/25/50/100 options; dashboard defaults to 5. Projects, Assets and Users use client pagination/filtering for complete authorized initial datasets of at most 25 records. The server renders the initial page with other rows hidden, avoiding a layout shift. Larger datasets and filtered refreshes use SQL pagination; reports and audit always use SQL pagination. A browser regression verifies that a 15-record asset fixture pages and searches without making an HTTP request. The previous client-only list enhancer is skipped for these controlled lists. Full-page GET rendering remains the underlying transport and non-JavaScript foundation; asynchronous server updates fetch bounded rendered HTML and replace the main content region. This avoids a second API/template implementation, though it is not a JSON-only fragment transport. Asset URLs include a `tables2` release suffix to invalidate immutable assets after the small-table optimization.

Assigned assets on a project page is explicitly a preview of up to 10 records with a View all assets link scoped to that project. Assets filtering intersects that project filter with the user's existing permission scope. Create forms and their error handling remain in the existing modules. Dropdown lookup collections, such as project choices and the administrator's user selector, still use existing lookup queries and are not virtualized.

Audit Trail now uses server-side search, user/action filters, timestamp sorting, page-size selection and pagination. Its query selects only displayed fields rather than audit metadata. Existing MASTER-only authorization remains enforced. The table scrolls horizontally inside its container, with minimum timestamp/IP widths and explicit `white-space: nowrap`, `word-break: normal` and `overflow-wrap: normal` on IP addresses. This supports IPv4 and IPv6 without character-by-character wrapping or page overflow.

Global and project report pages preserve compact horizontal rows, role-based Open/Validate/Re-open controls, nonoverlapping actions and status badges. Apply Filters is removed. Search, sort, page sizes and pagination update asynchronously.

## Mobile, performance and design review

Both browser engines exercised widths 375, 390, 430, 768, 1024 and 1440. Checks cover dashboard, Projects, Reports, Assets, Users, settings, project reports and report/detail editor flows. Input font sizes remain at least 16 px on phones. Intentional table containers handle wide content; page-level overflow was checked in both themes. Mobile menu open/Escape, create drawers, search, pagination and URL history were exercised. A newly introduced dark KPI contrast defect was caught and corrected before deployment.

No dependency was added. The lockfile dependency graph is unchanged from the pre-change snapshot; only release metadata was updated. Existing audit indexes were retained. No index was added without evidence of need. Table results are bounded in SQL, searches debounce, changes use one request, and old requests cannot replace newer results. COUNT/GROUP BY avoid sending complete report datasets to the browser. Substring search and deep OFFSET pages can still become expensive at substantially larger scale; this release does not claim a measured production latency SLA or introduce full-text/cursor pagination.

The required anti-slop core at https://github.com/miqdadbadjuber/anti-slop was read before redesign. The user's compact industrial brief supplies direction; `DESIGN.md` records reasons for palette, typography, spacing, semantic icons, dashboard grouping and status visualization. Dials: ENERGY 1 / RHYTHM 2 / MOTION 1. The requested bento grouping is applied to actual operations content, not a decorative marketing layout.

Delivery gate for changed UI:

- Hard Gate PASS: no fabricated statistics/testimonials, no dead new links, explicit empty/loading/error states, keyboard-native controls, tested focus, responsive overflow checks and axe contrast/control-label checks in both themes. New user-facing copy contains no decorative em dashes.
- Purpose-Gate PASS: existing operational palette, semantic SVGs, compact radii, no gradients/glass/glows/illustration clutter; written decisions are in DESIGN.md. KPI border variation reflects workflow categories.
- Liveliness PASS: declared dials, hierarchy from KPIs to analytics to recent handover records, a restrained operational accent and the retained fluid-layer M identity; screenshot evidence is recorded for desktop and mobile.
- Craftsmanship/Quality Locks PASS: controls exercised in both engines, no invented data, operational content determines layout, theme and breakpoint checks passed, and existing brand assets are retained. No SMTP inbox-rendering pass is claimed.

## Executed validation and evidence

- `npm run backup:full` and `npm run backup:verify -- /opt/dwm/backups/dwm-full-2026-10-26T07-10-25-651Z`: passed.
- Source archive gzip verification and `.env` hash comparison: passed.
- `npm run release:check`: passed, including syntax, database, security, report sequence, formulas, workflow, Excel/PDF export, integrity and PDF layout/long-activity checks. Existing integrity warning: two report numbers contain decimal notation. Those historical records were not renumbered.
- `npm run v2:check`: passed, including DWM title defaults/preservation, all email variants, rejection handling, SQL pagination and 100,000-record dashboard status cases.
- `npm run operations:check`: passed. Its intentional concurrent-upload test logs a backup failure and confirms the failure is correctly detected.
- `npm run audit:check`: passed with isolated production copies, real form submissions, settings/PDF regression, role/workflow/CSRF checks, CRUD, password-reset single-use/session invalidation and the existing release suite.
- Isolated Chromium and WebKit browser runs: passed separately with Playwright and axe. This includes all six requested widths, both themes, real no-document-reload markers for filters/pagination, page size, sorting, Back/Forward, empty states, IP nowrap and create drawers.
- EJS compile: all 29 templates passed. `git diff --check`: passed.
- `npm run production:check`: passed in Chromium and WebKit with 144 live authenticated page/width/engine checks plus no-reload searches, mobile menu, both-theme accessibility and actual PDF downloads. Public health returns version 0.11.0.
- Production PDF text/metadata extraction and raster visual inspection: passed with the administrator's existing custom settings.
- Initial exact post-deployment business/settings row comparison and environment comparison: passed. Final comparison confirms all operational data is preserved and records the concurrent administrator's two number-format normalizations described above.

Evidence is under `audit-evidence/`: `v2-release.log`, `v2-unit.log`, `v2-operations.log`, `v2-isolated-chromium.log`, `v2-isolated-webkit.log`, `v2-production.log`, `v2-data-preservation.json`, `mudaxis-production.json`, browser screenshots and PDF artifacts. Early test attempts exposed a label-locator assumption, dark-mode contrast issue and missing local WebKit EGL/GIO configuration. These were corrected; only final successful runs are described as passed.

WebKit used the existing Playwright installation and local library wrapper. This environment requires `__EGL_VENDOR_LIBRARY_FILENAMES`, `GIO_EXTRA_MODULES` and `GSETTINGS_SCHEMA_DIR` pointing to the already installed local Mesa/GIO resources. No production service or unrelated app configuration was changed to make browser tests run. Automated WebKit testing is not a physical-iPhone Safari test.

## Rollback procedure

No database restore is required for this code-only release. Keep current production data, uploads and `.env` when reverting code:

```sh
cd /opt/dwm
pm2 stop dwm
tar --exclude='./.env' -xzf backups/mudaxis-v2-source/source.tar.gz -C /opt/dwm
pm2 restart dwm
curl -fsS http://127.0.0.1:3020/health
curl -fsS https://dwm.logisourcedigital.web.id/health
```

The archive restores the exact pre-task source, including pre-existing uncommitted changes, rather than resetting to Git HEAD. New V2 files left on disk are unreferenced by the restored templates/controllers and can be reviewed separately. Do not restore SQLite over a running service or replace newer operational data just to roll back application code. The verified full database/uploads backup is available for genuine recovery, using the existing documented restore tooling only after assessing any writes since the backup.

Remaining limitations: real email inbox/Gmail/Outlook validation and physical-device testing were not performed; list lookup dropdowns remain unvirtualized; asynchronous server transport returns rendered HTML; deep offset/substr searches have normal SQLite scaling limits. None requires changing historical reports, business formulas, credentials or role permissions.
