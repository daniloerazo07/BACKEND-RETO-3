import { prisma } from '../config/prisma.js';
import { userSelect } from './users.js';

export const roleList = () => prisma.rol.findMany({ orderBy: { id: 'asc' } });
export const listUsers = (where, { skip, take }) => Promise.all([
  prisma.usuario.findMany({ where, skip, take, orderBy: [{ fechaRegistro: 'desc' }, { id: 'asc' }], select: userSelect }),
  prisma.usuario.count({ where })
]);
export const findUser = (db, id) => db.usuario.findUnique({ where: { id }, select: userSelect });
export const setState = (db, id, estado) => db.usuario.update({ where: { id }, select: userSelect, data: { estado } });

export const otherAdmins = (db, id) => db.usuario.count({
  where: { id: { not: id }, estado: 'ACTIVO', usuarioRolList: { some: { rolId: 'ADM', estado: 'A', rol: { estado: 'A' } } } }
});
export const disableAssignments = (db, usuarioId, roles) => db.usuarioRol.updateMany({
  where: { usuarioId, rolId: { notIn: roles } }, data: { estado: 'I' }
});
export const enableAssignment = (db, usuarioId, rolId) => db.usuarioRol.upsert({
  where: { usuarioId_rolId: { usuarioId, rolId } }, create: { usuarioId, rolId }, update: { estado: 'A' }
});
