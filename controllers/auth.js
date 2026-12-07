import { login, openSession, register, revokeSession } from '../services/auth.js';
import { cookieName, cookieOptions, sessionToken } from '../middleware/session.js';

async function sendSession(req, res, user, status) {
  const { token, lifetime } = await openSession(user, sessionToken(req));
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: lifetime });
  return res.status(status).json({ token, usuario: user, expiraEn: lifetime / 1000 });
}

export const signIn = async (req, res) => sendSession(req, res, await login(req.input), 200);
export const signUp = async (req, res) => sendSession(req, res, await register(req.input), 201);
export const me = (req, res) => res.json({ usuario: req.user });

export async function logout(req, res) {
  await revokeSession(sessionToken(req));
  res.clearCookie(cookieName, cookieOptions);
  res.sendStatus(204);
}
