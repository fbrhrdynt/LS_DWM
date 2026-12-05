# MudAxis design direction

Source: the user's MudAxis brief, 26 October 2026. Anti-slop is applied during implementation.

Reading this as: drilling fluids operations software for field crews, supervisors and administrators, in a compact industrial information design style, dial ENERGY 1 / RHYTHM 2 / MOTION 1.

- Navy makes operational information readable and gives the workspace a grounded identity.
- Industrial blue identifies actions; turquoise represents fluid layers in the original M mark and analytical comparisons.
- Neutral surfaces and subtle borders group records without competing with report data.
- Segoe UI with Arial/system fallbacks keeps numerals and field labels readable across Windows field laptops and phones without downloading fonts.
- A 4 px control radius and 5 px panel radius distinguish controls from sections without capsule decoration.
- Lists lead each CRUD module because locating existing operational records is the frequent task.
- Add controls open nonmodal inline drawers because mobile users need the full viewport and normal page navigation.
- Desktop record tables become two-part horizontal rows on phones so the record and its actions remain visible together.
- Project status is labeled Not tracked because the existing schema does not store lifecycle status.
- Four-column well and mud property grids reduce vertical scanning; two columns remain on narrow screens for label/value pairs.
- Status badges identify actual workflow states; they are rectangular and use readable text as well as color.
- Report validation gets the primary action for managers when pending; edit is primary otherwise, and less frequent/destructive operations live in an explicitly labeled menu.
- Native details/summary controls provide keyboard disclosure behavior; Escape closes action menus and focus indicators remain visible.
- Compact analytics panels compare actual database counts rather than decorative metrics.
- Hover and focus feedback are the only motion because crews need a stable workspace.
- The M's central notch follows directional drilling movement; its lower offset layer represents the flowing fluid return, a motif repeated in the brand mark and chart colors.
- Light and dark modes respect user preference because field and office lighting differ.
- Shadows are reserved for overlaid action menus to distinguish them from document content.
- The requested bento dashboard groups five totals above two-column analytics and a full-width recent-report table, so handover work remains the focal point rather than decorative cards.
- Layer, document, shield, clock and equipment SVGs identify projects, reports, validation, pending work and assigned assets without adding a library.
- Navy grounds project totals, blue identifies reports, teal marks validation, and muted amber distinguishes pending work; these semantic colors also label the donut legend.
- The status donut uses one arc per database status, with exact counts and percentages in text for accessible comparison at any report count.
- Ten rows keep operational lists compact; five recent reports keep the dashboard from growing with the database.

## December 2026 redesign

The compact 4–5 px industrial look felt too rigid in daily use, so the visual layer was rebuilt in `public/css/theme.css` (loaded last; the older stylesheets still provide layout structure).

- Navigation is one sidebar (`views/partials/nav.ejs`): grouped links with icons (Operations / Administration) and an account card with theme toggle and sign out at the bottom. Below 1024 px the same sidebar becomes a slide-over drawer with a backdrop, opened from the topbar menu button. It overlays the current scroll position, locks page scroll, and closes on Escape, backdrop tap, the close button or navigation.
- Softer surfaces: 14 px panel radius, 10 px controls, light layered shadows, pill tabs and badges with a status dot.
- Forms: 40 px controls (46 px and 16 px text on phones to avoid iOS zoom), visible focus ring, custom select chevron.
- Report section tabs wrap on desktop and scroll horizontally with edge fade on phones; the active tab is scrolled into view.
- KPI cards use tinted icon chips instead of coloured top borders.
- Dark mode has explicit overrides for buttons, tabs and form controls so contrast stays readable.
- Motion is limited to short hover/drawer transitions and is disabled under `prefers-reduced-motion`.

### Compact mobile pass (December 2026)

- Configuration Data: each list is an accordion; each option is one ~56 px row (status dot, label, code, usage). Editing, ordering, activation and deletion happen in a bottom sheet (`<dialog class="sheet">`, centred modal on desktop) driven by `public/js/config-sheet.js`.
- Phones and tablets get a bottom navigation bar (Dashboard, Projects, Reports, Assets, More). It is hidden in the report editor so the sticky save bar keeps the space.
- Settings pages share a tab bar (`views/partials/settings-nav.ejs`) with a colour per section instead of loose heading buttons.
- `public/js/list-compact.js` makes record lists compact on phones: a row opens its main link, and the remaining row actions are collected into one "⋯" menu. Desktop markup and buttons are unchanged.
- Denser phone spacing; KPI and system status cards use an icon-left compact layout.

### Febro One alignment (December 2026)

Palette and rhythm follow the Febro One app: background `#F5F7FB`, text `#253247`, accent `#3478F6` (dark: `#101827` / `#EDF4FF` / `#86B4FF`), 17–18 px panel radius, very light shadows, pastel tints (sky, lavender, mint, orange, cyan) for KPI and status cards, and a smaller type scale (13–13.5 px body, 21–28 px page titles). On phones list filters collapse to a search field plus a filter button with an active-filter count.
