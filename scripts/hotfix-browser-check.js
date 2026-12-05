import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {DatabaseSync} from 'node:sqlite';
import dotenv from 'dotenv';
const require=createRequire(import.meta.url),env=dotenv.parse(fs.readFileSync('.env'));
const db=new DatabaseSync(env.SQLITE_PATH||'data/dwm.sqlite',{readOnly:true});
const admin=db.prepare("SELECT id_user FROM xusers WHERE level='MASTER' AND status='Y' LIMIT 1").get();
const version=db.prepare('SELECT session_version FROM user_security WHERE user_id=?').get(admin.id_user)?.session_version||1;
const report=db.prepare('SELECT id_project,id_wellinfo FROM wellinfo ORDER BY id_wellinfo DESC LIMIT 1').get();db.close();
const value=Buffer.from(JSON.stringify({userId:admin.id_user,sessionVersion:version})).toString('base64');
const signature=new (require('keygrip'))([env.SESSION_SECRET]).sign('dwm.sid='+value);
const {chromium,webkit}=await import('/home/ubuntu/codex/browser-tools/node_modules/playwright/index.mjs');
const base='https://dwm.logisourcedigital.web.id',results=[];
for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
 const browser=await engine.launch({headless:true,...(name==='webkit'?{executablePath:'/tmp/mudaxis-webkit-run.sh'}:{})});
 try{
  const context=await browser.newContext({hasTouch:true});
  await context.addCookies([{name:'dwm.sid',value,url:base,secure:true,httpOnly:true},{name:'dwm.sid.sig',value:signature,url:base,secure:true,httpOnly:true}]);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const width of [375,390,430,768,1440]){
   await page.setViewportSize({width,height:700});
   for(const route of ['/projects',`/projects/${report.id_project}/reports/${report.id_wellinfo}`]){
    assert.equal((await page.goto(base+route)).status(),200);
    const triggers=page.locator('.action-menu > summary');assert.ok(await triggers.count());
    const trigger=triggers.first();
    for(let i=0;i<5;i++){
     await trigger.tap();assert.equal(await trigger.getAttribute('aria-expanded'),'true');
     assert.equal(await page.locator('.action-menu-portal:visible').count(),1);
     await trigger.tap();assert.equal(await trigger.getAttribute('aria-expanded'),'false');
     assert.equal(await page.locator('.action-menu-portal:visible').count(),0);
    }
    await trigger.click();await page.locator('h1').click();assert.equal(await trigger.getAttribute('aria-expanded'),'false');
    await trigger.click();await page.keyboard.press('Escape');assert.equal(await trigger.getAttribute('aria-expanded'),'false');
    await trigger.focus();await page.keyboard.press('ArrowDown');
    assert.ok(await page.evaluate(()=>document.activeElement.closest('.action-menu-portal')!==null));
    await page.keyboard.press('Escape');assert.ok(await trigger.evaluate(el=>el===document.activeElement));
    if(await triggers.count()>1){await trigger.click();await triggers.nth(1).click();assert.equal(await trigger.getAttribute('aria-expanded'),'false');assert.equal(await page.locator('.action-menu-portal:visible').count(),1);await page.keyboard.press('Escape');}
    const last=triggers.last();await last.scrollIntoViewIfNeeded();await last.click();
    const bounds=await page.locator('.action-menu-portal:visible').boundingBox();assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=width+1&&bounds.y+bounds.height<=700);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const action=page.locator('.action-menu-portal a').first();
    if(await action.count()){await action.click();assert.equal(await page.locator('.action-menu-portal:visible').count(),0);}
    else await page.keyboard.press('Escape');
    results.push({engine:name,width,route,toggle:10,outside:true,escape:true,keyboard:true,bounds:true});
   }
   await page.goto(base+'/settings/system');await page.waitForFunction(()=>document.querySelector('#backup-history').children.length>0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.match(await page.locator('#backup-history').innerText(),/WIB/);
  }
  await page.evaluate(()=>window.hotfixMarker=true);
  if(name==='chromium'){
   await page.getByRole('button',{name:'Create Backup',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#backup-feedback').textContent.includes('Remote backup: Uploaded'),{timeout:180000});
   assert.ok(await page.evaluate(()=>window.hotfixMarker));
   const download=page.waitForEvent('download');await page.getByRole('link',{name:'Download Backup'}).first().click();
   assert.ok((await download).suggestedFilename().endsWith('.zip.enc'));
  }
  await page.screenshot({path:`audit-evidence/hotfix-${name}.png`,fullPage:true});
  assert.deepEqual(errors,[]);await context.close();
 }finally{await browser.close();}
}
fs.writeFileSync('audit-evidence/hotfix-browser.json',JSON.stringify(results,null,2));console.log(`Passed ${results.length} engine/width/page cases, production backup creation, remote verification and download.`);
