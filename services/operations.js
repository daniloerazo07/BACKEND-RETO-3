import { expireStock } from './inventory.js';
import { expirationDate } from '../utils/flowers.js';
import * as operation from '../models/operations.js';
import * as inventory from '../models/inventory.js';
import { transaction } from '../models/transaction.js';
import { calendarDate, checkedMoney, code, money, sum, today } from '../utils/domain.js';
import { fail } from '../utils/http.js';
import { deactivateUnavailable } from './product-stock.js';

export function vendorComponents(id, ids) {
  return transaction(async db => {
    const vendor = await operation.vendor(db, id);
    if (vendor?.estado !== 'A') fail(404, 'El proveedor activo no existe.');
    if (new Set(ids).size !== ids.length) fail(400, 'No repitas componentes.');
    const components = await inventory.findComponents(db, ids);
    if (components.length !== ids.length || components.some(row => row.estado !== 'A')) {
      fail(409, 'Selecciona componentes activos.');
    }
    await operation.cancelVendorComponents(db, id);
    for (const componenteId of ids) await operation.setVendorComponent(db, id, componenteId);
    return operation.vendor(db, id);
  });
}

export function purchase(usuarioId, { proveedorId, numeroDocumento, fecha, observacion, detalles }) {
  return transaction(async db => {
    const provider = await operation.vendor(db, proveedorId);
    if (provider?.estado !== 'A') fail(404, 'El proveedor activo no existe.');
    const ids = detalles.map(row => row.componenteId);
    if (new Set(ids).size !== ids.length) fail(400, 'Registra una sola línea por componente.');
    const authorized = new Set(provider.proveedorComponenteList.filter(row => row.estado === 'A').map(row => row.componenteId));
    const components = new Map((await inventory.findComponents(db, ids)).map(row => [row.id, row]));
    const received = calendarDate(fecha);
    if (received > today()) fail(400, 'La compra debe corresponder a una recepción realizada.');
    const create = [];
    const addedLots = new Set();
    for (const { componenteId, precioUnitario, lotes } of detalles) {
      const component = components.get(componenteId);
      if (component?.estado !== 'A' || !authorized.has(componenteId)) {
        fail(409, 'El proveedor no tiene una asociación activa con uno de los componentes.');
      }
      const lots = [];
      for (const lot of lotes) {
        const { id = code('LOT'), cantidad, fechaCaducidad, observacion } = lot;
        if (addedLots.has(id)) fail(400, 'No repitas el código de lote.');
        addedLots.add(id);
        if (component.unidad !== 'METRO' && !Number.isInteger(cantidad)) {
          fail(400, 'Uno de los componentes requiere cantidades enteras.');
        }
        const expiration = expirationDate(component, received);
        if (fechaCaducidad && calendarDate(fechaCaducidad).valueOf() !== expiration?.valueOf()) {
          fail(400, 'La caducidad se calcula automáticamente según el componente y la fecha de ingreso.');
        }
        lots.push({
          id, fechaIngreso: received, fechaCaducidad: expiration, observacion,
          movimientoInventarioList: { create: { tipo: 'COMPRA', usuarioId, cantidad } }
        });
      }
      create.push({
        componenteId, precioUnitario, cantidad: checkedMoney(sum(lotes.map(row => row.cantidad))),
        loteList: { create: lots }
      });
    }
    await deactivateUnavailable(db, ids);
    const purchase = await operation.createPurchase(db, {
      id: code('COM'), proveedorId, usuarioId, fecha: received, numeroDocumento: numeroDocumento || null, observacion,
      detalleCompraList: { create }
    });
    if (received < today()) await expireStock(db, usuarioId, ids);
    return purchase;
  });
}

const receiptReason = id => 'Corrección de recepción #' + id;
const voidReason = id => 'Anulación de recepción #' + id;

function received(lot, id) {
  return sum(lot.movimientoInventarioList.map(row => {
    if (row.tipo === 'COMPRA') return row.cantidad;
    if (row.motivo !== receiptReason(id)) return 0;
    return row.tipo === 'AJUSTE_POSITIVO' ? row.cantidad : row.cantidad.negated();
  }));
}

