import { all, get, run } from '../config/db.js';
import {
  calculateWellFields,
  calculateCentrifuge,
  calculateSolidsControl,
  calculateRetort,
  calculateDailyWaste
} from './report-calculations.js';
import { getCalcVersion } from './calc-version.service.js';

const RETORT_PREFIXES = ['sh', 'cdu', 'cf1', 'cf2', 'cf3'];
const RETORT_CALCULATED_KEYS = [
  'basefluidvolincyl',
  'massofcutting',
  'massofdry',
  'wtofwaterbf',
  'massofbf',
  'mudoncutting',
  'percofcutting',
  'volbfoildisc',
  'volmuddisc',
  'ooc'
];
const VOLUME_CONTROL_KEYS = [
  'vctodryer_bbls', 'vctodryer_m3',
  'vcfrdryer_bbls', 'vcfrdryer_m3',
  'vcfrcf1_bbls', 'vcfrcf1_m3',
  'vcfrcf2_bbls', 'vcfrcf2_m3',
  'vcfrcf3_bbls', 'vcfrcf3_m3'
];
const CF_KEYS = prefix => [`${prefix}_cakediscflow`, `${prefix}_centratereturn`, `${prefix}_masscake`, `${prefix}_volcake`];

function updateColumns(table, wellId, values, allowedKeys) {
  const columns = new Set(all(`PRAGMA table_info("${table}")`).map(row => row.name));
  const entries = allowedKeys
    .filter(key => columns.has(key) && Object.hasOwn(values, key))
    .map(key => [key, values[key]]);

  if (!entries.length) return;

  const assignments = entries.map(([key]) => `"${key}" = ?`);
  const params = entries.map(([, value]) => value);
  if (columns.has('updated_at')) assignments.push(`updated_at = datetime('now')`);

  run(
    `UPDATE "${table}" SET ${assignments.join(', ')} WHERE id_wellinfo = ?`,
    [...params, wellId]
  );
}

function ensureRow(table, wellId) {
  const row = get(`SELECT id_wellinfo FROM "${table}" WHERE id_wellinfo = ? LIMIT 1`, [wellId]);
  if (!row) run(`INSERT INTO "${table}" (id_wellinfo) VALUES (?)`, [wellId]);
}

const one = (table, wellId) => get(`SELECT * FROM "${table}" WHERE id_wellinfo = ? LIMIT 1`, [wellId]) || {};

/**
 * Run the whole calculation chain for one report with the given formula set,
 * reading the stored inputs but writing nothing.
 */
export function computeReportDerivedFields(wellId, version = getCalcVersion()) {
  let details = one('details', wellId);

  const well = calculateWellFields(details, version);
  details = { ...details, ...well };

  const centrifuges = {};
  for (const n of [1, 2, 3]) {
    const prefix = `cf${n}`;
    const values = calculateCentrifuge(prefix, details, details.volholeunit, version);
    centrifuges[prefix] = values;
    details = { ...details, ...values };
  }

  const desanderRaw = one('desanders', wellId);
  const desilterRaw = one('desilters', wellId);
  const desanderCalc = calculateSolidsControl(desanderRaw, version);
  const desilterCalc = calculateSolidsControl(desilterRaw, version);
  const desander = { ...desanderRaw, ...desanderCalc };
  const desilter = { ...desilterRaw, ...desilterCalc };

  const retortRaw = one('retorts', wellId);
  const additionalRaw = one('additional', wellId);
  const retortCalc = calculateRetort({ ...retortRaw, ...additionalRaw }, details, version);
  const retort = { ...retortRaw, ...retortCalc };

  const dailyWaste = calculateDailyWaste({ details, desander, desilter, retort }, version);

  return { version, well, centrifuges, details, desanderCalc, desilterCalc, retortCalc, dailyWaste };
}

export function recalculateReportDerivedFields(wellId, version = getCalcVersion()) {
  for (const table of ['details', 'desanders', 'desilters', 'retorts', 'additional', 'dailywaste']) {
    ensureRow(table, wellId);
  }

  const result = computeReportDerivedFields(wellId, version);

  updateColumns('details', wellId, result.well, ['mwunit', 'volholedrill', 'volholeunit']);
  for (const n of [1, 2, 3]) {
    updateColumns('details', wellId, result.centrifuges[`cf${n}`], CF_KEYS(`cf${n}`));
  }
  updateColumns('desanders', wellId, result.desanderCalc, ['feed_rate', 'volmud_discharge']);
  updateColumns('desilters', wellId, result.desilterCalc, ['feed_rate', 'volmud_discharge']);

  const retortKeys = [
    ...RETORT_PREFIXES.flatMap(prefix => RETORT_CALCULATED_KEYS.map(key => `rt_${prefix}_${key}`)),
    'oil_recovered',
    'mud_recovered'
  ];
  updateColumns('retorts', wellId, result.retortCalc, retortKeys);
  updateColumns('additional', wellId, result.retortCalc, VOLUME_CONTROL_KEYS);
  updateColumns('dailywaste', wellId, result.dailyWaste, ['dailywaste_generated', 'avg_moc', 'avg_discharge']);

  return {
    well: result.well,
    centrifuges: Object.fromEntries([1, 2, 3].map(n => {
      const c = result.centrifuges[`cf${n}`];
      return [`cf${n}`, {
        cakediscflow: c[`cf${n}_cakediscflow`],
        centratereturn: c[`cf${n}_centratereturn`],
        masscake: c[`cf${n}_masscake`],
        volcake: c[`cf${n}_volcake`]
      }];
    })),
    desander: result.desanderCalc,
    desilter: result.desilterCalc,
    retort: result.retortCalc,
    dailyWaste: result.dailyWaste
  };
}
