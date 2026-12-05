// Configuration Data: admin-managed dropdown options for the daily report.
//
// Each list has a stable `value` (the code stored in reports and printed on
// the PDF / Excel exports) and a `label` (what users see in the form). Codes
// never change after creation so existing reports keep their meaning; options
// that are no longer wanted are deactivated, or deleted when no report uses
// them.
import { all, db, get, run, transaction } from '../config/db.js';

const cf = [1, 2, 3];

export const CONFIG_LISTS = Object.freeze({
  centrifuge_model: {
    title: 'Centrifuge Model',
    description: 'Model dropdown in Centrifuge 1, 2 and 3.',
    usedIn: 'Centrifuge 1–3 → Model',
    columns: cf.map(n => `cf${n}_model`),
    seed: [
      ['7200VFD', 'DE-7200 VFD'],
      ['1000FHD', 'DE-1000 FHD'],
      ['1000VFD', 'DE-1000 VFD'],
      ['1000GBD', 'DE-1000 GBD'],
      ['1000FRDRYER', 'DE-1000 fr DRYER'],
      ['HNH', 'CENTRIFUGE H&H'],
      ['CSI', 'CENTRIFUGE CSI']
    ]
  },
  cdu_model: {
    title: 'Cutting Dryer Model',
    description: 'Model dropdown in Cutting Dryer 1 and 2.',
    usedIn: 'Cutting Dryer 1–2 → Model',
    columns: ['cdu1_model', 'cdu2_model'],
    seed: [
      ['7200VFD', 'DE-7200 VFD'],
      ['1000FHD', 'DE-1000 FHD'],
      ['1000VFD', 'DE-1000 VFD'],
      ['1000GBD', 'DE-1000 GBD'],
      ['1000FRDRYER', 'DE-1000 fr DRYER'],
      ['HNH', 'CENTRIFUGE H&H'],
      ['CSI', 'CENTRIFUGE CSI']
    ]
  },
  centrifuge_mode: {
    title: 'Centrifuge Mode of Operation',
    description: 'Mode of operation dropdown in Centrifuge 1, 2 and 3.',
    usedIn: 'Centrifuge 1–3 → Mode of operation',
    columns: cf.map(n => `cf${n}_modeofopr`),
    seed: [
      ['FRDREYR', 'FR DRYER'],
      ['SLDREMOVAL', 'SOLID REMOVAL'],
      ['BARITE', 'BARITE RECOVERY']
    ]
  },
  flow_destination: {
    title: 'Centrifuge Suction / Return Tank',
    description: 'Feed-in Suction From and Effluent Return To dropdowns.',
    usedIn: 'Centrifuge 1–3 → Feed-in Suction From, Effluent Return To',
    columns: cf.flatMap(n => [`cf${n}_feedsuc`, `cf${n}_effluentreturn`]),
    seed: [
      ['INTERMEDIATETANK', 'Intermediate Tank'],
      ['SANDTRAPTANK', 'Sand Trap Tank'],
      ['ACTIVETANK', 'Active Tank'],
      ['HOLDINGTANK', 'Holding Tank'],
      ['CUTTINGSKIPS', 'Cuttings Skips'],
      ['OVERBOARD', 'Overboard']
    ]
  },
  underflow_destination: {
    title: 'Centrifuge Underflow Discharge',
    description: 'Underflow Discharge To dropdown.',
    usedIn: 'Centrifuge 1–3 → Underflow Discharge To',
    columns: cf.map(n => `cf${n}_underflow`),
    seed: [
      ['INTERMEDIATETANK', 'Intermediate Tank'],
      ['SANDTRAPTANK', 'Sand Trap Tank'],
      ['ACTIVETANK', 'Active Tank'],
      ['HOLDINGTANK', 'Holding Tank'],
      ['CUTTINGSKIPS', 'Cuttings Skips'],
      ['OVERBOARD', 'Overboard'],
      ['JUMBOBAG', 'Jumbo Bag']
    ]
  },
  fluid_type: {
    title: 'Fluid Type',
    description: 'Mud check type and Fluid type in Well Data. The group decides whether Active Mud shows MBT / Base Fluid (water-based) or E-Stability / Oil-Water Ratio (oil-based).',
    usedIn: 'Well Data → Mud check type, Fluid type',
    columns: ['mudcheck_type', 'fluidtype'],
    hasGroup: true,
    groups: { water: 'Water-based', oil: 'Oil-based' },
    seed: [
      ['WB-SW', 'Sea Water', 'water'],
      ['WB-WB', 'Water Base', 'water'],
      ['WB-WBH', 'Water Base HPWBM', 'water'],
      ['OBM-LT', 'LT-Oil Base', 'oil'],
      ['OBM-SB', 'Synthetic Base', 'oil'],
      ['OBM-EN', 'Enviromul', 'oil']
    ]
  }
});

