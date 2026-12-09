import { shelfDays } from '../utils/flowers.js';
import * as inventory from '../models/inventory.js';
import { transaction } from '../models/transaction.js';
import { checkedMoney, money, today } from '../utils/domain.js';
import { fail } from '../utils/http.js';
import { deactivateUnavailable } from './product-stock.js';

export async function requirements(db, items) {
  const needs = new Map();
  for (const { producto, cantidad } of items) {
    const recipe = producto.productoComponenteList;
    if (!recipe.length || recipe.some(line => line.componente.estado !== 'A')) {
      fail(409, 'Un arreglo del pedido no está disponible.');
    }
    for (const { componenteId, cantidad: perItem } of recipe) {
      const total = (needs.get(componenteId) ?? money()).plus(perItem.times(cantidad));
      needs.set(componenteId, checkedMoney(total));
    }
  }
  const { components } = await inventory.inventorySnapshot(db, [...needs.keys()]);
  for (const [id, quantity] of needs) {
    if (components.get(id).disponible.lt(quantity)) {
      const name = items.flatMap(item => item.producto.productoComponenteList)
        .find(line => line.componenteId === id).componente.nombre;
      fail(409, 'Stock vigente insuficiente de ' + name + '. Se requieren ' + quantity + ' y quedan ' + components.get(id).disponible + '.');
    }
  }
  return needs;
}

export async function reserveForOrder(db, pedidoId, needs) {
  const rows = [...needs].map(([componenteId, cantidad]) => ({ pedidoId, componenteId, cantidad }));
  await inventory.reserve(db, rows);
  await deactivateUnavailable(db, [...needs.keys()]);
}

export async function consume(db, pedidoId, usuarioId) {
  const reservations = await inventory.activeReservations(db, pedidoId);
  if (!reservations.length) fail(409, 'El pedido no tiene reservas activas.');
  const snapshot = await inventory.inventorySnapshot(db, reservations.map(row => row.componenteId));
  const movements = [];
  for (const { componenteId, cantidad } of reservations) {
    if (snapshot.components.get(componenteId).deficit.gt(0)) {
      const component = await inventory.component(db, componenteId);
      fail(409, 'No se produjo: stock vigente insuficiente de ' + component.nombre + '. Revisa sus lotes y reservas.');
    }
    let pending = cantidad;
    const lots = snapshot.lots.filter(row => row.componenteId === componenteId && row.utilizable && row.saldo.gt(0));
    for (const lot of lots) {
      const quantity = pending.lt(lot.saldo) ? pending : lot.saldo;
      movements.push({ loteId: lot.id, pedidoId, usuarioId, tipo: 'PRODUCCION', cantidad: quantity,
        motivo: 'Salida por venta e-commerce - Pedido #' + pedidoId });
      pending = pending.minus(quantity);
      if (pending.isZero()) break;
    }
    if (!pending.isZero()) fail(409, 'No se pudo completar el consumo de la reserva.');
  }
  await inventory.addMovements(db, movements);
  await inventory.updateReservations(db, pedidoId, 'CONSUMIDA');
}

export async function stock() {
  const rows = await inventory.components();
  const snapshot = await inventory.inventorySnapshot(undefined, rows.map(row => row.id));
  return rows.map(component => ({ ...component, diasVidaUtil: shelfDays(component), stock: snapshot.components.get(component.id) }));
}

export async function alerts() {
  const [rows, snapshot] = await Promise.all([stock(), inventory.inventorySnapshot()]);
  const date = today().valueOf();
  const near = new Date(date + 3 * 86400000);
  return {
    bajoMinimo: rows.filter(row => row.estado === 'A' && row.stock.disponible.lte(row.stockMinimo)),
    deficit: rows.filter(row => row.stock.deficit.gt(0)),
    vencidos: snapshot.lots.filter(row => row.saldo.gt(0) && row.fechaCaducidad && row.fechaCaducidad < new Date(date)),
    proximos: snapshot.lots.filter(row => row.saldo.gt(0) && row.fechaCaducidad >= new Date(date) && row.fechaCaducidad <= near)
  };
}

export async function expireStock(db, usuarioId, componentIds) {
  const cutoff = today();
  const { lots } = await inventory.inventorySnapshot(db, componentIds);
  const movements = lots.filter(lot => lot.fechaCaducidad && lot.fechaCaducidad < cutoff && lot.saldo.gt(0))
    .map(lot => ({ loteId: lot.id, usuarioId, tipo: 'CADUCIDAD', cantidad: lot.saldo, motivo: 'Salida por caducidad' }));
  if (movements.length) await inventory.addMovements(db, movements);
  await deactivateUnavailable(db, componentIds);
  return movements.length;
}

export const processExpired = usuarioId => transaction(db => expireStock(db, usuarioId));

export function createComponent(input) {
  if (input.diasVidaUtil !== undefined && input.perecible !== 'S') {
    fail(400, 'La vida útil solo se puede definir para un componente perecible.');
  }
  return inventory.newComponent(input);
}

export function editComponent(id, input) {
  return transaction(async db => {
    const current = await inventory.component(db, id);
    if (!current) fail(404, 'El componente no existe.');
    const perecible = input.perecible ?? current.perecible;
    if (input.diasVidaUtil !== undefined && perecible !== 'S') {
      fail(400, 'La vida útil solo se puede definir para un componente perecible.');
    }
    if ((input.unidad && input.unidad !== current.unidad || input.perecible && input.perecible !== current.perecible)
      && await inventory.lotCount(db, id)) {
      fail(409, 'El componente tiene lotes registrados.');
    }
    if (input.estado === 'I' && await inventory.activeRecipes(db, id)) {
      fail(409, 'El componente es parte de un arreglo activo.');
    }
    const component = await inventory.editComponent(db, id, {
      ...input, diasVidaUtil: perecible === 'S' ? input.diasVidaUtil : null
    });
    if (input.diasVidaUtil !== undefined) {
      await deactivateUnavailable(db, [id]);
      await inventory.recalculateLotExpirations(db, id, input.diasVidaUtil);
      await deactivateUnavailable(db, [id]);
    }
    return component;
  });
}

export function adjust(usuarioId, { loteId, tipo, cantidad, motivo }) {
  return transaction(async db => {
    const lot = await inventory.lot(db, loteId);
    if (!lot) fail(404, 'El lote no existe.');
    const component = await inventory.component(db, lot.componenteId);
    if (component.unidad !== 'METRO' && !Number.isInteger(cantidad)) {
      fail(400, 'La unidad de este componente requiere una cantidad entera.');
    }
    const snapshot = await inventory.inventorySnapshot(db, [lot.componenteId]);
    const balance = snapshot.lots.find(row => row.id === loteId).saldo;
    if (tipo !== 'AJUSTE_POSITIVO' && balance.lt(cantidad)) fail(409, 'La salida excede el saldo físico.');
    if (tipo === 'AJUSTE_POSITIVO') await deactivateUnavailable(db, [lot.componenteId]);
    await inventory.addMovements(db, [{ loteId, usuarioId, tipo, cantidad, motivo }]);
    if (tipo !== 'AJUSTE_POSITIVO') await deactivateUnavailable(db, [lot.componenteId]);
    return { loteId, saldo: tipo === 'AJUSTE_POSITIVO' ? balance.plus(cantidad) : balance.minus(cantidad) };
  });
}
