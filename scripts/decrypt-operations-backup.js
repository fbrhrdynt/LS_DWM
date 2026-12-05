import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';

const [archive, keyFile, destination] = process.argv.slice(2);
if (!archive || !keyFile || !destination) {
  console.error('Usage: node scripts/decrypt-operations-backup.js archive.zip.enc private-key destination.zip');
  process.exit(2);
}
const output = path.resolve(destination);
if (fs.existsSync(output)) throw new Error('Destination already exists. Choose a new file.');
const key = fs.readFileSync(keyFile);
if (key.length !== 32) throw new Error('Invalid encryption key.');
const stat = fs.statSync(archive), header = Buffer.alloc(20), tag = Buffer.alloc(16);
if (stat.size <= 36) throw new Error('Invalid encrypted archive.');
const fd = fs.openSync(archive, 'r');
try { fs.readSync(fd, header, 0, 20, 0); fs.readSync(fd, tag, 0, 16, stat.size - 16); } finally { fs.closeSync(fd); }
if (header.subarray(0, 8).toString() !== 'MUDAXIS1') throw new Error('Unknown backup format.');
const decipher = crypto.createDecipheriv('aes-256-gcm', key, header.subarray(8));
decipher.setAuthTag(tag);
const temporary = `${output}.${crypto.randomBytes(6).toString('hex')}.tmp`;
try {
  await pipeline(fs.createReadStream(archive, { start: 20, end: stat.size - 17 }), decipher, fs.createWriteStream(temporary, { mode: 0o600, flags: 'wx' }));
  fs.renameSync(temporary, output);
  console.log('Authenticated archive decrypted. Extract privately, verify the manifest, then follow the documented stopped-service restore procedure.');
} catch (error) { fs.rmSync(temporary, { force: true }); throw error; }
