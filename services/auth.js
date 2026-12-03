import { createHash, randomBytes } from 'node:crypto';
import { readDocument, updateDocument } from '../models/documents.js';
import bcrypt from 'bcryptjs';
import { createUser, findCredentials, userDto } from '../models/users.js';
import { fail } from '../utils/http.js';

const lifetime = 365 * 24 * 60 * 60 * 1000;
const dummyHash = bcrypt.hash(randomBytes(32).toString('base64url'), 12);
const digest = token => createHash('sha256').update(token).digest('hex');
const valid = token => typeof token === 'string' && /^[\w-]{43}$/.test(token);

export async function openSession(userId, previous) {
  const token = randomBytes(32).toString('base64url');
  const now = Date.now();
  await updateDocument('sesiones', {}, sessions => {
    for (const [key, session] of Object.entries(sessions)) {
      if (session.expires <= now) delete sessions[key];
    }
    if (valid(previous)) delete sessions[digest(previous)];
    sessions[digest(token)] = { userId, expires: now + lifetime };
    return true;
  });
  return { token, lifetime };
}

export async function getSession(token) {
  if (!valid(token)) return undefined;
  const sessions = await readDocument('sesiones');
  const session = sessions?.[digest(token)];
  return session?.expires > Date.now() ? session : undefined;
}

export async function revokeSession(token) {
  if (!valid(token)) return;
  await updateDocument('sesiones', {}, sessions => {
    const key = digest(token);
    if (!sessions[key]) return false;
    delete sessions[key];
    return true;
  });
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
