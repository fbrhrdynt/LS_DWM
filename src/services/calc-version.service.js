// Which formula set the app uses (Settings > Calculations).
// "legacy" = the Laravel app's formulas, frozen on 09-12-2026.
// "corrected" = the fixed formulas documented in FORMULAS.md.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { all, db, get, run, transaction } from '../config/db.js';
import { CALC_CORRECTED, CALC_LEGACY } from './report-calculations.js';
import { computeReportDerivedFields, recalculateReportDerivedFields } from './report-recalculation.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backupDir = path.resolve(__dirname, '../../backups');

export const LEGACY_FROZEN_ON = '09-12-2026';
export const CALC_VERSIONS = Object.freeze({
  [CALC_LEGACY]: { key: CALC_LEGACY, name: 'Legacy formulas', short: `Legacy (as of ${LEGACY_FROZEN_ON})` },
  [CALC_CORRECTED]: { key: CALC_CORRECTED, name: 'Corrected formulas', short: 'Corrected' }
});

const KEY = 'calc_version';
const HISTORY_KEY = 'calc_version_history';

function setting(key) {
  return get('SELECT value FROM app_settings WHERE key = ? LIMIT 1', [key])?.value ?? null;
}

function saveSetting(key, value) {
  run(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, value]
  );
}

export function getCalcVersion() {
  const value = setting(KEY);
  return value === CALC_CORRECTED ? CALC_CORRECTED : CALC_LEGACY;
}

export function calcHistory() {
  try {
    const list = JSON.parse(setting(HISTORY_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export class CalcVersionError extends Error {}

const n = v => (v === null || v === undefined || v === '' ? 0 : Number(v));

/** Fields shown in the before/after preview. */
const PREVIEW_FIELDS = [
  ['Hole volume', r => r.well.volholedrill, r => r.well.volholeunit],
  ['Mud weight unit', r => r.well.mwunit, () => ''],
  ...[1, 2, 3].map(i => [`Centrifuge ${i} wet discharge mass`, r => r.centrifuges[`cf${i}`][`cf${i}_masscake`], r => (String(r.well.volholeunit).includes('bbl') ? 't' : 'lb')]),
  ['Desander mud discharge', r => r.desanderCalc.volmud_discharge, r => r.well.volholeunit],
  ['Desilter mud discharge', r => r.desilterCalc.volmud_discharge, r => r.well.volholeunit],
  ['Retort CDU mud on cuttings', r => r.retortCalc.rt_cdu_mudoncutting, () => ''],
  ['Mud recovered', r => r.retortCalc.mud_recovered, r => r.well.volholeunit],
  ['Daily waste generated', r => r.dailyWaste.dailywaste_generated, r => r.well.volholeunit],
  ['Average MOC', r => r.dailyWaste.avg_moc, () => ''],
  ['Average discharge (% OOC)', r => r.dailyWaste.avg_discharge, () => '%']
];

export function previewImpact() {
  const reports = all(
    `SELECT w.id_wellinfo, w.id_project, w.urut, w.curdate, w.wellname, w.validation_status
     FROM wellinfo w ORDER BY w.curdate DESC, w.id_wellinfo DESC`
  );
  return reports.map(report => {
    const legacy = computeReportDerivedFields(report.id_wellinfo, CALC_LEGACY);
    const corrected = computeReportDerivedFields(report.id_wellinfo, CALC_CORRECTED);
    const rows = PREVIEW_FIELDS.map(([label, pick, unit]) => {
      const a = pick(legacy);
      const b = pick(corrected);
      const changed = typeof a === 'number' || typeof b === 'number'
        ? Math.abs(n(a) - n(b)) > 0.005
        : String(a ?? '') !== String(b ?? '');
      return { label, legacy: a ?? '', corrected: b ?? '', unit: unit(legacy) || '', changed };
    });
    return { report, rows, changedCount: rows.filter(r => r.changed).length };
  });
}

/**
 * Switch the active formula set: back up the database file, then recalculate
 * every report with the new set in one transaction.
 */
export function switchCalcVersion(version, user) {
  if (!Object.hasOwn(CALC_VERSIONS, version)) throw new CalcVersionError('Unknown calculation version.');
  const from = getCalcVersion();
  if (from === version) throw new CalcVersionError(`${CALC_VERSIONS[version].name} are already active.`);

  fs.mkdirSync(backupDir, { recursive: true, mode: 0o750 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `calc-switch-${stamp}-${from}-to-${version}.sqlite`);
  db.exec(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
  try { fs.chmodSync(backupPath, 0o600); } catch {}

  const ids = all('SELECT id_wellinfo FROM wellinfo ORDER BY id_wellinfo').map(row => row.id_wellinfo);
  transaction(() => {
    saveSetting(KEY, version);
    for (const id of ids) recalculateReportDerivedFields(id, version);
    const history = calcHistory();
    history.unshift({
      from,
      to: version,
      at: new Date().toISOString(),
      by: user?.employee_name || user?.kode_login || 'unknown',
      reports: ids.length,
      backup: path.basename(backupPath)
    });
    saveSetting(HISTORY_KEY, JSON.stringify(history.slice(0, 50)));
  });

  return { from, to: version, reports: ids.length, backup: path.basename(backupPath) };
}
