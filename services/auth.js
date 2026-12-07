import { randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { readDocument, updateDocument } from '../models/documents.js';
import { createUser, findCredentials, userDto } from '../models/users.js';
import { fail } from '../utils/http.js';

const dummyHash = bcrypt.hash(randomBytes(32).toString('base64url'), 12);
const jwtIssuer = 'violetta-api';
const jwtAudience = 'violetta-frontend';

function verifyToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return undefined;
  try {
    const payload = jwt.verify(token, env.jwtSecret, {
      algorithms: ['HS256'],
      issuer: jwtIssuer,
      audience: jwtAudience
    });
    if (typeof payload !== 'object' || !payload?.sub || !payload?.jti) return undefined;
    return payload;
  } catch {
    return undefined;
  }
}

export async function openSession(user, previous) {
  const jti = randomUUID();
  const lifetime = env.jwtExpiresSeconds * 1000;
  const token = jwt.sign(
    { sub: user.id, roles: user.roles, rol: user.rol, jti },
    env.jwtSecret,
    { algorithm: 'HS256', expiresIn: env.jwtExpiresSeconds, issuer: jwtIssuer, audience: jwtAudience }
  );
  if (previous) await revokeSession(previous);
  return { token, lifetime };
}

export async function getSession(token) {
  const payload = verifyToken(token);
  if (!payload) return undefined;
  const revoked = await readDocument('sesiones_revocadas');
  if (revoked?.[payload.jti] > Date.now()) return undefined;
  return { userId: payload.sub, roles: payload.roles, jti: payload.jti, exp: payload.exp };
}

export async function revokeSession(token) {
  const payload = verifyToken(token);
  if (!payload) return;
  const now = Date.now();
  const expiresAt = (payload.exp ?? Math.floor(now / 1000) + env.jwtExpiresSeconds) * 1000;
  await updateDocument('sesiones_revocadas', {}, revoked => {
    for (const [key, exp] of Object.entries(revoked)) {
      if (exp <= now) delete revoked[key];
    }
    revoked[payload.jti] = expiresAt;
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
