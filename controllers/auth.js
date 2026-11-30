import { login, openSession, register, revokeSession } from '../services/auth.js';
import { cookieName, cookieOptions, externalRequest, sessionToken } from '../middleware/session.js';

function sendSession(req, res, user, status) {
  revokeSession(sessionToken(req));
  const { token, lifetime } = openSession(user.id);
  if (externalRequest(req)) {
    return res.status(status).json({ usuario: user, token, tipo: 'Bearer', expiraEn: lifetime / 1000 });
  }
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: lifetime });
  return res.status(status).json({ usuario: user, expiraEn: lifetime / 1000 });
}

export const signIn = async (req, res) => sendSession(req, res, await login(req.input), 200);
export const signUp = async (req, res) => sendSession(req, res, await register(req.input), 201);
export const me = (req, res) => res.json({ usuario: req.user });

export function logout(req, res) {
  revokeSession(sessionToken(req));
  if (!externalRequest(req)) res.clearCookie(cookieName, cookieOptions);
  res.sendStatus(204);
}
