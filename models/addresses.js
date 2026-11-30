import { prisma } from '../config/prisma.js';

export const all = usuarioId => prisma.direccion.findMany({
  where: { usuarioId, estado: 'A' }, orderBy: [{ principal: 'desc' }, { id: 'asc' }]
});
export const active = (db, usuarioId, id) => db.direccion.findFirst({ where: { id, usuarioId, estado: 'A' } });
export const deselect = (db, usuarioId) => db.direccion.updateMany({
  where: { usuarioId, estado: 'A', principal: 'S' }, data: { principal: 'N' }
});
export const create = (db, usuarioId, data) => db.direccion.create({ data: { ...data, usuarioId } });
export const update = (db, id, data) => db.direccion.update({ where: { id }, data });