db.exec(`
  CREATE TABLE IF NOT EXISTS config_options (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    list_key TEXT NOT NULL,
    value TEXT NOT NULL,
    label TEXT NOT NULL,
    option_group TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    is_system INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (list_key, value)
  );
  CREATE INDEX IF NOT EXISTS idx_config_options_list
    ON config_options(list_key, active, sort_order);
`);

// Seed each list once from the built-in options. A list that already has rows
// is never re-seeded, so admin deletions stay deleted.
for (const [key, list] of Object.entries(CONFIG_LISTS)) {
  const existing = Number(get('SELECT COUNT(*) AS n FROM config_options WHERE list_key = ?', [key])?.n || 0);
  if (existing) continue;
  transaction(() => {
    list.seed.forEach(([value, label, group], index) => {
      run(
        `INSERT OR IGNORE INTO config_options (list_key, value, label, option_group, sort_order, active, is_system)
         VALUES (?, ?, ?, ?, ?, 1, 1)`,
        [key, value, label, group || null, (index + 1) * 10]
      );
    });
  });
}

let cache = null;

function load() {
  if (cache) return cache;
  const rows = all(
    `SELECT id, list_key, value, label, option_group, sort_order, active, is_system
     FROM config_options
     ORDER BY list_key, sort_order, id`
  );
  cache = {};
  for (const key of Object.keys(CONFIG_LISTS)) cache[key] = [];
  for (const row of rows) {
    if (!cache[row.list_key]) continue;
    cache[row.list_key].push({
      id: Number(row.id),
      value: String(row.value),
      label: String(row.label),
      group: row.option_group || null,
      sortOrder: Number(row.sort_order),
      active: Number(row.active) === 1,
      system: Number(row.is_system) === 1
    });
  }
  return cache;
}

function invalidate() {
  cache = null;
}

export class ConfigInputError extends Error {}

function requireList(key) {
  if (!Object.hasOwn(CONFIG_LISTS, key)) throw new ConfigInputError('Unknown configuration list.');
  return CONFIG_LISTS[key];
}

/** Options for a dropdown: active ones, plus `current` if a report still holds an inactive/unknown value. */
export function dropdownOptions(key, current) {
  const rows = load()[key] || [];
  const options = rows.filter(row => row.active).map(row => ({ value: row.value, label: row.label }));
  const currentText = current === null || current === undefined ? '' : String(current);
  if (currentText && !options.some(option => option.value === currentText)) {
    const known = rows.find(row => row.value === currentText);
    options.push({ value: currentText, label: `${known ? known.label : currentText} (inactive)` });
  }
  return options;
}

/** Every value ever configured (active or not) is accepted on save. */
export function isKnownValue(key, value) {
  return (load()[key] || []).some(row => row.value === String(value));
}

export function optionLabel(key, value) {
  if (value === null || value === undefined || value === '') return '';
  const match = (load()[key] || []).find(row => row.value === String(value));
  return match ? match.label : String(value);
}

export function optionGroup(key, value) {
  const match = (load()[key] || []).find(row => row.value === String(value));
  return match?.group || null;
}

function usageCount(key, value) {
  const list = requireList(key);
  const where = list.columns.map(column => `"${column}" = ?`).join(' OR ');
  return Number(get(`SELECT COUNT(*) AS n FROM details WHERE ${where}`, list.columns.map(() => value))?.n || 0);
}

export function listsForAdmin() {
  const data = load();
  return Object.entries(CONFIG_LISTS).map(([key, list]) => ({
    key,
    title: list.title,
    description: list.description,
    usedIn: list.usedIn,
    hasGroup: Boolean(list.hasGroup),
    groups: list.groups || null,
    options: data[key].map(option => ({ ...option, usage: usageCount(key, option.value) }))
  }));
}

