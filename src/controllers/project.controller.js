import { operatorCanEditReport } from '../services/report-workflow.service.js';
import path from 'node:path';
import fs from 'node:fs';
import { all, get, run, transaction } from '../config/db.js';
import {
  deleteStoredUpload,
  relativeUploadPath,
  normalizeUploadedLogo,
  removeUploadedRequestFile,
  resolveStoredUpload
} from '../services/file-storage.js';
import { deleteProjectTree } from '../services/relational-cleanup.service.js';
import { formatReportNumber } from '../services/report-sequence.js';
import { getReportSettings } from '../services/report-settings.service.js';
import { queryTable } from '../services/data-table.service.js';

const PROJECT_MANAGERS = new Set(['MASTER', 'Supervisor']);

function todayLocal() {
  const timeZone = process.env.APP_TIMEZONE || 'Asia/Jakarta';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function clean(value, max = 255) {
  return String(value ?? '').trim().slice(0, max);
}

function canManageProjects(user) {
  return PROJECT_MANAGERS.has(user?.level);
}

function validateProjectInput(body) {
  const contract = clean(body.contract, 20);
  const operatorName = clean(body.operator_name);
  const drillingrig = clean(body.drillingrig);
  const wellname = clean(body.wellname);
  if (!contract) throw new Error('Contract is required.');
  if (!operatorName) throw new Error('Operator name is required.');
  if (!drillingrig) throw new Error('Drilling rig is required.');
  if (!wellname) throw new Error('Well name is required.');
  return { contract, operatorName, drillingrig, wellname };
}

function renderProjectIndex(req, res, { error = null, values = {} } = {}) {
  const result = queryTable(req, {
    select: 'id_project, contract, operator_name, drillingrig, wellname, logo', from: 'FROM projects',
    conditions: canManageProjects(req.user) ? [] : ['id_project = ?'],
    params: canManageProjects(req.user) ? [] : [req.user.id_project],
    search: ['operator_name', 'contract', 'drillingrig', 'wellname'], allowClient: true,
    sorts: { newest: 'updated_at DESC', oldest: 'updated_at ASC', asc: 'operator_name COLLATE NOCASE ASC', desc: 'operator_name COLLATE NOCASE DESC' }, id: 'id_project'
  });
  res.render('projects/index', {
    title: 'Projects',
    projects: result.rows, table: result.table,
    canManage: canManageProjects(req.user),
    error,
    values,
    notice: clean(req.query.notice, 300)
  });
}

function createInitialReport(projectId, input) {
  const date = todayLocal();
  const result = run(
    `INSERT INTO wellinfo
     (curdate, id_project, platform, wellname, spud_date, location, companyman, oim, mudeng, urut,
      lockreport, validation_status, created_by_user_id, submitted_at, validated_by_user_id, validated_at,
      created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, '', '', '', '', '1', 'NO', 'DRAFT', NULL, NULL, NULL, NULL, datetime('now'), datetime('now'))`,
    [date, projectId, input.contract, input.wellname, date]
  );
  const wellId = Number(result.lastInsertRowid);
  for (const table of ['details', 'retorts', 'desanders', 'desilters', 'dailywaste', 'additional', 'personnel']) {
    run(`INSERT INTO ${table} (id_wellinfo) VALUES (?)`, [wellId]);
  }
  run(
    `INSERT INTO cuttingsbypassed
     (id_wellinfo, percentage, volume, from_depth, each_from_depth, to_depth, each_to_depth, created_at, updated_at)
     VALUES (?, 0, 0, 0, 'Metre', 0, 'Metre', datetime('now'), datetime('now'))`,
    [wellId]
  );
  return wellId;
}

export function listProjects(req, res, next) {
  try {
    renderProjectIndex(req, res);
  } catch (error) {
    next(error);
  }
}

export function createProject(req, res, next) {
  try {
    const input = validateProjectInput(req.body);

    transaction(() => {
      const result = run(
        `INSERT INTO projects
         (contract, operator_name, drillingrig, logo, wellname, created_at, updated_at)
         VALUES (?, ?, ?, NULL, ?, datetime('now'), datetime('now'))`,
        [input.contract, input.operatorName, input.drillingrig, input.wellname]
      );

      const projectId = Number(result.lastInsertRowid);
      createInitialReport(projectId, input);
    });

    res.redirect('/projects?notice=' + encodeURIComponent('Project and initial report created successfully.'));
  } catch (error) {
    if (error instanceof Error && !String(error.message).includes('SQLITE')) {
      return renderProjectIndex(req, res.status(422), {
        error: error.message,
        values: req.body
      });
    }
    next(error);
  }
}

export function editProjectPage(req, res, next) {
  try {
    const projectId = Number(req.params.projectId);
    const project = get(
      `SELECT id_project, contract, operator_name, drillingrig, wellname, logo
       FROM projects WHERE id_project = ? LIMIT 1`,
      [projectId]
    );

    if (!project) {
      return res.status(404).render('errors/404', { title: 'Project not found' });
    }

    res.render('projects/edit', {
      title: 'Edit project',
      project,
      error: null
    });
  } catch (error) {
    next(error);
  }
}

export async function updateProject(req, res, next) {
  let uploadedPath = null;

  try {
    const projectId = Number(req.params.projectId);
    const existing = get('SELECT * FROM projects WHERE id_project = ? LIMIT 1', [projectId]);

    if (!existing) {
      removeUploadedRequestFile(req);
      return res.status(404).render('errors/404', { title: 'Project not found' });
    }

    const input = validateProjectInput(req.body);
    uploadedPath = req.file ? await normalizeUploadedLogo(req.file) : null;
    const removeLogo = String(req.body.remove_client_logo || '') === '1';
    const nextLogo = uploadedPath || (removeLogo ? null : existing.logo);

    run(
      `UPDATE projects
       SET contract = ?, operator_name = ?, drillingrig = ?, wellname = ?, logo = ?, updated_at = datetime('now')
       WHERE id_project = ?`,
      [input.contract, input.operatorName, input.drillingrig, input.wellname, nextLogo, projectId]
    );

    if ((uploadedPath || removeLogo) && existing.logo && existing.logo !== nextLogo) {
      deleteStoredUpload(existing.logo);
    }

    res.redirect('/projects?notice=' + encodeURIComponent('Project updated successfully.'));
  } catch (error) {
    if (uploadedPath || req.file) removeUploadedRequestFile(req);

    if (error instanceof Error && !String(error.message).includes('SQLITE')) {
      const existing = get(
        'SELECT logo FROM projects WHERE id_project = ? LIMIT 1',
        [Number(req.params.projectId)]
      );

      return res.status(422).render('projects/edit', {
        title: 'Edit project',
        project: {
          id_project: Number(req.params.projectId),
          contract: req.body.contract,
          operator_name: req.body.operator_name,
          drillingrig: req.body.drillingrig,
          wellname: req.body.wellname,
          logo: existing?.logo || null
        },
        error: error.message
      });
    }
    next(error);
  }
}

export function projectLogo(req, res, next) {
  try {
    const projectId = Number(req.params.projectId);
    const project = get(
      'SELECT id_project, logo FROM projects WHERE id_project = ? LIMIT 1',
      [projectId]
    );

    if (!project?.logo) return res.status(404).send('Client logo not found');

    const stored = resolveStoredUpload(project.logo);
    if (stored && fs.existsSync(stored)) {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.sendFile(stored);
    }

    const legacy = path.resolve('public', 'isi', 'logos', path.basename(String(project.logo)));
    if (fs.existsSync(legacy)) {
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.sendFile(legacy);
    }

    return res.status(404).send('Client logo not found');
  } catch (error) {
    next(error);
  }
}

export function deleteProject(req, res, next) {
  try {
    const projectId = Number(req.params.projectId);
    const project = get(
      'SELECT id_project, operator_name, logo FROM projects WHERE id_project = ? LIMIT 1',
      [projectId]
    );

    if (!project) {
      return res.status(404).render('errors/404', { title: 'Project not found' });
    }

    const assignedUsers = Number(get(
      `SELECT COUNT(*) AS total FROM xusers WHERE id_project = ?`,
      [projectId]
    )?.total ?? 0);

    if (assignedUsers > 0) {
      return res.redirect('/projects?notice=' + encodeURIComponent(
        'Project cannot be deleted while user accounts are assigned to it.'
      ));
    }

    const assignedAssets = Number(get(
      `SELECT COUNT(*) AS total FROM assets_list WHERE id_project = ?`,
      [projectId]
    )?.total ?? 0);

    if (assignedAssets > 0) {
      return res.redirect('/projects?notice=' + encodeURIComponent(
        'Project cannot be deleted while assets are assigned to it. Reassign or delete those assets first.'
      ));
    }

    deleteProjectTree(projectId);
    if (project.logo) deleteStoredUpload(project.logo);
    res.redirect('/projects?notice=' + encodeURIComponent('Project and all related reports deleted successfully.'));
  } catch (error) {
    next(error);
  }
}

export function projectReports(req, res, next) {
  try {
    const projectId = Number(req.params.projectId);
    const project = get(
      `SELECT id_project, contract, operator_name, drillingrig, wellname, logo
       FROM projects WHERE id_project = ? LIMIT 1`, [projectId]
    );
    if (!project) return res.status(404).render('errors/404', { title: 'Project not found' });

    const reportResult = queryTable(req, { select: `w.id_wellinfo, w.curdate, w.platform, w.wellname, w.urut, w.validation_status`,
      from: 'FROM wellinfo w', conditions: ['w.id_project = ?'], params: [projectId],
      search: ['w.wellname', 'CAST(w.urut AS TEXT)'], sorts: {newest:'w.curdate DESC',oldest:'w.curdate ASC'}, id:'w.id_wellinfo',
      statusColumn: "COALESCE(w.validation_status, 'DRAFT')", statuses: ['DRAFT','PENDING','VALIDATED'] });
    const reports = reportResult.rows;
    const assets = all(
      `SELECT id, asset_name, company_asset, mfg_sn, status
       FROM assets_list WHERE id_project = ? ORDER BY asset_name COLLATE NOCASE LIMIT 10`, [projectId]
    );
    res.render('projects/reports', {
      title: project.operator_name || 'Project reports', project, reports, assets, table: reportResult.table,
      isManager: canManageProjects(req.user), notice: clean(req.query.notice, 300)
    });
  } catch (error) { next(error); }
}

export function reportDetail(req, res, next) {
  try {
    const projectId = Number(req.params.projectId);
    const wellId = Number(req.params.wellId);

    const project = get(
      `SELECT id_project, contract, operator_name, drillingrig, wellname, logo
       FROM projects WHERE id_project = ? LIMIT 1`,
      [projectId]
    );

    const report = get(
      `SELECT id_wellinfo, curdate, id_project, platform, wellname, spud_date, location,
              companyman, oim, mudeng, urut, lockreport, validation_status, created_by_user_id, submitted_at, validated_by_user_id, validated_at, created_at, updated_at
       FROM wellinfo
       WHERE id_wellinfo = ? AND id_project = ?
       LIMIT 1`,
      [wellId, projectId]
    );

    if (!project || !report) {
      return res.status(404).render('errors/404', { title: 'Report not found' });
    }

    const details = get('SELECT * FROM details WHERE id_wellinfo = ? LIMIT 1', [wellId]) || {};
    const retort = get('SELECT * FROM retorts WHERE id_wellinfo = ? LIMIT 1', [wellId]) || {};
    const desander = get('SELECT * FROM desanders WHERE id_wellinfo = ? LIMIT 1', [wellId]) || {};
    const desilter = get('SELECT * FROM desilters WHERE id_wellinfo = ? LIMIT 1', [wellId]) || {};
    const bypassed = get('SELECT * FROM cuttingsbypassed WHERE id_wellinfo = ? LIMIT 1', [wellId]) || {};
    const dailyWaste = get('SELECT * FROM dailywaste WHERE id_wellinfo = ? LIMIT 1', [wellId]) || {};
    const personnel = get('SELECT * FROM personnel WHERE id_wellinfo = ? LIMIT 1', [wellId]) || {};
    const additional = get('SELECT * FROM additional WHERE id_wellinfo = ? LIMIT 1', [wellId]) || {};

    res.render('projects/report-detail', {
      title: `Report ${formatReportNumber(report.urut, report.id_wellinfo)}`,
      project,
      report,
      details,
      retort,
      desander,
      desilter,
      bypassed,
      dailyWaste,
      personnel,
      additional,
      reportSettings: getReportSettings(),
      isManager: canManageProjects(req.user),
      canEdit: operatorCanEditReport(req.user, report),
      notice: clean(req.query.notice, 300)
    });
  } catch (error) {
    next(error);
  }
}
