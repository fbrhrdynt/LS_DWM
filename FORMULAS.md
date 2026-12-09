# DWM Calculation Reference

DWM recalculates derived report values twice:

1. in the browser while the operator types; and
2. again on the server before the section is saved.

The server result is authoritative.

## Well Data

- Mud weight unit: `ppg` when Mud Weight >= `8.33`, otherwise `sp.gr`.
- Hole Volume (bbls): `((Bit Size^2) / 1029) × (Current Depth - Previous Depth) × 1.1`
- Hole Volume (m3): `Hole Volume bbls / 6.2898`

## Centrifuge 1 / 2 / 3

- Cake Discharge Flow: `Feed Rate × (Feed Density - Centrate Density) / (Cake Density - Centrate Density)`
- Centrate Return: `Feed Rate - Cake Discharge Flow`
- Cake Volume (bbls): `Running Hour × (Cake Flow × 60 / 42)`
- Cake Volume (m3): `Cake Volume bbls / 6.2898`
- Wet discharge mass preserves the legacy CF1/CF2/CF3 calculation behavior for historical parity.

Division by zero is guarded and returns `0` instead of `NaN`/`Infinity`.

## Desander / Desilter

- Feed Rate: `(42 / (60 × Run Hour)) × Volume Discharge × (Underflow Density - Overflow Density) / (Feed Density - Overflow Density)`
- Volume Mud Discharge: `Mud on Cuttings × Volume Discharge × (1 + Mud on Cuttings)`

The second equation intentionally matches the original Laravel JavaScript.

## Retort

Default `% Cuttings Discharged`:

- Shaker: `90%`
- Cutting Dryer: `80%`
- Centrifuge 1/2/3: `100%`

For each Shaker/CDU/CF sample:

- Mass Dry Cuttings: `Cell + Dry Cuttings - Empty Cell`
- Weight Water/BF: `Cylinder + Water/BF - Empty Cylinder`
- Mass Wet Cuttings: `Empty Cell + Wet Sample - Empty Cell`
- Mass Base Fluid: `Weight Water/BF - Water Volume`
- Base Fluid Volume: `Mass Base Fluid / SG Base Fluid`
- `BF Fraction = Base Fluid % / 100`
- `VolBF = Base Fluid Volume / BF Fraction`
- `Adjusted = (Mass Wet Cuttings - ((Mud Weight / 8.33) × VolBF)) / SG Drill Solids`
- Mud on Cuttings: `VolBF / Adjusted`

Mud discharge:

- Shaker/CDU: `(Hole Volume × % Cuttings / 100) × Mud on Cuttings`
- Centrifuge: `Mud on Cuttings × Cake Volume / (1 + Mud on Cuttings)`

Other derived values:

- BF/Oil Discharged: `Mud Discharge × Base Fluid % / 100`
- OOC: `100 × Mass Base Fluid / Mass Wet Cuttings`
- Mud Recovered: `Shaker Mud - CDU Mud - CF1 Mud - CF2 Mud - CF3 Mud`
- Oil Recovered: `Mud Recovered × Base Fluid % / 100`

Volume-control values:

- To Dryer (bbls): `Hole Volume × Shaker Cuttings % / 100`
- To Dryer (m3): `To Dryer bbls / 6.2898`
- From Dryer (bbls): legacy Shaker/CDU percentage relationship
- From CFx (bbls): `CFx Mud Discharge / CFx Mud on Cuttings`
- Any bbls to m3 conversion: `/ 6.2898`

## Daily Waste / Average MOC / Average Discharge

The calculation follows the original `DailyWasteController`, using the corrected database column name `vol_discharge`.

The final values are:

- Daily Waste Generated: `Total WM + Total WOM`
- Average MOC: `Total WM / Total WOM`
- Average Discharge % OOC:
  `((Total WOM × SG Base Fluid × Base Fluid %) / (Total WM × SG Drill Solids + Total WOM × Mud Weight / 8.33)) × 100`

Intermediate WM/WOM calculations preserve the legacy constants and percentages.


## v0.8.4 automatic recalculation chain

Saving any upstream section now refreshes all downstream derived values on the server:

```text
Well / Active Mud
  -> Centrifuge 1/2/3
  -> Desander / Desilter
  -> Retort calculated fields
  -> Oil & Mud Recovered
  -> Volume Control / Finalize
  -> Daily Waste / Avg MOC / Avg Discharge
```

