import { prisma } from '../config/prisma.js';

export const recipeInclude = { productoComponenteList: { include: {
  componente: { select: { id: true, nombre: true, unidad: true, estado: true } }
}, orderBy: { componenteId: 'asc' } } };

export function listProducts(where, { skip, take }, db = prisma) {
  return Promise.all([
    db.producto.findMany({ where, skip, take, include: recipeInclude, orderBy: [{ fechaCreacion: 'asc' }, { id: 'asc' }] }),
    db.producto.count({ where })
  ]);
}
export const findProduct = (id, db = prisma) => db.producto.findUnique({ where: { id }, include: recipeInclude });
export const nextProductCode = async db => {
  await db.$queryRaw`
    WITH lock_guard AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(hashtext('violetta-product-code-sequence')::bigint)
    )
    SELECT 1 AS locked FROM lock_guard`;
  const products = await db.producto.findMany({ where: { id: { startsWith: 'PRD' } }, select: { id: true } });
  const highest = products.reduce((max, row) => {
    const match = /^PRD(\d+)$/.exec(row.id);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  const id = 'PRD' + String(highest + 1).padStart(3, '0');
  return id.length <= 10 ? id : null;
};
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
