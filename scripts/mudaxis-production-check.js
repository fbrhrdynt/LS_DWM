// Read-only UI checks use an ephemeral signed session for an existing administrator.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import dotenv from 'dotenv';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const Keygrip = require('keygrip');
const env = dotenv.parse(fs.readFileSync('.env'));
const db = new DatabaseSync(path.resolve(env.SQLITE_PATH || 'data/dwm.sqlite'), { readOnly: true });
const admin = db.prepare("SELECT id_user FROM xusers WHERE level='MASTER' AND status='Y' LIMIT 1").get();
assert.ok(admin, 'Existing active administrator required');
const version = db.prepare('SELECT session_version FROM user_security WHERE user_id=?').get(admin.id_user)?.session_version || 1;
const report = db.prepare('SELECT id_project,id_wellinfo FROM wellinfo ORDER BY id_wellinfo DESC LIMIT 1').get();
db.close();
const value = Buffer.from(JSON.stringify({ userId: admin.id_user, sessionVersion: version })).toString('base64');
const signature = new Keygrip([env.SESSION_SECRET]).sign('dwm.sid=' + value);
const base = 'https://dwm.logisourcedigital.web.id';
const { chromium, webkit } = await import(process.env.DWM_PLAYWRIGHT_PATH || '/home/ubuntu/codex/browser-tools/node_modules/playwright/index.mjs');
const urls = ['/dashboard', '/projects', '/reports', '/assets', '/accounts', '/settings/audit', '/settings/system', '/settings/security', '/settings/report', '/profile'];
if (report) urls.push(`/projects/${report.id_project}/reports`, `/projects/${report.id_project}/reports/${report.id_wellinfo}`);
const results = [];
fs.mkdirSync('audit-evidence', { recursive: true, mode: 0o700 });
for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  const browser = await engine.launch({ headless: true, ...(name === 'webkit' && process.env.DWM_WEBKIT_EXECUTABLE ? { executablePath: process.env.DWM_WEBKIT_EXECUTABLE } : {}) });
  try {
    const context = await browser.newContext();
    await context.addCookies([{ name: 'dwm.sid', value, url: base, secure: true, httpOnly: true, sameSite: 'Lax' }, { name: 'dwm.sid.sig', value: signature, url: base, secure: true, httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const width of [375, 390, 430, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const url of urls) {
        const response = await page.goto(base + url);
        assert.equal(response.status(), 200, `${name} ${url}`);
        assert.ok(!page.url().includes('/login'), 'Authenticated page');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} overflow ${width} ${url}`);
        results.push({ engine: name, width, url, status: 'passed' });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    for (const url of ['/projects','/reports','/assets','/accounts','/settings/audit']) {
      await page.goto(base + url);
      await page.evaluate(() => { window.v2DocumentMarker='preserved'; });
      await page.locator('[data-instant-filter] [name=q]').first().fill('no-such-v2-production-record');
      await page.waitForURL(/q=no-such-v2-production-record/);
      assert.equal(await page.evaluate(() => window.v2DocumentMarker),'preserved',`${name} ${url} no reload`);
      assert.equal(await page.locator('[data-instant-filter] [name=q]').first().inputValue(),'no-such-v2-production-record');
    }
    await page.goto(base + '/projects');
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    assert.ok(await page.locator('#mobileNav').isVisible());
    await page.keyboard.press('Escape');
    assert.ok(!await page.locator('#mobileNav').isVisible());
    await page.goto(base + '/dashboard');
    await page.screenshot({ path: `audit-evidence/mudaxis-production-${name}-mobile.png`, fullPage: true });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => { localStorage.setItem('dwm-theme', theme); }, theme);
      for (const url of urls) {
        await page.goto(base + url);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} ${theme} overflow ${url}`);
        if (process.env.DWM_AXE_PATH) {
          await page.addScriptTag({ path: process.env.DWM_AXE_PATH });
          const a11y = await page.evaluate(async () => window.axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast', 'button-name', 'link-name', 'label'] } }));
          assert.deepEqual(a11y.violations.map(v => ({ id: v.id, elements: v.nodes.map(n => n.target) })), [], `${name} ${theme} accessibility ${url}`);
        }
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({ path: `audit-evidence/mudaxis-production-${name}-desktop.png`, fullPage: true });
    if (report) {
      const pdf = await context.request.get(`${base}/projects/${report.id_project}/reports/${report.id_wellinfo}/pdf`);
      assert.equal(pdf.status(), 200);
      assert.ok((await pdf.body()).subarray(0, 5).toString() === '%PDF-');
      fs.writeFileSync(`audit-evidence/v2-production-${name}.pdf`,await pdf.body());
    }
    assert.deepEqual(errors, [], 'No browser JavaScript errors');
    await context.close();
  } finally { await browser.close(); }
}
fs.writeFileSync('audit-evidence/mudaxis-production.json', JSON.stringify({ checkedAt: new Date().toISOString(), session: 'Ephemeral existing-admin signed session, no account changes', checks: results, pdf: Boolean(report) }, null, 2));
console.log(`Production checks passed: ${results.length} page/width/engine checks plus menu and PDF.`);
