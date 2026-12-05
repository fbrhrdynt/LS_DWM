import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import nodemailer from 'nodemailer';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(),'mudaxis-v2-unit-'));
process.env.SQLITE_PATH = path.join(temporary,'test.sqlite');
const {db} = await import('../src/config/db.js');
try {
  const {getReportSettings,buildReportTitle,setReportSetting} = await import('../src/services/report-settings.service.js');
  assert.equal(getReportSettings().report_title_template,'DWM DAILY REPORT NO. {report_no}');
  setReportSetting('report_title_template','Custom DWM {report_no}');
  assert.equal(buildReportTitle(getReportSettings(),42),'Custom DWM 42');
  setReportSetting('report_title_template','');
  assert.equal(buildReportTitle(getReportSettings(),42),'DWM DAILY REPORT NO. 42');
  console.log('PASS DWM default, custom title preservation and placeholder');

  const {renderTransactionalEmail}=await import('../src/services/email-template.service.js');
  const otp=renderTransactionalEmail({title:'Verify your email',description:'Confirm account',otp:'123456'});
  assert.match(otp.html,/123456/);assert.match(otp.html,/15 minutes/);assert.match(otp.html,/role="presentation"/);assert.match(otp.text,/123456/);
  const escaped=renderTransactionalEmail({title:'<script>',description:'<img onerror="test">'});assert.ok(!escaped.html.includes('<script>'));assert.match(escaped.html,/&lt;script&gt;/);
  assert.throws(()=>renderTransactionalEmail({title:'Reset',actionUrl:'javascript:alert(1)'}));
  const sent=[];nodemailer.createTransport=()=>({sendMail:async message=>{sent.push(message);return {accepted:[message.to],rejected:[]};}});
  process.env.SMTP_HOST='fixture.invalid';process.env.SMTP_FROM='fixture@example.invalid';
  const mail=await import('../src/services/mail.service.js');
  assert.equal((await mail.sendPasswordResetEmail({to:'fixture@example.invalid',name:'Fixture',resetUrl:'https://example.invalid/reset/fixture',ttlMinutes:15})).sent,true);
  await mail.sendAdminOperationalEmail({to:'fixture@example.invalid',verificationCode:'654321'});
  await mail.sendAdminOperationalEmail({to:'fixture@example.invalid'});
  await mail.sendTransactionalEmail({to:'fixture@example.invalid',title:'Account security notification',description:'Your account security settings changed.'});
  assert.equal(sent.length,4);
  for(const message of sent){assert.match(message.subject,/^MudAxis: /);assert.match(message.html,/by LogiSource Digital/);assert.ok(message.text);assert.ok(fs.existsSync(message.attachments[0].path));}
  assert.match(sent[0].html,/Reset password/);assert.match(sent[0].text,/https:\/\/example.invalid\/reset\/fixture/);
  assert.match(sent[1].html,/654321/);assert.match(sent[2].html,/SMTP test/);
  nodemailer.createTransport=()=>({sendMail:async()=>({accepted:[],rejected:['fixture@example.invalid']})});
  await assert.rejects(()=>mail.sendPasswordResetEmail({to:'fixture@example.invalid',resetUrl:'https://example.invalid/reset',ttlMinutes:15}),/did not accept/);
  console.log('PASS HTML/plain text verification, administrator OTP, password reset, SMTP test and security templates; rejected delivery');

  db.exec('CREATE TABLE v2_records(id INTEGER PRIMARY KEY, name TEXT, scope INTEGER, status TEXT)');
  const insert=db.prepare('INSERT INTO v2_records VALUES (?,?,?,?)');
  db.exec('BEGIN');for(let i=1;i<=100000;i++)insert.run(i,`Record ${i}`,i%2,i%3===0?'PENDING':'VALIDATED');db.exec('COMMIT');
  const {queryTable}=await import('../src/services/data-table.service.js');
  const options={select:'id,name,status',from:'FROM v2_records',conditions:['scope=?'],params:[1],search:['name'],sorts:{newest:'id DESC',oldest:'id ASC'},id:'id',statusColumn:'status',statuses:['PENDING','VALIDATED']};
  let result=queryTable({query:{},path:'/records'},options);assert.equal(result.rows.length,10);assert.equal(result.table.total,50000);
  for(const size of [10,25,50,100]){result=queryTable({query:{size:String(size),page:'2'},path:'/records'},options);assert.equal(result.rows.length,size);assert.equal(result.table.page,2);assert.ok(result.rows.every(r=>r.id%2===1));}
  result=queryTable({query:{q:'Record 99999',sort:'oldest'},path:'/records'},options);assert.equal(result.table.total,1);assert.equal(result.rows[0].id,99999);
  result=queryTable({query:{q:'no matches',page:'9999',sort:'DROP TABLE'},path:'/records'},options);assert.equal(result.rows.length,0);assert.equal(result.table.page,1);
  console.log('PASS SQL pagination, size choices, stable sorting, search, empty state and authorization scope at 100,000 records');
  const small=queryTable({query:{},path:'/records'},{...options,conditions:['scope=?','id<=?'],params:[1,41],allowClient:true});
  assert.equal(small.table.client,true);assert.equal(small.rows.length,21);assert.equal(small.table.size,10);
  assert.equal(queryTable({query:{q:'Record'},path:'/records'},{...options,allowClient:true}).table.client,false);
  console.log('PASS bounded small-table payload for client pagination; filtered and large datasets use SQL');
  db.exec('CREATE TABLE projects(id_project INTEGER PRIMARY KEY, operator_name TEXT, contract TEXT); CREATE TABLE assets_list(id INTEGER PRIMARY KEY,id_project INTEGER,status TEXT); CREATE TABLE wellinfo(id_wellinfo INTEGER PRIMARY KEY,id_project INTEGER,urut TEXT,curdate TEXT,wellname TEXT,validation_status TEXT); INSERT INTO projects VALUES(1,\'Fixture\',\'F\')');
  const {dashboard}=await import('../src/controllers/dashboard.controller.js');
  for(const count of [0,10,100,1000,100000]) {
    db.exec('DELETE FROM wellinfo');
    db.prepare("INSERT INTO wellinfo SELECT id,1,CAST(id AS TEXT),'2026-10-26',name,CASE WHEN id%4=0 THEN 'UNKNOWN' WHEN id%4=1 THEN 'VALIDATED' WHEN id%4=2 THEN 'PENDING' ELSE NULL END FROM v2_records WHERE id<=?").run(count);
    let view;
    dashboard({user:{level:'MASTER'},query:{},path:'/dashboard'},{render:(_name,values)=>{view=values;}},error=>{throw error;});
    assert.equal(view.stats.reports,count);assert.equal(view.statuses.reduce((sum,row)=>sum+row.total,0),count);assert.ok(view.recent.length<=5);
    if(count) {assert.ok(view.statuses.some(row=>row.status==='UNKNOWN'));assert.ok(view.statuses.some(row=>row.status==='DRAFT'));}
    dashboard({user:{level:'Operator',id_project:999},query:{},path:'/dashboard'},{render:(_name,values)=>{view=values;}},error=>{throw error;});
    assert.equal(view.stats.reports,0);assert.equal(view.recent.length,0);
  }
  console.log('PASS dashboard SQL status aggregation for 0, 10, 100, 1,000 and 100,000 reports; unknown, draft and role scope');
} finally {db.close();fs.rmSync(temporary,{recursive:true,force:true});}
