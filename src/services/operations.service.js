import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Writable } from 'node:stream';
import { backup, DatabaseSync } from 'node:sqlite';
import archiver from 'archiver';
import { db, get, run } from '../config/db.js';
import { buildManifest, verifyBackupDirectory, sha256File, walkFiles } from './backup-utils.js';
import { uploadRemoteBackup, remoteConfigured, remoteDestination } from './remote-backup.service.js';

const root = process.cwd();
export const operationsBackupRoot = path.join(root, 'backups', 'mudaxis-operations');
let backupRunning = false;
function privateRoot() { fs.mkdirSync(operationsBackupRoot, { recursive: true, mode: 0o700 }); fs.chmodSync(operationsBackupRoot, 0o700); }
export function backupHistory() {
  if (!fs.existsSync(operationsBackupRoot)) return [];
  return fs.readdirSync(operationsBackupRoot).filter(n => /^backup-.*\.json$/.test(n)).sort().reverse().map(n => { try { return JSON.parse(fs.readFileSync(path.join(operationsBackupRoot, n), 'utf8')); } catch { return null; } }).filter(Boolean);
}
export function backupStatus(page = 1) { const history=backupHistory(); const pages=Math.max(1,Math.ceil(history.length/10)); page=Math.min(pages,Math.max(1,parseInt(page,10)||1)); return { running: backupRunning, history: history.slice((page-1)*10,page*10), total:history.length,page,pages, destination: 'Private encrypted local storage', remote: remoteConfigured() ? remoteDestination : 'Unavailable: dedicated service identity is not configured.' }; }
function saveRecord(record) { const target=path.join(operationsBackupRoot, `${record.id}.json`); const tmp=`${target}.tmp`; fs.writeFileSync(tmp,JSON.stringify(record,null,2),{mode:0o600}); fs.renameSync(tmp,target); }
export function getBackup(id) {
  if(!/^backup-[\dTZ-]+-[a-f0-9]{6}$/.test(id))throw new Error('Backup not found.');
  const record=JSON.parse(fs.readFileSync(path.join(operationsBackupRoot,`${id}.json`),'utf8'));
  if(record.id!==id||record.file!==`${id}.zip.enc`)throw new Error('Backup not available.');
  return {record,archive:path.join(operationsBackupRoot,record.file)};
}
export async function retryRemoteBackup(id) { const {record,archive}=getBackup(id); return withBackupLock(()=>uploadRemoteBackup(record,archive,()=>saveRecord(record))); }
async function withBackupLock(work) {
  privateRoot(); const lock=path.join(operationsBackupRoot,'.backup-lock');
  try { fs.mkdirSync(lock,{mode:0o700}); } catch { throw new Error('A backup operation is already in progress.'); }
  try { return await work(); } finally { fs.rmdirSync(lock); }
}
function uploadFingerprint(directory) {
  return JSON.stringify(walkFiles(directory).sort().map(file => ({ path: path.relative(directory, file), bytes: fs.statSync(file).size, sha256: sha256File(file) })));
}
function encryptionKey() {
  const keyPath = path.join(root, 'storage', '.mudaxis-backup.key');
  try { fs.writeFileSync(keyPath, crypto.randomBytes(32), { mode: 0o600, flag: 'wx' }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  fs.chmodSync(keyPath, 0o600);
  const key = fs.readFileSync(keyPath);
  if (key.length !== 32) throw new Error('Backup encryption key is invalid.');
  return key;
}
export async function createOperationsBackup(userId) {
  return withBackupLock(()=>createLockedBackup(userId));
}
async function createLockedBackup(userId) {
  if (backupRunning) throw new Error('A backup is already in progress.');
  backupRunning = true;
  const id = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
  const staging = path.join(operationsBackupRoot, `.${id}`);
  const archive = path.join(operationsBackupRoot, `${id}.zip.enc`);
  const record = { id, startedAt: new Date().toISOString(), userId, status: 'running', remoteStatus: 'unavailable', destination: 'Private local storage' };
  const save = () => saveRecord(record);
  try {
    privateRoot();
    save();
    fs.mkdirSync(path.join(staging, 'data'), { recursive: true, mode: 0o700 });
    const uploads = path.join(root, 'storage', 'uploads');
    const originalUploads = uploadFingerprint(uploads);
    await backup(db, path.join(staging, 'data', 'dwm.sqlite'));
    const snapshot = new DatabaseSync(path.join(staging, 'data', 'dwm.sqlite'), { readOnly: true });
    try { if (snapshot.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('Database integrity verification failed.'); } finally { snapshot.close(); }
    for (const item of ['src', 'views', 'public', 'scripts', 'deploy', 'storage/uploads', 'package.json', 'package-lock.json', 'ecosystem.config.cjs']) {
      const source = path.join(root, item);
      if (fs.existsSync(source)) { fs.mkdirSync(path.dirname(path.join(staging, item)), { recursive: true }); fs.cpSync(source, path.join(staging, item), { recursive: true, dereference: false, filter: p => !fs.lstatSync(p).isSymbolicLink() }); }
    }
    if (originalUploads !== uploadFingerprint(uploads) || originalUploads !== uploadFingerprint(path.join(staging, 'storage', 'uploads'))) {
      throw Object.assign(new Error('Uploaded files changed during the backup. Retry when uploads are idle.'), { code: 'UPLOADS_CHANGED' });
    }
    fs.writeFileSync(path.join(staging, 'manifest.json'), JSON.stringify(buildManifest(staging, { app: 'MudAxis', created_at: record.startedAt, env_included: false }), null, 2));
    const verified = verifyBackupDirectory(staging);
    if (!verified.ok) throw new Error('Backup manifest verification failed.');
    const key = encryptionKey(), iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const zip = archiver('zip', { zlib: { level: 6 } });
    const plainHash = crypto.createHash('sha256');
    zip.on('data', chunk => plainHash.update(chunk));
    const output = fs.createWriteStream(archive, { mode: 0o600 });
    output.write(Buffer.concat([Buffer.from('MUDAXIS1'), iv]));
    const finished = pipeline(zip, cipher, output);
    zip.directory(staging, false);
    await zip.finalize(); await finished;
    fs.appendFileSync(archive, cipher.getAuthTag());
    const stat = fs.statSync(archive);
    const tag = Buffer.alloc(16), fd = fs.openSync(archive, 'r');
    try { fs.readSync(fd, tag, 0, 16, stat.size - 16); } finally { fs.closeSync(fd); }
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv); decipher.setAuthTag(tag);
    const recoveredHash = crypto.createHash('sha256');
    await pipeline(fs.createReadStream(archive, { start: 20, end: stat.size - 17 }), decipher, new Writable({ write(chunk, enc, done) { recoveredHash.update(chunk); done(); } }));
    if (plainHash.digest('hex') !== recoveredHash.digest('hex')) throw new Error('Encrypted archive verification failed.');
    Object.assign(record, { status: 'success', completedAt: new Date().toISOString(), file: path.basename(archive), bytes: stat.size, sha256: sha256File(archive), fileCount: verified.manifest.files.length, integrity: 'Manifest, SQLite and encryption round-trip verified' });
    save(); await uploadRemoteBackup(record, archive, save); return record;
  } catch (error) {
    Object.assign(record, { status: 'failed', completedAt: new Date().toISOString(), error: error.code === 'UPLOADS_CHANGED' ? 'Uploaded files changed during the backup. Retry when uploads are idle.' : 'Backup could not be completed. Contact the system administrator to inspect server logs.' });
    try { save(); } catch (saveError) { console.error('Backup failure metadata could not be written:', saveError.message); }
    console.error('Operations backup failed:', error.message); throw new Error(record.error);
  } finally { fs.rmSync(staging, { recursive: true, force: true }); backupRunning = false; }
}

function ensureVerificationTable() {
  db.exec(`CREATE TABLE IF NOT EXISTS smtp_email_verifications (user_id INTEGER PRIMARY KEY, email TEXT NOT NULL, code_hash TEXT, expires_at INTEGER, verified_at TEXT)`);
}
export function emailVerified(user) { ensureVerificationTable(); return Boolean(get('SELECT verified_at FROM smtp_email_verifications WHERE user_id = ? AND email = ? AND verified_at IS NOT NULL', [user.id_user, user.email])); }
export function newEmailChallenge(user) {
  ensureVerificationTable();
  const code = String(crypto.randomInt(100000, 1000000));
  run('INSERT INTO smtp_email_verifications(user_id,email,code_hash,expires_at,verified_at) VALUES(?,?,?,?,NULL) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,code_hash=excluded.code_hash,expires_at=excluded.expires_at,verified_at=NULL', [user.id_user, user.email, crypto.createHash('sha256').update(code).digest('hex'), Date.now() + 15 * 60000]);
  return code;
}
export function confirmEmailChallenge(user, code) {
  ensureVerificationTable();
  const digest = crypto.createHash('sha256').update(String(code)).digest('hex');
  return Number(run("UPDATE smtp_email_verifications SET verified_at=datetime('now'),code_hash=NULL,expires_at=NULL WHERE user_id=? AND email=? AND code_hash=? AND expires_at>?", [user.id_user, user.email, digest, Date.now()]).changes) === 1;
}
