import { all, get } from '../config/db.js';

// Callers supply fixed SQL and authorization scope; request values only become bound parameters.
export function queryTable(req, { select, from, conditions = [], params = [], search = [], sorts, defaultSort = 'newest', id, defaultSize = 10, statusColumn, statuses = [], allowClient = false }) {
  const q = String(req.query.q || '').trim().slice(0, 120);
  const sort = Object.hasOwn(sorts, req.query.sort) ? req.query.sort : defaultSort;
  const size = [5, 10, 25, 50, 100].includes(Number(req.query.size)) ? Number(req.query.size) : defaultSize;
  const clauses = [...conditions], args = [...params];
  if (q && search.length) { clauses.push(`(${search.map(column => `${column} LIKE ?`).join(' OR ')})`); args.push(...search.map(() => `%${q}%`)); }
  const status = statuses.includes(req.query.status) ? req.query.status : '';
  if (status && statusColumn) { clauses.push(`${statusColumn} = ?`); args.push(status); }
  const where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : '';
  const total = Number(get(`SELECT COUNT(*) total ${from}${where}`, args).total);
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, parseInt(req.query.page, 10) || 1));
  const client = allowClient && total > 0 && total <= 25 && !q && !status && sort === defaultSort;
  const rows = all(`SELECT ${select} ${from}${where} ORDER BY ${sorts[sort]}, ${id} DESC LIMIT ? OFFSET ?`, [...args, client ? 25 : size, client ? 0 : (page - 1) * size]);
  const pageUrl = n => { const query = new URLSearchParams(req.query); query.set('page', n); return req.path + '?' + query; };
  return { rows, table: { total, pages, page, size, q, sort, status, statuses, pageUrl, client, sortOptions: Object.keys(sorts) } };
}
