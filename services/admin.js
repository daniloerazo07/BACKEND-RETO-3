import bcrypt from 'bcryptjs';
import * as admin from '../models/admin.js';
import { createUser, userDto } from '../models/users.js';
import { transaction } from '../models/transaction.js';
import { fail, pageResponse } from '../utils/http.js';

export async function users(page, text) {
  if (text !== undefined && (typeof text !== 'string' || text.length > 150)) fail(400, 'Búsqueda inválida.');
  const where = text?.trim() ? { OR: [
    { correo: { contains: text.trim(), mode: 'insensitive' } },
    { nombre: { contains: text.trim(), mode: 'insensitive' } },
    { apellido: { contains: text.trim(), mode: 'insensitive' } }
  ] } : {};
  const [rows, total] = await admin.listUsers(where, page);
  return pageResponse(rows.map(userDto), total, page);
}

export async function create({ roles, ...input }) {
  return userDto(await createUser(input, await bcrypt.hash(input.password, 12), roles));
}

async function protectLastAdmin(db, record, removing) {
  if (removing && record.estado === 'ACTIVO' && record.usuarioRolList.some(role => role.rolId === 'ADM')
    && !await admin.otherAdmins(db, record.id)) {
    fail(409, 'Debe quedar al menos un administrador activo.');
  }
}

export const state = (id, estado) => transaction(async db => {
  const record = await admin.findUser(db, id);
  if (!record) fail(404, 'La cuenta no existe.');
  await protectLastAdmin(db, record, estado !== 'ACTIVO');
  return userDto(await admin.setState(db, id, estado));
});

export const roles = (id, roles) => transaction(async db => {
  const record = await admin.findUser(db, id);
  if (!record) fail(404, 'La cuenta no existe.');
  await protectLastAdmin(db, record, !roles.includes('ADM'));
  await admin.disableAssignments(db, id, roles);
  for (const role of roles) await admin.enableAssignment(db, id, role);
  return userDto(await admin.findUser(db, id));
});