export function purchaseDto(record) {
  return { ...record, detalleCompraList: record.detalleCompraList.map(line => ({
    ...line, loteList: line.loteList.map(({ movimientoInventarioList, ...lot }) => ({
      ...lot, cantidadRecibida: received({ movimientoInventarioList }, record.id)
    }))
  })) };
}

export function revisePurchase(id, usuarioId, input) {
  return transaction(async db => {
    const purchase = await operation.purchase(id, db);
    if (!purchase) fail(404, 'La recepción no existe.');
    if (purchase.estado === 'ANULADA' && (input.proveedorId && input.proveedorId !== purchase.proveedorId
      || input.estado === 'REGISTRADA' || input.lotes?.length)) fail(409, 'La recepción ya fue anulada.');
    const providerId = input.proveedorId ?? purchase.proveedorId;
    if (providerId !== purchase.proveedorId) {
      const provider = await operation.vendor(db, providerId);
      const allowed = new Set(provider?.proveedorComponenteList.filter(row => row.estado === 'A').map(row => row.componenteId));
      if (provider?.estado !== 'A' || purchase.detalleCompraList.some(line => !allowed.has(line.componenteId))) {
        fail(409, 'El proveedor debe estar habilitado para todos los componentes de la recepción.');
      }
    }
    const voiding = input.estado === 'ANULADA' && purchase.estado !== 'ANULADA';
    const edits = new Map((input.lotes ?? []).map(lot => [lot.id, lot.cantidad]));
    if (edits.size !== (input.lotes?.length ?? 0)) fail(400, 'No repitas lotes en la corrección.');
    const ids = purchase.detalleCompraList.map(line => line.componenteId);
    const stock = await inventory.inventorySnapshot(db, ids);
    const balances = new Map(stock.lots.map(lot => [lot.id, lot]));
    const movements = [];
    for (const line of purchase.detalleCompraList) {
      let total = sum([]);
      let usableChange = sum([]);
      for (const lot of line.loteList) {
        const original = received(lot, id);
        const wanted = edits.get(lot.id) ?? original;
        if (edits.has(lot.id) && line.componente.unidad !== 'METRO' && !Number.isInteger(wanted)) {
          fail(400, 'La unidad de ' + line.componente.nombre + ' requiere cantidades enteras.');
        }
        edits.delete(lot.id);
        total = total.plus(wanted);
        const delta = voiding ? original.negated() : money(wanted).minus(original);
        if (delta.isZero()) continue;
        const balance = balances.get(lot.id);
        if (balance.saldo.plus(delta).lt(0)) fail(409, 'El lote ' + lot.id + ' ya tuvo salidas. El saldo sería negativo.');
        if (balance.utilizable) usableChange = usableChange.plus(delta);
        movements.push({ usuarioId, loteId: lot.id, tipo: delta.gt(0) ? 'AJUSTE_POSITIVO' : 'AJUSTE_NEGATIVO',
          cantidad: delta.abs(), motivo: voiding ? voidReason(id) : receiptReason(id) });
      }
      const balance = stock.components.get(line.componenteId);
      if (usableChange.lt(0) && balance.utilizable.plus(usableChange).lt(balance.reservado)) {
        fail(409, 'Esa cantidad ya está comprometida en pedidos de ' + line.componente.nombre + '.');
      }
      if (!voiding && !total.eq(line.cantidad)) {
        await db.detalleCompra.update({ where: { compraId_componenteId: { compraId: id, componenteId: line.componenteId } },
          data: { cantidad: checkedMoney(total) } });
      }
    }
    if (edits.size) fail(400, 'Selecciona únicamente lotes de esta recepción.');
    if (movements.length) {
      await deactivateUnavailable(db, ids);
      await inventory.addMovements(db, movements);
      await deactivateUnavailable(db, ids);
    }
    await db.compra.update({ where: { id }, data: { proveedorId: providerId, observacion: input.observacion, estado: input.estado } });
    return purchaseDto(await operation.purchase(id, db));
  });
}
