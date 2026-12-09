import { CALC_VERSIONS, CalcVersionError, LEGACY_FROZEN_ON, calcHistory, getCalcVersion, previewImpact, switchCalcVersion } from '../services/calc-version.service.js';
import { recordAudit } from '../services/audit.service.js';

const clean = (v, max = 400) => String(v ?? '').trim().slice(0, max);

export function calculationsPage(req, res, next) {
  try {
    res.render('settings/calculations', {
      title: 'Calculations',
      active: getCalcVersion(),
      versions: CALC_VERSIONS,
      legacyDate: LEGACY_FROZEN_ON,
      impact: previewImpact(),
      history: calcHistory(),
      notice: clean(req.query.notice),
      error: clean(req.query.error)
    });
  } catch (error) {
    next(error);
  }
}

export function switchCalculations(req, res, next) {
  try {
    const result = switchCalcVersion(String(req.body.version || ''), req.user);
    recordAudit({
      userId: req.user.id_user,
      action: 'calculations.switch',
      method: 'POST',
      path: req.originalUrl,
      statusCode: 302,
      metadata: result
    });
    res.redirect('/settings/calculations?notice=' + encodeURIComponent(
      `${CALC_VERSIONS[result.to].name} are now active. ${result.reports} report(s) recalculated. Backup saved as ${result.backup}.`
    ));
  } catch (error) {
    if (error instanceof CalcVersionError) {
      return res.redirect('/settings/calculations?error=' + encodeURIComponent(error.message));
    }
    next(error);
  }
}
