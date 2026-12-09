import { inventorySnapshot } from '../models/inventory.js';
import { recipeInclude } from '../models/products.js';

export function buildableCount(recipe, stock) {
  if (!recipe.length || recipe.some(line => line.componente.estado !== 'A')) return 0;
  return Math.min(99999, ...recipe.map(line => stock.get(line.componenteId)?.disponible.div(line.cantidad).floor().toNumber() ?? 0));
}

export async function stockForProducts(db, products) {
  const ids = [...new Set(products.flatMap(product => product.productoComponenteList.map(line => line.componenteId)))];
  return (await inventorySnapshot(db, ids)).components;
}

export async function deactivateUnavailable(db, componentIds, productId) {
  const where = { estado: 'A', id: productId };
  if (componentIds) where.productoComponenteList = { some: { componenteId: { in: componentIds } } };
  const products = await db.producto.findMany({ where, include: recipeInclude });
  const stock = await stockForProducts(db, products);
  const ids = products.filter(product => !buildableCount(product.productoComponenteList, stock)).map(product => product.id);
  if (ids.length) {
    await db.producto.updateMany({ where: { id: { in: ids }, estado: 'A' }, data: { estado: 'I', inactivoPorStock: true } });
  }
}
