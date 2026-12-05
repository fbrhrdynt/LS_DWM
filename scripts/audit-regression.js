// Runs against a disposable application and SQLite copy. Never seeds production.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { DatabaseSync, backup } from 'node:sqlite';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

const root = path.resolve(import.meta.dirname, '..');
fs.mkdirSync(path.join(root, 'audit-evidence'), { recursive: true, mode: 0o700 });
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dwm-audit-'));
fs.chmodSync(temp, 0o700);
const results = [];
let server, db;
let runtimeLog = '';
const sourceEnv = dotenv.parse(fs.readFileSync(path.join(root, '.env')));
const port = Number(process.env.DWM_TEST_PORT || 13020);
const base = `http://127.0.0.1:${port}`;
async function check(name, fn) {
  try { await fn(); results.push({ name, passed: true }); console.log('PASS', name); }
  catch (error) { results.push({ name, passed: false, error: error.message }); console.error('FAIL', name, error.message); }
}
const password = crypto.randomBytes(20).toString('hex');
class Client {
  cookies = new Map(); csrf = '';
  async request(url, options = {}) {
    const headers = { cookie: [...this.cookies].map(([k,v]) => `${k}=${v}`).join('; '), ...options.headers };
    if (options.data) { headers['content-type'] = 'application/x-www-form-urlencoded'; options.body = new URLSearchParams({ _csrf: this.csrf, ...options.data }); }
    const response = await fetch(base + url, { ...options, headers, redirect: 'manual' });
    for (const line of response.headers.getSetCookie()) { const [key, ...value] = line.split(';')[0].split('='); this.cookies.set(key, value.join('=')); }
    const text = await response.text();
    const token = text.match(/name="_csrf" value="([^"]+)"/); if (token) this.csrf = token[1];
    return { status: response.status, headers: response.headers, text };
  }
  post(url, data) { return this.request(url, { method: 'POST', data }); }
  async login(name) {
    await this.request('/login');
    const response = await this.post('/login', { kode_login: name, pass_login: password });
    assert.equal(response.status, 302); assert.equal(response.headers.get('location'), '/dashboard');
    await this.request('/dashboard');
  }
}
try {
  for (const dir of ['src', 'views', 'public', 'scripts', 'storage']) fs.cpSync(path.join(root, dir), path.join(temp, dir), { recursive: true });
  fs.copyFileSync(path.join(root, 'package.json'), path.join(temp, 'package.json'));
  fs.symlinkSync(process.env.DWM_TEST_NODE_MODULES || path.join(root, 'node_modules'), path.join(temp, 'node_modules'), 'dir');
  const live = new DatabaseSync(path.resolve(root, sourceEnv.SQLITE_PATH || 'data/dwm.sqlite'), { readOnly: true });
  await backup(live, path.join(temp, 'test.sqlite')); live.close();
  db = new DatabaseSync(path.join(temp, 'test.sqlite'));
  const hash = await bcrypt.hash(password, 4);
  const projectId = Number(db.prepare("INSERT INTO projects(contract,operator_name,drillingrig,wellname) VALUES ('AUDIT','Audit project','Audit rig','Audit well')").run().lastInsertRowid);
  const otherProject = Number(db.prepare("INSERT INTO projects(contract,operator_name,drillingrig,wellname) VALUES ('AUDIT2','Other audit project','Rig','Well')").run().lastInsertRowid);
  const ids = {};
  for (const [name, role] of [['audit_admin','MASTER'],['audit_supervisor','Supervisor'],['audit_operator','Operator']]) {
    ids[name] = Number(db.prepare("INSERT INTO xusers(employee_id,employee_name,kode_login,pass_login,level,id_project,status) VALUES (?,?,?,?,?,?,'Y')").run(name,name,name,hash,role,projectId).lastInsertRowid);
  }
  const reportId = Number(db.prepare("INSERT INTO wellinfo(id_project,wellname,curdate,urut,validation_status,lockreport) VALUES (?, 'Audit well','2026-10-26','1','VALIDATED','YES')").run(projectId).lastInsertRowid);
  const report = `/projects/${projectId}/reports/${reportId}`;
  server = spawn(process.execPath, ['src/server.js'], { cwd: temp, env: { ...process.env, NODE_ENV: 'test', HOST: '127.0.0.1', PORT: String(port), SQLITE_PATH: path.join(temp, 'test.sqlite'), SESSION_SECRET: crypto.randomBytes(40).toString('hex'), TRUST_PROXY: '0', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' }, stdio: ['ignore','pipe','pipe'] });
  server.stdout.on('data', data => { runtimeLog += data; }); server.stderr.on('data', data => { runtimeLog += data; });
  let ready = false;
  for (let i=0; i<100; i++) { try { if ((await fetch(base+'/health')).ok) { ready=true; break; } } catch {} await new Promise(r=>setTimeout(r,100)); }
  assert.ok(ready, 'Isolated server starts');
  const admin = new Client(), operator = new Client(), supervisor = new Client(), guest = new Client();
  await check('Guest cannot access protected routes', async () => {
    for (const url of ['/dashboard','/accounts','/assets','/api/assets',report,report+'/pdf','/settings/system']) assert.equal((await guest.request(url)).status,302,url);
  });
  await check('Login and session persistence for all three roles', async () => { await admin.login('audit_admin'); await operator.login('audit_operator'); await supervisor.login('audit_supervisor'); });
  await check('Authenticated dashboard is private and operator can view validated reports', async () => { const r=await operator.request('/dashboard');assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);assert.ok(r.text.includes(`href="${report}"`)); });
  await check('Role and project isolation', async () => { for (const url of ['/accounts','/settings/report','/settings/audit?q=login&size=100',`/projects/${otherProject}/reports`,report+'/edit',`/projects/${projectId}/summary.xlsx`]) assert.equal((await operator.request(url)).status,403,url); });
  await check('Validated report detail and PDF remain readable by operator', async () => { assert.equal((await operator.request(report)).status,200);const r=await operator.request(report+'/pdf?download=1'); assert.equal(r.status,200);assert.match(r.text,/^%PDF/);assert.match(r.headers.get('content-disposition'),/^attachment/); });
  await check('Manager Excel export', async () => {const r=await supervisor.request(`/projects/${projectId}/summary.xlsx`);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/spreadsheetml/);assert.ok(r.text.startsWith('PK'));});
  await check('Malformed JSON and oversized bodies return client errors', async () => {assert.equal((await guest.request('/login',{method:'POST',headers:{'content-type':'application/json'},body:'{'})).status,400); assert.equal((await guest.request('/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({x:'a'.repeat(270000)})})).status,413);});
  await check('Bodyless login validates instead of crashing', async () => {await guest.request('/login');assert.equal((await guest.request('/login',{method:'POST',headers:{'x-csrf-token':guest.csrf}})).status,422);});
  await check('CSRF rejects mutations', async () => {assert.equal((await admin.post('/projects',{_csrf:'wrong'})).status,419);});
  await check('Admin operations require role and CSRF', async () => {
    for (const action of ['smtp-test','smtp-verify','smtp-confirm','backup']) {
      const url='/settings/system/'+action;
      assert.equal((await guest.post(url,{})).status,302,url);
      assert.equal((await operator.post(url,{})).status,403,url);
      assert.equal((await supervisor.post(url,{})).status,403,url);
      assert.equal((await admin.post(url,{_csrf:'invalid'})).status,419,url);
    }
  });
  await check('Dashboard analytics use scoped database counts and bounded date selection', async () => {
    const html=(await operator.request('/dashboard?range=30')).text;
    assert.match(html,/Total projects/);assert.match(html,/Reports by status/);assert.match(html,/Projects by operator/);
    assert.ok(html.includes('Your assigned project'));assert.ok(!html.includes('Other audit project'));
    assert.match(html,/value="30" selected/);
    assert.match((await admin.request('/dashboard?range=invalid')).text,/value="90" selected/);
  });
  await check('Report listing scopes operators and supports status/project filters', async () => {
    const listing=await operator.request('/reports');assert.equal(listing.status,200);
    assert.ok(listing.text.includes('Audit well'));assert.ok(!listing.text.includes('Other audit project'));
    assert.equal((await admin.request(`/reports?project=${projectId}&status=VALIDATED&sort=asc&q=Audit`)).status,200);
    assert.equal((await operator.request(`/reports?project=${otherProject}`)).status,200);
    assert.ok(!(await operator.request(`/reports?project=${otherProject}`)).text.includes('Other audit project'));
  });
  await check('Multipart cannot bypass CSRF on ordinary mutations', async () => {const data=new FormData();data.append('anything','value');assert.equal((await admin.request('/logout',{method:'POST',body:data})).status,415);assert.equal((await admin.request('/dashboard')).status,200);});
  await check('Account deactivation and reactivation revoke old sessions', async () => {const session=new Client();await session.login('audit_operator');await admin.post(`/accounts/${ids.audit_operator}/status`,{});await admin.post(`/accounts/${ids.audit_operator}/status`,{});assert.equal((await session.request('/dashboard')).status,302);await operator.login('audit_operator');});
  await check('Reopen, operator save, validation and edit freeze', async () => {
    assert.equal((await supervisor.post(report+'/reopen',{})).status,302);
    assert.equal((await operator.post(report+'/sections/report',{wellname:'Audit changed',curdate:'2026-10-26',urut:'1'})).status,302);
    assert.equal(db.prepare('SELECT validation_status FROM wellinfo WHERE id_wellinfo=?').get(reportId).validation_status,'PENDING');
    assert.equal((await supervisor.post(report+'/validate',{})).status,302);
    assert.equal((await operator.post(report+'/sections/report',{wellname:'Forbidden'})).status,403);
    assert.equal(db.prepare('SELECT wellname FROM wellinfo WHERE id_wellinfo=?').get(reportId).wellname,'Audit changed');
  });
  await check('Calendar dates reject impossible days', async () => {const before=db.prepare('SELECT curdate FROM wellinfo WHERE id_wellinfo=?').get(reportId).curdate;assert.equal((await admin.post(report+'/sections/report',{curdate:'2026-02-30'})).status,422);assert.equal(db.prepare('SELECT curdate FROM wellinfo WHERE id_wellinfo=?').get(reportId).curdate,before);});
  await check('Duplicate report numbers are rejected without changing records', async () => {db.prepare("INSERT INTO wellinfo(id_project,wellname,curdate,urut) VALUES (?, 'Duplicate fixture','2026-10-26','2')").run(projectId);assert.equal((await admin.post(report+'/sections/report',{urut:'2'})).status,422);assert.equal(db.prepare('SELECT urut FROM wellinfo WHERE id_wellinfo=?').get(reportId).urut*1,1);});
  await check('Account creation rejects a concurrent duplicate', async () => {
    const input={employee_id:'QA-CONCURRENT',employee_name:'QA concurrent',kode_login:'qa_concurrent',pass_login:password,level:'Operator',id_project:projectId};
    const responses=await Promise.all([admin.post('/accounts',input),admin.post('/accounts',input)]);assert.deepEqual(responses.map(x=>x.status).sort(),[302,422]);
    const accounts=db.prepare("SELECT id_user FROM xusers WHERE kode_login='qa_concurrent'").all();assert.equal(accounts.length,1);assert.equal((await admin.post(`/accounts/${accounts[0].id_user}/delete`,{})).status,302);
  });
  await check('Report save rolls back if workflow transition fails', async () => {
    const before=db.prepare('SELECT location FROM wellinfo WHERE id_wellinfo=?').get(reportId).location;
    db.exec("CREATE TRIGGER audit_fail_workflow BEFORE UPDATE OF validation_status ON wellinfo BEGIN SELECT RAISE(ABORT, 'audit injected workflow failure'); END");
    try {assert.equal((await admin.post(report+'/sections/report',{location:'Must rollback'})).status,500);assert.equal(db.prepare('SELECT location FROM wellinfo WHERE id_wellinfo=?').get(reportId).location,before);}
    finally {db.exec('DROP TRIGGER audit_fail_workflow');}
  });
  await check('Report copy, next report, recalculation and deletion', async () => {
    const before=db.prepare('SELECT COUNT(*) n FROM wellinfo WHERE id_project=?').get(projectId).n;
    assert.equal((await operator.post(report+'/copy',{})).status,302);
    const copied=db.prepare('SELECT id_wellinfo,validation_status FROM wellinfo WHERE id_project=? ORDER BY id_wellinfo DESC LIMIT 1').get(projectId);assert.equal(copied.validation_status,'DRAFT');
    assert.equal((await admin.post(`/projects/${projectId}/reports/${copied.id_wellinfo}/recalculate`,{})).status,302);
    assert.equal((await admin.post(`/projects/${projectId}/reports/new`,{})).status,302);
    const newest=db.prepare('SELECT id_wellinfo FROM wellinfo WHERE id_project=? ORDER BY id_wellinfo DESC LIMIT 1').get(projectId).id_wellinfo;
    for(const id of [copied.id_wellinfo,newest]) assert.equal((await admin.post(`/projects/${projectId}/reports/${id}/delete`,{})).status,302);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM wellinfo WHERE id_project=?').get(projectId).n,before);
  });
  await check('All report editor sections render for manager', async () => {for(const section of ['report','well','amp','shakers','centrifuge1','centrifuge2','centrifuge3','cdu1','cdu2','desander','desilter','retort','bypassed','waste','personnel'])assert.equal((await admin.request(report+'/edit?section='+section)).status,200,section);});
  await check('Core pages render', async () => {for (const url of ['/dashboard','/projects','/accounts','/assets','/profile','/settings/report','/settings/audit','/settings/security','/settings/system',`/projects/${projectId}/reports`,`/projects/${projectId}/edit`]) assert.equal((await admin.request(url)).status,200,url);});
  await check('V2 PDF settings persist through multipart form and actual PDF downloads', async () => {
    const original = db.prepare('SELECT key,value FROM app_settings').all();
    const fields = {report_title_template:'CUSTOM DWM REPORT {report_no}',company_header_line_1:'V2 Company Header One',company_header_line_2:'V2 Company Header Two',pdf_accent_color:'#123456',pdf_engineer_label:'V2 ENGINEERS',pdf_activity_label:'V2 ACTIVITIES'};
    const operational = db.prepare('SELECT * FROM wellinfo WHERE id_wellinfo=?').get(reportId);
    try {
      await admin.request('/settings/report');
      for (const title of ['CUSTOM DWM REPORT {report_no}', 'HALLIBURTON DWM DAILY REPORT NO. {report_no}']) {
        fields.report_title_template = title;
        const form = new FormData(); for (const [key,value] of Object.entries({_csrf:admin.csrf,...fields})) form.append(key,value);
        assert.equal((await admin.request('/settings/report',{method:'POST',body:form})).status,302);
        const refreshed = await admin.request('/settings/report');
        for (const value of Object.values(fields)) assert.ok(refreshed.text.includes(value),`Saved field ${value}`);
        assert.equal(db.prepare("SELECT value FROM app_settings WHERE key='report_title_template'").get().value,title);
        const response = await fetch(base+report+'/pdf?download=1',{headers:{cookie:[...admin.cookies].map(([k,v])=>`${k}=${v}`).join('; ')}});
        assert.equal(response.status,200); assert.match(response.headers.get('cache-control'),/no-store/);
        const file=path.join(temp,'settings.pdf');fs.writeFileSync(file,Buffer.from(await response.arrayBuffer()));
        const inspect=spawnSync(process.env.DWM_PDF_PYTHON || '/tmp/lamariva-pdf-tools/bin/python',['-c',"import pymupdf,sys,json; d=pymupdf.open(sys.argv[1]); print(json.dumps({'text': ''.join(p.get_text() for p in d), 'colors': [i.get('fill') for p in d for i in p.get_drawings() if i.get('fill')]}))",file],{encoding:'utf8'});
        assert.equal(inspect.status,0,inspect.stderr);
        const pdf=JSON.parse(inspect.stdout);
        assert.ok(pdf.text.includes(title.replace('{report_no}','1')),pdf.text.slice(0,200));
        assert.ok(pdf.text.includes(fields.company_header_line_1));assert.ok(pdf.text.includes(fields.company_header_line_2));
        assert.ok(pdf.text.includes(fields.pdf_engineer_label));assert.ok(pdf.text.includes(fields.pdf_activity_label));
        assert.ok(!pdf.text.includes('MudAxis'));
        assert.ok(pdf.colors.some(c=>c.every((v,i)=>Math.abs(v-[18/255,52/255,86/255][i])<0.002)),'Saved accent in PDF drawing');
        fs.copyFileSync(file,path.join(root,'audit-evidence/v2-configured-report.pdf'));
      }
      assert.deepEqual(db.prepare('SELECT * FROM wellinfo WHERE id_wellinfo=?').get(reportId),operational);
      const invalid=new FormData();for(const [key,value]of Object.entries({_csrf:admin.csrf,...fields,pdf_accent_color:'invalid'}))invalid.append(key,value);
      assert.equal((await admin.request('/settings/report',{method:'POST',body:invalid})).status,422);
      assert.equal(db.prepare("SELECT value FROM app_settings WHERE key='pdf_accent_color'").get().value,'#123456');
    } finally { for(const row of original)db.prepare('INSERT OR REPLACE INTO app_settings(key,value) VALUES (?,?)').run(row.key,row.value); }
  });
  await check('Project and asset CRUD use isolated fixtures', async () => {
    assert.equal((await admin.post('/projects',{contract:'QA',operator_name:'QA operator',drillingrig:'QA rig',wellname:'QA well'})).status,302);
    const p=db.prepare("SELECT id_project FROM projects WHERE contract='QA' ORDER BY id_project DESC LIMIT 1").get().id_project;
    assert.equal((await admin.post('/assets',{asset_name:'QA asset',company_asset:'QA-1',mfg_sn:'SN-1',id_project:p,status:'Active'})).status,302);
    const a=db.prepare("SELECT id FROM assets_list WHERE company_asset='QA-1' ORDER BY id DESC LIMIT 1").get().id;
    assert.equal((await admin.request(`/assets/${a}`)).status,200);
    assert.equal((await admin.post(`/assets/${a}/update`,{asset_name:'',company_asset:'QA-1',mfg_sn:'SN-1',id_project:p,status:'Active'})).status,422);
    assert.equal((await admin.post(`/assets/${a}/update`,{asset_name:'Updated',company_asset:'QA-1',mfg_sn:'SN-1',id_project:p,status:'Standby'})).status,302);
    assert.equal((await admin.post(`/assets/${a}/delete`,{})).status,302);
    assert.equal((await admin.post(`/projects/${p}/delete`,{})).status,302);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM projects WHERE id_project=?').get(p).n,0);
  });
  await check('Multipart CSRF rejection removes temporary upload', async () => {
    const folder=path.join(temp,'storage/uploads/project-logos');const before=fs.readdirSync(folder);
    const data=new FormData();data.append('_csrf','invalid');data.append('client_logo',new Blob(['invalid image'],{type:'image/png'}),'audit.png');
    assert.equal((await admin.request(`/projects/${projectId}/update`,{method:'POST',body:data})).status,419);
    assert.deepEqual(fs.readdirSync(folder),before);
  });
  await check('Password reset is single-use and invalidates existing sessions', async () => {
    const name='audit_reset';const id=Number(db.prepare("INSERT INTO xusers(employee_id,employee_name,email,kode_login,pass_login,level,id_project,status) VALUES (?,?,?,?,?,'Operator',?,'Y')").run(name,name,'audit-reset@example.invalid',name,hash,projectId).lastInsertRowid);
    const session=new Client();await session.login(name);const recovery=new Client();await recovery.request('/forgot-password');
    const response=await recovery.post('/forgot-password',{email:'audit-reset@example.invalid'});assert.equal(response.status,200);
    const token=db.prepare('SELECT token_hash FROM password_reset_tokens WHERE user_id=? AND used_at IS NULL').get(id);assert.match(token.token_hash,/^[a-f0-9]{64}$/);
    const link=response.text.match(/reset-password\/([a-f0-9]{64})/);assert.ok(link,'Development-only reset link available in isolated app');
    await recovery.request('/reset-password/'+link[1]);assert.equal((await recovery.post('/reset-password',{token:link[1],pass_login:'Audit-reset-password-2026',pass_login_confirmation:'Audit-reset-password-2026'})).status,302);
    assert.equal((await recovery.request('/reset-password/'+link[1])).status,302);assert.equal((await session.request('/dashboard')).status,302);
  });
  await check('Valid logo upload, download and invalid image rejection', async () => {
    const sharp=(await import(createRequire(path.join(process.env.DWM_TEST_NODE_MODULES || path.join(root,'node_modules'),'..','package.json')).resolve('sharp'))).default;
    const png=await sharp({create:{width:16,height:16,channels:4,background:'#1473e6'}}).png().toBuffer();
    for(const valid of [true,false]) {const data=new FormData();for(const [k,v]of Object.entries({_csrf:admin.csrf,contract:'AUDIT',operator_name:'Audit project',drillingrig:'Audit rig',wellname:'Audit well'}))data.append(k,v);data.append('client_logo',new Blob([valid?png:Buffer.from('not an image')],{type:'image/png'}),'test.png');const r=await admin.request(`/projects/${projectId}/update`,{method:'POST',body:data});assert.equal(r.status,valid?302:422);}
    const r=await admin.request(`/projects/${projectId}/logo`);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/image\/png/);
  });
  await check('Invalid reset token and logout', async () => {assert.equal((await guest.request('/reset-password/invalid')).status,302);assert.equal((await operator.post('/logout',{})).status,302);assert.equal((await operator.request('/dashboard')).status,302);});
  await check('SQLite integrity after workflow and CRUD', async () => {assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);});
  for(let n=0;n<24;n++) db.prepare("INSERT INTO projects(contract,operator_name,drillingrig,wellname) VALUES ('PAGE',?,'Rig','Well')").run(`Pagination fixture ${n}`);
  await check('Asset listing includes assigned records', async () => {
    assert.equal((await admin.post('/assets',{asset_name:'Responsive centrifuge fixture',company_asset:'RESP-01',mfg_sn:'SERIAL-01',id_project:projectId,status:'Active'})).status,302);
    const listing=await admin.request('/assets');assert.equal(listing.status,200);assert.match(listing.text,/Responsive centrifuge fixture/);
  });
  for(let index=0;index<14;index++)db.prepare("INSERT INTO assets_list(id_pm_category,id_project,asset_name,company_asset,mfg_sn,status) SELECT id_pm_category,id_project,?, ?, ?,status FROM assets_list WHERE asset_name='Responsive centrifuge fixture' LIMIT 1").run(`Small asset fixture ${index}`,`SMALL-${index}`,`SMALL-SERIAL-${index}`);
  // Existing release checks run only against this disposable copy.
  await check('Existing release check suite', async () => {const r=spawnSync('npm',['run','release:check'],{cwd:temp,env:{...process.env,SQLITE_PATH:path.join(temp,'test.sqlite')},encoding:'utf8'});fs.writeFileSync(path.join(root,'audit-evidence/release-check.log'),r.stdout+r.stderr);assert.equal(r.status,0);});
  if (process.env.DWM_PLAYWRIGHT_PATH) {
    const { chromium, webkit }=await import(process.env.DWM_PLAYWRIGHT_PATH);
    for(const [engine,type]of (process.env.DWM_ONLY_WEBKIT ? [['webkit',webkit]] : process.env.DWM_SKIP_WEBKIT ? [['chromium',chromium]] : [['chromium',chromium],['webkit',webkit]])) {
      await check(`${engine} responsive layouts and browser workflows`,async()=>{
        const browser=await type.launch({headless:true,...(engine==='webkit' && process.env.DWM_WEBKIT_EXECUTABLE ? {executablePath:process.env.DWM_WEBKIT_EXECUTABLE} : {})});
        try {
          const context=await browser.newContext();const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
          page.on('requestfailed',req=>console.error(engine,'RESOURCE FAILED',req.url(),req.failure()));
          if (engine === 'webkit') {
            // Reuse the authenticated fixture session rather than exhaust the shared login limiter.
            await context.addCookies([...admin.cookies].map(([name,value])=>({name,value,url:base,httpOnly:true,sameSite:'Lax'})));
            await page.goto(base+'/dashboard');assert.equal(new URL(page.url()).pathname,'/dashboard');
          } else {
            await page.goto(base+'/login');await page.locator('[name=kode_login]').fill('audit_admin');await page.locator('[name=pass_login]').fill(password);await page.locator('button[type=submit]').click();await page.waitForURL('**/dashboard');
          }
          assert.ok(await page.evaluate(()=>[...document.styleSheets].some(sheet=>sheet.href?.includes('mudaxis.css') && sheet.cssRules.length>0)),`${engine} brand stylesheet loaded`);
          for(const width of [375,390,430,768,1024,1440]) {
            await page.setViewportSize({width,height:900});
            for(const url of ['/dashboard','/projects','/assets','/accounts','/reports','/settings/system','/settings/report',`/projects/${projectId}/reports`,report,report+'/edit?section=retort',report+'/edit?section=shakers',report+'/edit?section=well']) {
              const response=await page.goto(base+url);assert.equal(response.status(),200,url);
              const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
              if(overflow){await page.screenshot({path:path.join(root,`audit-evidence/${engine}-overflow.png`),fullPage:true});console.error('OVERFLOW ELEMENTS',await page.evaluate(()=>[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).map(el=>({tag:el.tagName,class:el.className,width:el.getBoundingClientRect().width,right:el.getBoundingClientRect().right})).slice(0,30)));}
              assert.ok(!overflow,`${engine} overflow ${width} ${url}`);
              if(width<768) assert.ok(await page.locator('input:not([type=hidden]):not([type=checkbox]),select,textarea').evaluateAll(nodes=>nodes.every(el=>parseFloat(getComputedStyle(el).fontSize)>=16)),`mobile input size ${url}`);
            }
          }
          await page.goto(base+'/dashboard');await page.getByLabel('Activity date range').selectOption('30');await page.waitForURL('**/dashboard?range=30');assert.equal(await page.getByLabel('Activity date range').inputValue(),'30');
          for(const url of ['/projects','/assets','/accounts']) {
            await page.goto(base+url);
            assert.equal(await page.locator('form[method="post"] input:not([type="hidden"])').filter({visible:true}).count(),0,`${url} hides creation form initially`);
            await page.locator('[data-open-create]').click();
            assert.equal(await page.locator('.create-drawer').evaluate(el=>el.open),true,`${url} Add opens creation form`);
          }
          for (const width of [375,390,430,768,1024,1440]) {
            await page.setViewportSize({width,height:900});
            await page.evaluate(()=>{localStorage.setItem('dwm-theme','dark');document.documentElement.dataset.theme='dark';});
            for(const url of ['/dashboard','/projects','/reports','/assets','/accounts','/settings/system',report]) {
              await page.goto(base+url);assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
              assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${engine} dark overflow ${width} ${url}`);
            }
          }
          await page.evaluate(()=>{localStorage.setItem('dwm-theme','light');document.documentElement.dataset.theme='light';});
          if (process.env.DWM_AXE_PATH) {
            for (const theme of ['light','dark']) {
              await page.evaluate(theme=>localStorage.setItem('dwm-theme',theme),theme);
              for (const url of ['/dashboard','/projects','/reports','/assets','/accounts','/settings/system',report]) {
                await page.goto(base+url);await page.addScriptTag({path:process.env.DWM_AXE_PATH});
                const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'rule',values:['color-contrast','button-name','link-name','label']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})));
                assert.deepEqual(violations,[],`${engine} ${theme} accessibility ${url}`);
              }
            }
          }
          await page.setViewportSize({width:390,height:844});await page.goto(base+'/dashboard');await page.locator('#menuButton').click();assert.equal(await page.locator('#mobileNav').isVisible(),true);await page.keyboard.press('Escape');assert.equal(await page.locator('#mobileNav').isVisible(),false);
          await page.goto(base+'/projects');
          assert.equal(await page.locator('[data-filter-list] tbody > tr:visible').count(),10);
          await page.evaluate(()=>{window.v2NavigationMarker='preserved';});
          await page.getByRole('link',{name:'Next',exact:true}).first().click();await page.waitForURL(/page=2/);
          assert.equal(await page.evaluate(()=>window.v2NavigationMarker),'preserved','Pagination has no document reload');
          await page.getByRole('link',{name:'Previous',exact:true}).first().click();await page.waitForURL(/page=1/);
          await page.locator('[data-instant-filter] [name=sort]').selectOption('asc');await page.waitForURL(/sort=asc/);
          await page.locator('[data-instant-filter] [name=size]').selectOption('25');await page.waitForURL(/size=25/);assert.equal(await page.locator('[data-filter-list] tbody > tr:visible').count(),25);
          const search=page.getByPlaceholder('Search records').first();await search.fill('no-such-audit-record');await page.waitForURL(/q=no-such-audit-record/);assert.equal(await page.locator('[data-filter-list] tbody > tr:visible').count(),0);
          await page.getByPlaceholder('Search records').fill('Audit project');await page.waitForURL(/q=Audit\+project/);
          await page.goBack();await page.waitForFunction(()=>document.querySelector('[name=q]')?.value==='no-such-audit-record');
          await page.goForward();await page.waitForFunction(()=>document.querySelector('[name=q]')?.value==='Audit project');
          assert.equal(await page.evaluate(()=>window.v2NavigationMarker),'preserved','Search, sorting and history have no document reload');
          await page.reload();assert.equal(await page.getByPlaceholder('Search records').inputValue(),'Audit project');
          for(const module of ['/reports','/assets','/accounts','/settings/audit']) {
            await page.goto(base+module);await page.evaluate(()=>{window.v2NavigationMarker='preserved';});
            const input=page.locator('[data-instant-filter] [name=q]').first();
            await input.fill('outdated query');await input.fill('no-such-v2-result');await page.waitForURL(/q=no-such-v2-result/);
            assert.equal(await page.evaluate(()=>window.v2NavigationMarker),'preserved',module+' instant search');
            assert.equal(await page.locator('[data-instant-filter] [name=q]').first().inputValue(),'no-such-v2-result');
          }
          await page.goto(base+'/assets');
          assert.equal(await page.locator('[data-small-table]').count(),1);
          assert.equal(await page.locator('[data-small-table] tbody tr:visible').count(),10);
          let smallRequests=0;const track=request=>{if(new URL(request.url()).pathname==='/assets')smallRequests++;};page.on('request',track);
          await page.getByRole('link',{name:'Next',exact:true}).click();await page.waitForURL(/page=2/);
          assert.equal(await page.locator('[data-small-table] tbody tr:visible').count(),5);
          await page.locator('[data-small-controls] [name=q]').fill('Small asset fixture 0');await page.waitForURL(/q=Small/);
          assert.equal(await page.locator('[data-small-table] tbody tr:visible').count(),1);
          assert.equal(smallRequests,0,'Small dataset pagination and filtering make no HTTP requests');page.off('request',track);
          await page.goto(base+'/settings/audit');
          const ip=page.locator('.audit-table tbody tr td:last-child').first();
          assert.equal(await ip.evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap');
          await page.goto(base+`/projects/${projectId}/edit`); // Confirm cancel never submits deletion.
          await page.goto(base+'/projects');let dialogSeen=false;page.once('dialog',async d=>{dialogSeen=true;await d.dismiss();});await page.locator(`form[action='/projects/${projectId}/delete']`).locator('..').locator('..').locator('summary').click();await page.locator(`form[action='/projects/${projectId}/delete'] button`).click();assert.ok(dialogSeen);
          await page.setViewportSize({width:1440,height:1000});await page.goto(base+'/dashboard');await page.screenshot({path:path.join(root,`audit-evidence/${engine}-desktop.png`),fullPage:true});await page.setViewportSize({width:390,height:844});await page.goto(base+'/dashboard');await page.screenshot({path:path.join(root,`audit-evidence/${engine}-mobile.png`),fullPage:true});
          assert.deepEqual(errors,[],'No browser errors');await context.close();
        } finally {await browser.close();}
      });
    }
  }
} finally {
  if(server && server.exitCode === null){server.kill('SIGTERM');await new Promise(resolve=>server.once('exit',resolve));}
  db?.close();
  fs.writeFileSync(path.join(root,'audit-evidence/regression-results.json'),JSON.stringify({timestamp:new Date().toISOString(),results},null,2)+'\n');
  fs.writeFileSync(path.join(root,'audit-evidence/isolated-runtime.log'),runtimeLog);
  fs.rmSync(temp,{recursive:true,force:true});
}
if(results.some(r=>!r.passed)) process.exitCode=1;
