import { prisma } from '../config/prisma.js';

export const recipeInclude = { productoComponenteList: { include: {
  componente: { select: { id: true, nombre: true, unidad: true, estado: true } }
}, orderBy: { componenteId: 'asc' } } };

export function listProducts(where, { skip, take }) {
  return Promise.all([
    prisma.producto.findMany({ where, skip, take, include: recipeInclude, orderBy: [{ fechaCreacion: 'asc' }, { id: 'asc' }] }),
    prisma.producto.count({ where })
  ]);
}
export const findProduct = (id, db = prisma) => db.producto.findUnique({ where: { id }, include: recipeInclude });
export const createProduct = (db, data, recipe) => db.producto.create({
  data: { ...data, productoComponenteList: { create: recipe } }, include: recipeInclude
});
export const updateProduct = (db, id, data) => db.producto.update({ where: { id }, data, include: recipeInclude });
export const replaceRecipe = (db, id, recipe, precio) => db.producto.update({
  where: { id }, data: { precio, productoComponenteList: { deleteMany: {}, create: recipe } }, include: recipeInclude
});

export function orderLinesForProduct(db, productoId) {
  return db.detallePedido.findMany({
    where: { productoId },
    select: { pedido: { select: { historialEstadoPedidoList: {
      orderBy: [{ fecha: 'desc' }, { id: 'desc' }], take: 1, select: { estado: true }
    } } } }
  });
}
