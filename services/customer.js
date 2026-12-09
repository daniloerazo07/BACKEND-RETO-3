import { addressLocation } from './destinations.js';
import * as addresses from '../models/addresses.js';
import * as cart from '../models/cart.js';
import { inventorySnapshot } from '../models/inventory.js';
import { findProduct } from '../models/products.js';
import { transaction } from '../models/transaction.js';
import { getBusinessSettings } from './business-config.js';
import { totals } from './pricing.js';
import { catalogMetadata } from './options.js';
import { productDto } from './products.js';
import { requirements } from './inventory.js';
import { amount, sum } from '../utils/domain.js';
import { fail } from '../utils/http.js';

export async function getCart(usuarioId, db) {
  const rows = await cart.lines(usuarioId, db);
  const ids = [...new Set(rows.flatMap(row => row.producto.productoComponenteList.map(line => line.componenteId)))];
  const { components } = await inventorySnapshot(db, ids);
  const metadata = await catalogMetadata(db);
  const settings = await getBusinessSettings(db);
  const items = rows.map(row => {
    const price = row.producto.precio.times(row.cantidad);
    const product = productDto(row.producto, components, metadata);
    return { producto: product, cantidad: row.cantidad, totalLinea: amount(price) };
  });
  const subtotal = sum(rows.map(row => row.producto.precio.times(row.cantidad)));
  const pricing = totals(subtotal, settings.ivaPorcentaje);
  const updatedAt = rows.reduce((last, item) => {
    const value = item.fechaActualizacion ?? item.fechaAgregado;
    return !last || value > last ? value : last;
  }, null);
  return {
    items, cantidad: items.reduce((count, item) => count + item.cantidad, 0), actualizado: updatedAt,
    subtotal: amount(subtotal), ivaPorcentaje: settings.ivaPorcentaje, iva: amount(pricing.tax),
    envio: null, total: amount(pricing.total)
  };
}

export function setCart(usuarioId, productoId, cantidad, increment) {
  return transaction(async db => {
    const product = await findProduct(productoId, db);
    if (product?.estado !== 'A') fail(404, 'El arreglo ya no está disponible.');
    const line = await cart.findLine(db, usuarioId, productoId);
    const quantity = cantidad + (increment ? line?.cantidad ?? 0 : 0);
    if (quantity > 99999) fail(400, 'La cantidad supera el máximo permitido.');
    // Un ajuste a la baja sigue siendo posible cuando cambió la disponibilidad.
    if (quantity > (line?.cantidad ?? 0)) await requirements(db, [{ producto: product, cantidad: quantity }]);
    await cart.storeLine(db, usuarioId, productoId, quantity);
    return getCart(usuarioId, db);
  });
}

export function removeCart(usuarioId, productoId) {
  return transaction(async db => {
    await cart.remove(db, usuarioId, productoId);
    return getCart(usuarioId, db);
  });
}

export function saveAddress(usuarioId, id, input) {
  return transaction(async db => {
    const current = id && await addresses.active(db, usuarioId, id);
    if (id && !current) fail(404, 'La dirección no existe.');
    if (!current || current.provincia !== input.provincia || current.ciudad !== input.ciudad) {
      Object.assign(input, await addressLocation(db, input.provincia, input.ciudad));
    }
    if (input.principal === 'S') await addresses.deselect(db, usuarioId);
    return id ? addresses.update(db, id, input) : addresses.create(db, usuarioId, input);
  });
}

export function removeAddress(usuarioId, id) {
  return transaction(async db => {
    if (!await addresses.active(db, usuarioId, id)) fail(404, 'La dirección no existe.');
    await addresses.update(db, id, { estado: 'I', principal: 'N' });
  });
}
