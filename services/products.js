import { catalogMetadata, setOccasions } from './options.js';
import * as products from '../models/products.js';
import { findComponents, inventorySnapshot } from '../models/inventory.js';
import { transaction } from '../models/transaction.js';
import { amount, checkedMoney, money, sum } from '../utils/domain.js';
import { fail, pageResponse } from '../utils/http.js';
import { buildableCount, deactivateUnavailable, stockForProducts } from './product-stock.js';

const insufficientStock = 'No se puede activar el arreglo porque no hay insumos suficientes para fabricar al menos uno.';

export function productDto({ productoComponenteList: recipe, ...product }, stock, metadata, internal = false) {
  const original = metadata.productos[product.id];
  const { id, nombre, descripcion, imagen, precio } = product;
  const dto = {
    id, nombre, descripcion, precio: amount(precio), imagen,
    categorias: original?.categorias ?? [],
    alt: original?.imagen === imagen ? original.alt : 'Arreglo floral ' + nombre,
    detalle: original?.detalle ?? recipe.map(row => row.componente.nombre).slice(0, 2).join(' · '),
    crop: original?.imagen === imagen ? original.crop : '',
    cantidadFabricable: internal || product.estado === 'A' ? buildableCount(recipe, stock) : 0
  };
  if (internal) {
    dto.estado = product.estado;
    dto.receta = recipe.map(row => ({ componenteId: row.componenteId, cantidad: row.cantidad.toNumber() }));
  }
  return dto;
}

export async function catalog(page, query, internal = false) {
  if (query !== undefined && (typeof query !== 'string' || query.length > 100)) fail(400, 'La búsqueda supera los 100 caracteres.');
  const where = {
    ...(internal ? {} : { estado: 'A' }),
    ...(query?.trim() ? { nombre: { contains: query.trim(), mode: 'insensitive' } } : {})
  };
  return transaction(async db => {
    await deactivateUnavailable(db);
    const [rows, total] = await products.listProducts(where, page, db);
    const stock = await stockForProducts(db, rows);
    const metadata = await catalogMetadata(db);
    return pageResponse(rows.map(row => productDto(row, stock, metadata, internal)), total, page);
  });
}

export async function publicProduct(id) {
  const product = await transaction(async db => {
    await deactivateUnavailable(db, undefined, id);
    const row = await products.findProduct(id, db);
    if (row?.estado !== 'A') return null;
    return productDto(row, await stockForProducts(db, [row]), await catalogMetadata(db));
  });
  if (!product) fail(404, 'El arreglo no está disponible.');
  return product;
}

async function validateRecipe(db, recipe) {
  const ids = recipe.map(row => row.componenteId);
  if (new Set(ids).size !== ids.length) fail(400, 'Usa una sola línea por componente.');
  const components = await findComponents(db, ids);
  const { components: balances } = await inventorySnapshot(db, ids);
  const byId = new Map(components.map(row => [row.id, row]));
  for (const row of recipe) {
    const component = byId.get(row.componenteId);
    if (component?.estado !== 'A') fail(409, 'Selecciona componentes activos.');
    if (component.unidad !== 'METRO' && !Number.isInteger(row.cantidad)) {
      fail(400, 'Usa cantidades enteras para tallos, unidades y paquetes.');
    }
    const available = balances.get(row.componenteId)?.disponible ?? money();
    if (money(row.cantidad).gt(available)) {
      fail(409, `Solo hay ${available.toString()} ${component.unidad.toLowerCase()} disponibles de ${component.nombre}.`);
    }
  }
}

