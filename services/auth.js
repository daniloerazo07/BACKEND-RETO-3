import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { createUser, findCredentials, userDto } from '../models/users.js';
import { fail } from '../utils/http.js';

const lifetime = 2 * 60 * 60 * 1000;
const maximumSessions = 5000;
const sessions = new Map();
const dummyHash = bcrypt.hash(randomBytes(32).toString('base64url'), 12);
const expires = setInterval(() => {
  for (const [key, session] of sessions) {
    if (session.expires <= Date.now()) sessions.delete(key);
  }
}, 60_000);
expires.unref();

const digest = token => createHash('sha256').update(token).digest('hex');

export function openSession(userId) {
  if (sessions.size >= maximumSessions) fail(503, 'Inténtalo nuevamente en unos minutos.');
  const token = randomBytes(32).toString('base64url');
  sessions.set(digest(token), { userId, expires: Date.now() + lifetime });
  return { token, lifetime };
}

export function getSession(token) {
  if (!token || !/^[\w-]{43}$/.test(token)) return undefined;
  const key = digest(token);
  const session = sessions.get(key);
  if (session?.expires <= Date.now()) {
    sessions.delete(key);
    return undefined;
  }
  return session;
}

export function revokeSession(token) {
  if (token) sessions.delete(digest(token));
}

export async function register(input) {
  return userDto(await createUser(input, await bcrypt.hash(input.password, 12)));
}

export async function login({ correo, password }) {
  const record = await findCredentials(correo);
  const match = await bcrypt.compare(password, record?.claveHash ?? await dummyHash);
  if (!match || record?.estado !== 'ACTIVO') fail(401, 'Correo o contraseña incorrectos.');
  const { claveHash, ...user } = record;
  return userDto(user);
}
