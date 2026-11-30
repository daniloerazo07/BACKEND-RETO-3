import { prisma } from '../config/prisma.js';
import { recipeInclude } from './products.js';

const key = (usuarioId, productoId) => ({ usuarioId_productoId: { usuarioId, productoId } });
export const lines = (usuarioId, db = prisma) => db.detalleCarrito.findMany({
  where: { usuarioId }, include: { producto: { include: recipeInclude } },
  orderBy: [{ fechaAgregado: 'asc' }, { productoId: 'asc' }]
});
export const findLine = (db, usuarioId, productoId) => db.detalleCarrito.findUnique({ where: key(usuarioId, productoId) });
export const storeLine = (db, usuarioId, productoId, cantidad) => db.detalleCarrito.upsert({
  where: key(usuarioId, productoId), create: { usuarioId, productoId, cantidad },
  update: { cantidad, fechaActualizacion: new Date() }
});
export const remove = (db, usuarioId, productoId) => db.detalleCarrito.deleteMany({
  where: { usuarioId, ...(productoId ? { productoId } : {}) }
});
