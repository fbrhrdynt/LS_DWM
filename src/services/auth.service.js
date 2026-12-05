import bcrypt from 'bcryptjs';
import { get } from '../config/db.js';

const DUMMY_HASH = bcrypt.hashSync('dwm-timing-equalizer', 12);

export function normalizeLaravelBcrypt(hash) {
  if (typeof hash !== 'string') return hash;
  return hash.startsWith('$2y$') ? `$2b$${hash.slice(4)}` : hash;
}

export async function verifyPassword(password, storedHash) {
  if (!storedHash) return false;
  return bcrypt.compare(String(password || ''), normalizeLaravelBcrypt(storedHash));
}

export async function authenticate(kodeLogin, password) {
  const user = get(
    `SELECT id_user, employee_id, employee_name, email, kode_login, pass_login, level, id_project, status
     FROM xusers
     WHERE kode_login = ? AND status = 'Y'
     LIMIT 1`,
    [kodeLogin]
  );

  if (!user) {
    // Spend the same bcrypt time as a real check so response timing does not
    // reveal whether a username exists.
    await bcrypt.compare(String(password || ''), DUMMY_HASH);
    return null;
  }

  const valid = await verifyPassword(password, user.pass_login);
  if (!valid) return null;

  delete user.pass_login;
  return user;
}
