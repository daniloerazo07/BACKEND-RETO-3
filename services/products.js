import { catalogMetadata, setOccasions } from './options.js';
import * as products from '../models/products.js';
import { findComponents, inventorySnapshot } from '../models/inventory.js';
import { transaction } from '../models/transaction.js';
import { amount } from '../utils/domain.js';
import { fail, pageResponse } from '../utils/http.js';

export function productDto({ productoComponenteList: recipe, ...product }, stock, metadata, internal = false) {
  const original = metadata.productos[product.id];
  let available = 0;
  if (product.estado === 'A' && recipe.length && recipe.every(row => row.componente.estado === 'A')) {
    available = Math.min(99999, ...recipe.map(row => stock.get(row.componenteId)?.disponible.div(row.cantidad).floor().toNumber() ?? 0));
  }
  const { id, nombre, descripcion, imagen, precio } = product;
  const dto = {
    id, nombre, descripcion, precio: amount(precio), imagen,
    categorias: original?.categorias ?? [],
    alt: original?.imagen === imagen ? original.alt : 'Arreglo floral ' + nombre,
    detalle: original?.detalle ?? recipe.map(row => row.componente.nombre).slice(0, 2).join(' · '),
    crop: original?.imagen === imagen ? original.crop : '',
    cantidadFabricable: available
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
  const [rows, total] = await products.listProducts(where, page);
  const { components } = await inventorySnapshot(undefined, componentIds(rows));
  const metadata = await catalogMetadata();
  return pageResponse(rows.map(row => productDto(row, components, metadata, internal)), total, page);
}

function componentIds(rows) {
  return [...new Set(rows.flatMap(row => row.productoComponenteList.map(line => line.componenteId)))];
}

export async function publicProduct(id) {
  const row = await products.findProduct(id);
  if (row?.estado !== 'A') fail(404, 'El arreglo no está disponible.');
  const { components } = await inventorySnapshot(undefined, componentIds([row]));
  return productDto(row, components, await catalogMetadata());
}

async function validateRecipe(db, recipe) {
  const ids = recipe.map(row => row.componenteId);
  if (new Set(ids).size !== ids.length) fail(400, 'Usa una sola línea por componente.');
  const components = await findComponents(db, ids);
  const byId = new Map(components.map(row => [row.id, row]));
  for (const row of recipe) {
    const component = byId.get(row.componenteId);
    if (component?.estado !== 'A') fail(409, 'Selecciona componentes activos.');
    if (component.unidad !== 'METRO' && !Number.isInteger(row.cantidad)) {
      fail(400, 'Usa cantidades enteras para tallos, unidades y paquetes.');
    }
  }
}

export function create({ receta, categorias, ...data }) {
  return transaction(async db => {
    await validateRecipe(db, receta);
    const row = await products.createProduct(db, data, receta);
    if (categorias?.length) await setOccasions(db, row.id, categorias);
    const { components } = await inventorySnapshot(db, componentIds([row]));
    return productDto(row, components, await catalogMetadata(db), true);
  });
}

export function edit(id, { categorias, ...data }) {
  return transaction(async db => {
    const previous = await products.findProduct(id, db);
    if (!previous) fail(404, 'El arreglo no existe.');
    if (data.estado === 'A' && (!previous.productoComponenteList.length
      || previous.productoComponenteList.some(line => line.componente.estado !== 'A'))) {
      fail(409, 'Activa los componentes de la receta antes de publicar el arreglo.');
    }
    const row = await products.updateProduct(db, id, data);
    if (categorias) await setOccasions(db, id, categorias);
    const { components } = await inventorySnapshot(db, componentIds([row]));
    return productDto(row, components, await catalogMetadata(db), true);
  });
}

export function recipe(id, lines) {
  return transaction(async db => {
    const used = await products.orderLinesForProduct(db, id);
    if (used.some(row => !['ENTREGADO', 'CANCELADO'].includes(row.pedido.historialEstadoPedidoList[0]?.estado))) {
      fail(409, 'El arreglo forma parte de pedidos abiertos.');
    }
    await validateRecipe(db, lines);
    const row = await products.replaceRecipe(db, id, lines);
    const { components } = await inventorySnapshot(db, componentIds([row]));
    return productDto(row, components, await catalogMetadata(db), true);
  });
}
