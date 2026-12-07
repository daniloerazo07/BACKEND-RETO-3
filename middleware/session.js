import { env } from '../config/env.js';
import { findUser, userDto } from '../models/users.js';
import { getSession, revokeSession } from '../services/auth.js';
import { fail } from '../utils/http.js';

export const cookieName = env.production ? '__Host-violetta' : 'violetta_sid';
export const cookieOptions = { httpOnly: true, secure: env.production, sameSite: env.production ? 'none' : 'lax', partitioned: env.production, path: '/' };
export function sessionToken(req) {
  const header = req.get('authorization');
  if (header) {
    const match = /^Bearer\s+(\S+)$/.exec(header.trim());
    return match?.[1];
  }
  return (req.get('cookie') ?? '').split(/;\s*/).find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}

export async function authenticated(req, _res, next) {
  const token = sessionToken(req);
  const session = await getSession(token);
  if (!session) fail(401, 'Inicia sesión para continuar.');
  const record = await findUser(session.userId);
  if (record?.estado !== 'ACTIVO') {
    await revokeSession(token);
    fail(401, 'Tu sesión ya no está activa.');
  }
  req.user = userDto(record);
  next();
}

export const allow = (...roles) => (req, _res, next) => {
  if (!roles.some(role => req.user.roles.includes(role))) {
    fail(403, 'Tu cuenta no tiene permiso para esta operación.');
  }
  next();
};
