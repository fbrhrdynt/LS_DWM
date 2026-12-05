import { all } from '../config/db.js';
import { listAuditLogs } from '../services/audit.service.js';
import { mailConfiguration } from '../services/mail.service.js';
import { purgeExpiredSecurityData } from '../services/security.service.js';
import { queryTable } from '../services/data-table.service.js';

function clean(value, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}

export function auditPage(req, res, next) {
  try {
    const query = clean(req.query.q, 100);
    const userId = req.query.user_id ? Number(req.query.user_id) : null;
    const action = clean(req.query.action, 120);
    const conditions = [], params = [];
    if (Number.isInteger(userId) && userId > 0) { conditions.push('a.user_id = ?'); params.push(userId); }
    if (action) { conditions.push('a.action = ?'); params.push(action); }
    const result = queryTable(req, {
      select:'a.id,a.user_id,a.action,a.method,a.path,a.status_code,a.ip_address,a.created_at,u.employee_name',
      from:'FROM audit_logs a LEFT JOIN xusers u ON u.id_user=a.user_id', conditions, params,
      search:['a.action','a.path','a.ip_address','u.employee_name','u.kode_login'],
      sorts:{newest:'a.created_at DESC',oldest:'a.created_at ASC'}, id:'a.id',allowClient:false
    });

    res.render('settings/audit', {
      title: 'Audit trail',
      logs: result.rows, table: result.table,
      actions: all('SELECT DISTINCT action FROM audit_logs ORDER BY action LIMIT 200'),
      users: all(
        `SELECT id_user, employee_name, kode_login
         FROM xusers
         ORDER BY employee_name COLLATE NOCASE`
      ),
      filters: { q: query, user_id: userId || '', action }
    });
  } catch (error) {
    next(error);
  }
}

export function securityPage(req, res, next) {
  try {
    const mail = mailConfiguration();
    res.render('settings/security', {
      title: 'Security settings',
      mail,
      sessionHours: Number(process.env.SESSION_MAX_HOURS || 8),
      resetTtlMinutes: Number(process.env.PASSWORD_RESET_TTL_MINUTES || 15),
      auditRetentionDays: Number(process.env.AUDIT_RETENTION_DAYS || 180),
      notice: clean(req.query.notice, 300)
    });
  } catch (error) {
    next(error);
  }
}

export function cleanupSecurityData(req, res, next) {
  try {
    const retention = Number(process.env.AUDIT_RETENTION_DAYS || 180);
    const result = purgeExpiredSecurityData(retention);

    const message =
      `Security cleanup complete: ${result.passwordResetRows} reset token row(s), ` +
      `${result.auditRows} audit row(s) removed.`;

    res.redirect('/settings/security?notice=' + encodeURIComponent(message));
  } catch (error) {
    next(error);
  }
}
