import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { sha256File } from './backup-utils.js';

const destination = 'Febro Files / Backups / MudAxis';
export function remoteConfigured() { return (process.env.MUDAXIS_FILES_SERVICE_TOKEN || '').length >= 48; }
export { destination as remoteDestination };
export async function uploadRemoteBackup(record, archive, save) {
  record.remoteDestination = destination;
  if (!remoteConfigured()) { record.remoteStatus = 'unavailable'; record.remoteError = 'Dedicated service identity is not configured.'; save(); return record; }
  if (record.status !== 'success' || !fs.existsSync(archive) || sha256File(archive) !== record.sha256) throw new Error('Local archive integrity failed. Remote upload stopped.');
  record.remoteStatus = 'pending'; record.remoteError = null; save();
  const base = 'https://files.febro.id/api/integrations/v1/backups';
  const headers = { Authorization: `Bearer ${process.env.MUDAXIS_FILES_SERVICE_TOKEN}` };
  async function request(url, options = {}) {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(120000), ...options, headers: { ...headers, ...options.headers } });
    if (!response.ok) { await response.body?.cancel(); throw Object.assign(new Error('Remote request failed'), { status: response.status }); }
    return response.json();
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      record.remoteAttempts = (record.remoteAttempts || 0) + 1; save();
      const url = `${base}?name=${encodeURIComponent(record.file)}`;
      let result;
      try { result = await request(url); } catch (error) { if (error.status !== 404) throw error; }
      if (!result) result = await request(url, { method: 'POST', body: fs.createReadStream(archive), duplex: 'half', headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(record.bytes), 'X-Content-SHA256': record.sha256 } });
      const checked = (await request(`${base}/${encodeURIComponent(result.item.id)}`)).item;
      if (!checked.verified || checked.sha256 !== record.sha256 || checked.size !== record.bytes || checked.name !== record.file) throw Object.assign(new Error('Remote integrity mismatch'), { status: 422 });
      Object.assign(record, { remoteStatus: 'uploaded', remoteId: checked.id, remoteVerifiedAt: new Date().toISOString(), remoteIntegrity: 'Stored bytes verified with SHA-256', remoteError: null });
      save(); return record;
    } catch (error) {
      const messages = { 401: 'Remote authentication failed.', 403: 'Remote service identity is disabled or unauthorized.', 413: 'Remote upload size or storage quota exceeded.', 507: 'Remote storage has insufficient space.', 409: 'Remote backup name conflict.', 422: 'Remote checksum verification failed.' };
      record.remoteError = messages[error.status] || 'Remote service interrupted, timed out or unavailable. Local backup is preserved.';
      if ([400,401,403,409,413,415,422,507].includes(error.status) || attempt === 2) { record.remoteStatus = 'failed'; save(); return record; }
      save(); await delay(1000 * 2 ** attempt);
    }
  }
}