A manual **Recalculate formulas** action is also available on each unlocked report for imported/legacy records.

The legacy formulas remain unchanged; v0.8.4 fixes when they are recalculated and persisted.

## Legacy parity verification (9 December 2026)

Every formula above was compared line by line with the legacy Laravel app
(`fbrhrdynt/hrdynt_hlbss`, commit `7f303db`): `wi.blade.php` (Well Data),
`cfuge1-3.blade.php` (Centrifuge), `desanders/desilters.blade.php`,
`retort-js.blade.php` (Retort, recovery, volume control) and
`DailyWasteController.php`. All of them match, including rounding (Retort
masses 1 decimal, MOC/volumes 2 decimals, recovery 1 decimal) and the fixed
`% of Cuttings Discharged` defaults (90 / 80 / 100 / 100 / 100). The legacy PHP
controllers do not recalculate anything except Retort sample time (hh:mm to
minutes), which DWM also does. The legacy PDF (`reports/sample1.blade.php`)
printed Centrifuge model and mode labels, as DWM does now.

### Legacy behaviour that looks physically wrong (fixed in the "corrected" set)

These come from the legacy app. The legacy formula set still reproduces them
exactly; the corrected set (below) fixes them.

1. Daily Waste: `WM from well = (Bit Size / 1029) × Hole Volume × 1.1` multiplies
   the bit size by a volume that already includes the bit size; `WM Sh1/2` equals
   `WM Sh3/4`, so `WM to CDU` and every CDU term are always 0; the
   Desander/Desilter term is added to Total WM twice; `WOM Mudclean` uses the WM
   value; `Avg MOC = Total WM / Total WOM` may be inverted. Observed result:
   Avg Discharge 310.51 % (above 100 %).
2. Centrifuge wet discharge mass uses `gpm × 42` where gallons per hour is
   `gpm × 60` (about 30 % low). With m3 units CF1 returns total lb and CF2/CF3
   return lb per hour, all labelled M/Ton.
3. Desander/Desilter `Volume Mud Discharge = MOC × Vol × (1 + MOC)`; the
   centrifuge equivalent divides by `(1 + MOC)`.
4. Hole volume treats metres as feet when the depth unit is metre (m3 result
   about 3.28× too small).
5. Retort and Daily Waste always convert mud weight with `/ 8.33`, also when the
   mud weight was entered as SG (unit `sp.gr`).

## Formula sets: legacy and corrected (December 2026)

Settings > Calculations switches between two formula sets. The choice is stored
in `app_settings.calc_version` and used by the server
(`src/services/report-calculations.js`, `version` argument) and by the browser
(`public/js/report-calculations.js`, `calcContext.calcVersion`).

- **legacy** (default): the Laravel app's formulas, frozen on 09-12-2026.
  Verified identical to the previous code on 27,222 values (random inputs and
  production reports).
- **corrected**: fixes items 1–5 above:
  1. Daily Waste is a volume balance of discharged cuttings (WM) and mud on them
     (WOM): CDU `Hole × CDU% / 100` (WOM `× CDU MOC`); Desander/Desilter
     `Vol / (1 + MOC)` and `Vol × MOC / (1 + MOC)`; centrifuges `Mud discharge /
     MOC` and `Mud discharge`. `Avg MOC = WOM / WM`.
     `Avg Discharge = WOM × (BF% / 100) × SG BF / (WM × SG DS + WOM × Mud SG) × 100`.
  2. Centrifuge wet cake `gpm × 60 × ppg × hours` lb; tonnes for bbls projects,
     lb for m3 projects, the same for CF1/CF2/CF3.
  3. Desander/Desilter mud discharge `Vol × MOC / (1 + MOC)`.
  4. Metre depths converted to feet (× 3.28084) before `Bit² / 1029`.
  5. Mud weight up to 3 is SG (used as is, unit sp.gr); above 3 is ppg (/ 8.33).

Switching backs up the database (`backups/calc-switch-<time>-<from>-to-<to>.sqlite`
via `VACUUM INTO`), recalculates every report in one transaction (user inputs
are untouched, only AUTO values change) and records the switch in the history
shown on the page and in the audit log.
