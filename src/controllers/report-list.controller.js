import { all, get } from '../config/db.js';
import { isReportManager } from '../services/report-workflow.service.js';

export function listReports(req, res, next) {
  try {
    const manager = isReportManager(req.user);
    const projects = all(`SELECT id_project, operator_name, contract FROM projects ${manager ? '' : 'WHERE id_project = ?'} ORDER BY operator_name`, manager ? [] : [Number(req.user.id_project || 0)]);
    const query = String(req.query.q || '').trim().slice(0, 120);
    const status = ['DRAFT', 'PENDING', 'VALIDATED'].includes(req.query.status) ? req.query.status : '';
    const project = projects.some(p => String(p.id_project) === req.query.project) ? String(req.query.project) : '';
    const sort = req.query.sort === 'oldest' ? 'oldest' : 'newest';
    const conditions = [], args = [];
    if (!manager) { conditions.push('w.id_project = ?'); args.push(Number(req.user.id_project || 0)); }
    if (project) { conditions.push('w.id_project = ?'); args.push(Number(project)); }
    if (status) { conditions.push("COALESCE(w.validation_status, 'DRAFT') = ?"); args.push(status); }
    if (query) {
      conditions.push("(p.operator_name LIKE ? OR p.contract LIKE ? OR w.wellname LIKE ? OR CAST(w.urut AS TEXT) LIKE ?)");
      args.push(...Array(4).fill(`%${query}%`));
    }
    const from = `FROM wellinfo w JOIN projects p ON p.id_project = w.id_project ${conditions.length ? 'WHERE ' + conditions.join(' AND ') : ''}`;
    const total = Number(get(`SELECT COUNT(*) total ${from}`, args).total);
    const size = [10,25,50,100].includes(Number(req.query.size)) ? Number(req.query.size) : 10;
    const pages = Math.max(1, Math.ceil(total / size));
    const page = Math.min(pages, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    const reports = all(`SELECT w.id_wellinfo, w.id_project, w.urut, w.wellname, w.curdate, w.validation_status, p.operator_name, p.contract ${from} ORDER BY w.curdate ${sort === 'oldest' ? 'ASC' : 'DESC'}, w.id_wellinfo DESC LIMIT ? OFFSET ?`, [...args, size, (page - 1) * size]);
    const pageUrl = n => '/reports?' + new URLSearchParams({ q: query, status, project, sort, size: String(size), page: String(n) });
    res.render('projects/all-reports', { title: 'Reports', reports, projects, manager, filters: { query, status, project, sort, size }, total, page, pages, pageUrl });
  } catch (error) { next(error); }
}