function cleanText(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanGroup(list, raw) {
  if (!list.hasGroup) return null;
  const group = String(raw || '');
  if (!Object.hasOwn(list.groups, group)) throw new ConfigInputError('Choose a fluid group.');
  return group;
}

export function createOption(key, input) {
  const list = requireList(key);
  const label = cleanText(input.label, 120);
  const value = cleanText(input.value, 60).toUpperCase() || label.toUpperCase().replace(/[^A-Z0-9]+/g, '');
  if (!label) throw new ConfigInputError('Label is required.');
  if (!value) throw new ConfigInputError('Code is required.');
  if (!/^[A-Z0-9][A-Z0-9 &._\/-]*$/.test(value)) {
    throw new ConfigInputError('Code may contain letters, numbers, spaces and & . _ / - only.');
  }
  const group = cleanGroup(list, input.group);
  if (get('SELECT 1 FROM config_options WHERE list_key = ? AND value = ? LIMIT 1', [key, value])) {
    throw new ConfigInputError(`Code "${value}" already exists in ${list.title}.`);
  }
  const nextOrder = Number(get('SELECT COALESCE(MAX(sort_order), 0) + 10 AS n FROM config_options WHERE list_key = ?', [key])?.n || 10);
  run(
    `INSERT INTO config_options (list_key, value, label, option_group, sort_order, active, is_system)
     VALUES (?, ?, ?, ?, ?, 1, 0)`,
    [key, value, label, group, nextOrder]
  );
  invalidate();
  return { value, label };
}

function requireOption(key, id) {
  requireList(key);
  const row = get('SELECT * FROM config_options WHERE id = ? AND list_key = ? LIMIT 1', [Number(id), key]);
  if (!row) throw new ConfigInputError('Option not found.');
  return row;
}

export function updateOption(key, id, input) {
  const list = requireList(key);
  const row = requireOption(key, id);
  const label = cleanText(input.label, 120);
  if (!label) throw new ConfigInputError('Label is required.');
  // Built-in fluid types keep their group: Active Mud formulas depend on it.
  const group = list.hasGroup && !Number(row.is_system) ? cleanGroup(list, input.group) : row.option_group;
  run(
    `UPDATE config_options SET label = ?, option_group = ?, updated_at = datetime('now') WHERE id = ?`,
    [label, group, row.id]
  );
  invalidate();
}

export function setOptionActive(key, id, active) {
  const row = requireOption(key, id);
  if (!active) {
    const remaining = Number(get(
      'SELECT COUNT(*) AS n FROM config_options WHERE list_key = ? AND active = 1 AND id != ?',
      [key, row.id]
    )?.n || 0);
    if (!remaining) throw new ConfigInputError('Keep at least one active option in each list.');
  }
  run(`UPDATE config_options SET active = ?, updated_at = datetime('now') WHERE id = ?`, [active ? 1 : 0, row.id]);
  invalidate();
}

export function deleteOption(key, id) {
  const row = requireOption(key, id);
  const used = usageCount(key, row.value);
  if (used) {
    throw new ConfigInputError(`"${row.label}" is used in ${used} report record(s). Deactivate it instead so those reports keep their value.`);
  }
  if (Number(row.active)) {
    const remaining = Number(get(
      'SELECT COUNT(*) AS n FROM config_options WHERE list_key = ? AND active = 1 AND id != ?',
      [key, row.id]
    )?.n || 0);
    if (!remaining) throw new ConfigInputError('Keep at least one active option in each list.');
  }
  run('DELETE FROM config_options WHERE id = ?', [row.id]);
  invalidate();
  return row.label;
}

export function moveOption(key, id, direction) {
  const row = requireOption(key, id);
  const rows = all('SELECT id FROM config_options WHERE list_key = ? ORDER BY sort_order, id', [key]).map(r => Number(r.id));
  const index = rows.indexOf(Number(row.id));
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= rows.length) return;
  [rows[index], rows[target]] = [rows[target], rows[index]];
  transaction(() => {
    rows.forEach((optionId, i) => run('UPDATE config_options SET sort_order = ? WHERE id = ?', [(i + 1) * 10, optionId]));
  });
  invalidate();
}