async function calculatedPrice(db, recipe) {
  const componentIds = recipe.map(row => row.componenteId);
  const purchases = await db.detalleCompra.findMany({
    where: { componenteId: { in: componentIds }, compra: { estado: 'REGISTRADA' } },
    select: { componenteId: true, precioUnitario: true, compra: { select: { id: true, fecha: true, fechaRegistro: true } } }
  });
  const latest = new Map();
  for (const row of purchases) {
    const previous = latest.get(row.componenteId);
    const newer = !previous || row.compra.fecha > previous.compra.fecha
      || (row.compra.fecha.valueOf() === previous.compra.fecha.valueOf()
        && (row.compra.fechaRegistro > previous.compra.fechaRegistro
          || (row.compra.fechaRegistro.valueOf() === previous.compra.fechaRegistro.valueOf()
            && row.compra.id > previous.compra.id)));
    if (newer) latest.set(row.componenteId, row);
  }
  const missing = componentIds.find(id => !latest.has(id));
  if (missing) fail(409, 'Registra una compra vigente para calcular el precio del componente ' + missing + '.');
  const cost = sum(recipe.map(line => money(line.cantidad).times(latest.get(line.componenteId).precioUnitario)));
  return checkedMoney(cost.times('1.50'));
}

export function create({ receta, categorias, ...data }) {
  return transaction(async db => {
    const id = await products.nextProductCode(db);
    if (!id) fail(409, 'Se alcanzó el máximo de códigos de arreglos disponibles.');
    await validateRecipe(db, receta);
    const precio = await calculatedPrice(db, receta);
    const row = await products.createProduct(db, { ...data, id, precio }, receta);
    if (categorias?.length) await setOccasions(db, row.id, categorias);
    return productDto(row, await stockForProducts(db, [row]), await catalogMetadata(db), true);
  }, 'ReadCommitted');
}

export function edit(id, { categorias, ...data }) {
  return transaction(async db => {
    const previous = await products.findProduct(id, db);
    if (!previous) fail(404, 'El arreglo no existe.');
    const stock = await stockForProducts(db, [previous]);
    const available = buildableCount(previous.productoComponenteList, stock);
    if (data.estado === 'A' && !available) fail(409, insufficientStock);
    const stockStatus = previous.estado === 'A' && !available ? { estado: 'I', inactivoPorStock: true } : {};
    const row = await products.updateProduct(db, id, {
      ...data, ...(data.estado ? { inactivoPorStock: false } : stockStatus)
    });
    if (categorias) await setOccasions(db, id, categorias);
    return productDto(row, stock, await catalogMetadata(db), true);
  });
}

export function recipe(id, lines) {
  return transaction(async db => {
    const used = await products.orderLinesForProduct(db, id);
    if (used.some(row => !['ENTREGADO', 'CANCELADO'].includes(row.pedido.historialEstadoPedidoList[0]?.estado))) {
      fail(409, 'El arreglo forma parte de pedidos abiertos.');
    }
    await validateRecipe(db, lines);
    const precio = await calculatedPrice(db, lines);
    const row = await products.replaceRecipe(db, id, lines, precio);
    return productDto(row, await stockForProducts(db, [row]), await catalogMetadata(db), true);
  });
}

export function restockOffers() {
  return transaction(async db => {
    await deactivateUnavailable(db);
    const rows = await db.producto.findMany({ where: { estado: 'I', inactivoPorStock: true },
      include: products.recipeInclude, orderBy: { nombre: 'asc' } });
    const stock = await stockForProducts(db, rows);
    return rows.map(({ id, nombre, productoComponenteList }) => ({
      id, nombre, cantidadFabricable: buildableCount(productoComponenteList, stock)
    })).filter(row => row.cantidadFabricable > 0);
  });
}

export function decideRestock(id, aceptar) {
  return transaction(async db => {
    const product = await products.findProduct(id, db);
    if (!product) fail(404, 'El arreglo no existe.');
    if (!product.inactivoPorStock) {
      if (!aceptar || product.estado === 'A') return;
      fail(409, 'La alerta ya fue resuelta. Puedes gestionar el estado en Arreglos.');
    }
    if (aceptar && !buildableCount(product.productoComponenteList, await stockForProducts(db, [product]))) {
      fail(409, insufficientStock);
    }
    await products.updateProduct(db, id, { estado: aceptar ? 'A' : 'I', inactivoPorStock: false });
  });
}
