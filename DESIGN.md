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
