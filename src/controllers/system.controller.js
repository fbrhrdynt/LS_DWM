import { systemDiagnostics } from '../services/system-diagnostics.service.js';
import { repairSafeIntegrityIssues } from '../services/integrity.service.js';
import { testWebDav } from '../services/webdav.service.js';
import { backupStatus, createOperationsBackup, retryRemoteBackup, getBackup, emailVerified, newEmailChallenge, confirmEmailChallenge } from '../services/operations.service.js';
import { sendAdminOperationalEmail } from '../services/mail.service.js';
import { recordAudit } from '../services/audit.service.js';
import { get } from '../config/db.js';

function clean(v,max=400){return String(v??'').trim().slice(0,max);}
function notice(res, message) { return res.redirect('/settings/system?notice=' + encodeURIComponent(message)); }
function audit(req, action, ok) { recordAudit({ userId: req.user.id_user, action, method: req.method, path: req.path, statusCode: ok ? 200 : 400, ipAddress: req.ip, metadata: { result: ok ? 'success' : 'failure' } }); }
export function systemPage(req,res,next){try{
  const latest = get("SELECT action,created_at FROM audit_logs WHERE action IN ('smtp.test.success','smtp.test.failure') ORDER BY id DESC LIMIT 1");
  res.render('settings/system',{title:'Admin Operations',diagnostics:systemDiagnostics(),operations:backupStatus(),emailVerified:emailVerified(req.user),latestEmail:latest,notice:clean(req.query.notice)});
}catch(e){next(e);}}
export function repairIntegrity(req,res,next){try{const result=repairSafeIntegrityIssues({apply:true});notice(res, `Safe integrity repair applied: ${result.actions.length} action(s).`);}catch(e){next(e);}}
export async function webdavTest(req,res,next){try{const result=await testWebDav();notice(res,result.message);}catch(e){next(e);}}
export async function smtpVerify(req,res) {
  try { const code = newEmailChallenge(req.user); await sendAdminOperationalEmail({ to: req.user.email, verificationCode: code }); audit(req,'smtp.verification.sent',true); notice(res,'Verification message accepted by the mail server. Enter the code sent to your account email.'); }
  catch { audit(req,'smtp.verification.failure',false); notice(res,'Email verification could not be sent. Check that your account email and the server email service are configured, or contact the server administrator.'); }
}
export function smtpConfirm(req,res) {
  const ok = confirmEmailChallenge(req.user, clean(req.body.code, 10)); audit(req,'smtp.verification.' + (ok ? 'success' : 'failure'),ok);
  notice(res, ok ? 'Your current account email is verified. You can now send an SMTP test.' : 'The code is invalid or expired. Request a new verification email.');
}
export async function smtpTest(req,res) {
  if (!emailVerified(req.user)) { audit(req,'smtp.test.failure',false); return notice(res,'Verify your current account email before sending a test message.'); }
  try { await sendAdminOperationalEmail({ to: req.user.email }); audit(req,'smtp.test.success',true); notice(res,'SMTP test accepted by the mail server. Check your inbox; final delivery cannot be confirmed by this test.'); }
  catch { audit(req,'smtp.test.failure',false); notice(res,'SMTP test failed. Check the email service configuration with the server administrator. No delivery was confirmed.'); }
}
export async function createBackup(req,res) {
  try { const result = await createOperationsBackup(req.user.id_user); audit(req,'backup.create.success',true); if(req.accepts(['html','json'])==='json')return res.json(result); notice(res,`Local backup verified. Remote: ${result.remoteStatus}.`); }
  catch(error) { audit(req,'backup.create.failure',false); if(req.accepts(['html','json'])==='json')return res.status(400).json({error:error.message}); notice(res,error.message); }
}
export function backupHistoryApi(req,res) { res.json(backupStatus(req.query.page)); }
export async function retryBackup(req,res) {
  try { const result=await retryRemoteBackup(req.params.id); audit(req,'backup.remote.retry',result.remoteStatus==='uploaded'); res.json(result); }
  catch { res.status(400).json({error:'Backup unavailable, failed integrity verification, or another backup operation is running.'}); }
}
export function downloadBackup(req,res) {
  try { const {record,archive}=getBackup(req.params.id); if(record.status!=='success')return res.sendStatus(404); res.set('Cache-Control','no-store'); res.download(archive,record.file); }
  catch { res.sendStatus(404); }
}
