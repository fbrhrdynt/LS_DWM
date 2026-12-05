import { all, get } from '../config/db.js';
import { isReportManager } from '../services/report-workflow.service.js';
import { queryTable } from '../services/data-table.service.js';

export function dashboard(req, res, next) {
  try {
    const manager = isReportManager(req.user);
    const projectId = Number(req.user.id_project || 0);
    const params = manager ? [] : [projectId];
    const scope = manager ? '' : 'WHERE id_project = ?';
    const projects = Number(get(`SELECT COUNT(*) AS total FROM projects ${scope}`, params)?.total || 0);
    const counts = get(`SELECT COUNT(*) AS reports,
      COALESCE(SUM(validation_status = 'PENDING'), 0) AS pending,
      COALESCE(SUM(validation_status = 'VALIDATED'), 0) AS validated
      FROM wellinfo ${scope}`, params);
    const { reports, pending, validated } = counts;
    const statuses = all(`SELECT COALESCE(NULLIF(TRIM(validation_status), ''), 'DRAFT') AS status, COUNT(*) total FROM wellinfo ${scope} GROUP BY 1 ORDER BY 1`, params);
    const assets = Number(get(`SELECT COUNT(*) AS total FROM assets_list
      WHERE id_project IN (SELECT id_project FROM projects ${scope})`, params)?.total || 0);
    const range = ['30', '90', '365'].includes(String(req.query.range)) ? Number(req.query.range) : 90;
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - range + 1);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = new Date().toISOString().slice(0, 10);
    const datedReports = all(`SELECT date(curdate) AS day, COUNT(*) AS total FROM wellinfo
      WHERE date(curdate) BETWEEN ? AND ? ${manager ? '' : 'AND id_project = ?'}
      GROUP BY date(curdate) ORDER BY day`, [startDate, endDate, ...params]);
    // Bounded buckets keep the activity chart readable at phone widths.
    const bucketDays = Math.ceil(range / 12);
    const activity = Array.from({ length: Math.ceil(range / bucketDays) }, (_, index) => {
      const date = new Date(start);
      date.setUTCDate(date.getUTCDate() + index * bucketDays);
      return { date: date.toISOString().slice(0, 10), total: 0 };
    });
    for (const row of datedReports) {
      const index = Math.floor((Date.parse(row.day) - start.getTime()) / 86400000 / bucketDays);
      if (activity[index]) activity[index].total += Number(row.total);
    }
    const operators = all(`SELECT COALESCE(NULLIF(TRIM(operator_name), ''), 'Unspecified operator') AS label,
      COUNT(*) AS total FROM projects ${scope}
      GROUP BY label ORDER BY total DESC, label COLLATE NOCASE LIMIT 8`, params);
    const distribution = all(`SELECT COALESCE(NULLIF(TRIM(status), ''), 'Unspecified') AS label,
      COUNT(*) AS total FROM assets_list ${scope}
      GROUP BY label ORDER BY total DESC, label COLLATE NOCASE LIMIT 8`, params);
    const recentResult = queryTable(req, {select:'w.id_wellinfo,w.id_project,w.urut,w.curdate,w.wellname,w.validation_status,p.operator_name,p.contract',
      from:'FROM wellinfo w JOIN projects p ON p.id_project=w.id_project', conditions:manager ? [] : ['w.id_project=?'], params,
      search:['w.wellname','p.operator_name','p.contract','CAST(w.urut AS TEXT)'], sorts:{newest:'w.curdate DESC',oldest:'w.curdate ASC'}, id:'w.id_wellinfo',defaultSize:5 });
    recentResult.table.preserved = {range};
    res.render('dashboard/index', {
      title: 'Dashboard', stats: { projects, reports, assets, pending, validated }, recent: recentResult.rows, table:recentResult.table, statuses, manager,
      analytics: { range, startDate, endDate, activity, bucketDays, operators, distribution }
    });
  } catch (error) { next(error); }
}
