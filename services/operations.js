import * as operation from '../models/operations.js';
import * as inventory from '../models/inventory.js';
import { transaction } from '../models/transaction.js';
import { calendarDate, checkedMoney, code, sum, today } from '../utils/domain.js';
import { fail } from '../utils/http.js';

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
        const expiration = fechaCaducidad ? calendarDate(fechaCaducidad) : null;
        if ((component.perecible === 'S' && !expiration) || (expiration && expiration <= received)) {
          fail(400, 'La caducidad del lote debe ser posterior a su ingreso.');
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
    return operation.createPurchase(db, {
      id: code('COM'), proveedorId, usuarioId, fecha: received, numeroDocumento: numeroDocumento || null, observacion,
      detalleCompraList: { create }
    });
  });
}
