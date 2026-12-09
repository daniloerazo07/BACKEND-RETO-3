import { createHash } from 'node:crypto';
import * as orders from '../models/orders.js';
import * as cart from '../models/cart.js';
import { active as activeAddress, all as addresses } from '../models/addresses.js';
import { inventorySnapshot, updateReservations } from '../models/inventory.js';
import { transaction } from '../models/transaction.js';
import { getBusinessSettings } from './business-config.js';
import { shippingCost } from './destinations.js';
import { taxOn, totals } from './pricing.js';
import { requirements, reserveForOrder, consume } from './inventory.js';
import { amount, calendarDate, code, money, sum, today } from '../utils/domain.js';
import { fail, pageResponse } from '../utils/http.js';
import { deactivateUnavailable } from './product-stock.js';

export const statuses = [
  'PENDIENTE_PAGO', 'CONFIRMADO', 'EN_PREPARACION', 'LISTO_ENVIO', 'ENVIADO', 'ENTREGADO', 'CANCELADO'
];
export const isOperator = user => user.roles.includes('ADM') || user.roles.includes('EMP');
const stateOf = order => order.historialEstadoPedidoList[0]?.estado;
const subtotalOf = order => sum(order.detallePedidoList.map(line => line.precioUnitario.times(line.cantidad)));
const pricingOf = order => totals(subtotalOf(order), order.porcentajeIva ?? 0, order.costoEnvio);
const totalOf = order => pricingOf(order).total;

function serialize(order, operator = false) {
  const pricing = pricingOf(order);
  return {
    id: order.id, fecha: order.fecha, estado: stateOf(order),
    subtotal: amount(subtotalOf(order)), costoEnvio: amount(order.costoEnvio),
    iva: amount(pricing.tax), ivaPorcentaje: order.porcentajeIva === null ? null : amount(order.porcentajeIva),
    total: amount(pricing.total), observacion: order.observacion,
    items: order.detallePedidoList.map(row => ({
      productoId: row.productoId, nombre: row.producto.nombre, cantidad: row.cantidad,
      precioUnitario: amount(row.precioUnitario), totalLinea: amount(row.precioUnitario.times(row.cantidad)),
      mensaje: row.mensaje
    })),
    entrega: order.entrega,
    pagos: order.pagoList.map(paymentDto),
    historial: order.historialEstadoPedidoList.map(row => ({
      estado: row.estado, fecha: row.fecha, ...(operator ? { observacion: row.observacion } : {})
    })),
    factura: order.factura,
    ...(operator ? { comprador: order.usuario } : {})
  };
}

export function paymentDto({ id, metodo, estado, monto, fecha, fechaConfirmacion, referencia, observacion }) {
  return { id, metodo, estado, monto: amount(monto), fecha, fechaConfirmacion, referencia, observacion };
}

async function checkedOrder(id, user, db, ownerOnly = false) {
  const order = await orders.findOrder(id, db);
  if (!order || ((ownerOnly || !isOperator(user)) && order.usuarioId !== user.id)) {
    fail(404, 'El pedido no existe.');
  }
  return order;
}

export async function read(id, user) {
  return serialize(await checkedOrder(id, user), isOperator(user));
}

export async function list(user, page, filters, own = true) {
  const where = own ? { usuarioId: user.id } : {};
  if (filters.estado !== undefined) {
    if (!statuses.includes(filters.estado)) fail(400, 'Estado de pedido inválido.');
    where.id = { in: await orders.orderIdsByStatus(filters.estado) };
  }
  if (filters.fecha !== undefined) {
    const lower = calendarDate(filters.fecha);
    lower.setUTCHours(5);
    where.fecha = { gte: lower, lt: new Date(lower.valueOf() + 86400000) };
  }
  const [rows, total] = await orders.listOrders(where, page);
  return pageResponse(rows.map(row => serialize(row, !own)), total, page);
}

async function deliveryData(db, usuarioId, input) {
  const fechaProgramada = calendarDate(input.fechaProgramada);
  if (fechaProgramada < today()) fail(400, 'La fecha de entrega debe ser a partir de hoy.');
  const delivery = {
    tipo: input.tipo, fechaProgramada, franja: input.franja,
    instruccion: input.instruccion
  };
  if (input.tipo === 'RETIRO') return delivery;
  if (!input.direccionId || !input.nombreDestinatario || !input.telefonoDestinatario || !input.franja) {
    fail(400, 'Selecciona una dirección, destinatario, teléfono y franja para el envío.');
  }
  const address = await activeAddress(db, usuarioId, input.direccionId);
  if (!address) fail(404, 'Selecciona una dirección activa de tu cuenta.');
  const { provincia, ciudad, sector, callePrincipal, calleSecundaria, numeroDomicilio, referencia } = address;
  return {
    ...delivery, provincia, ciudad, sector, callePrincipal, calleSecundaria, numeroDomicilio, referencia,
    nombreDestinatario: input.nombreDestinatario, telefonoDestinatario: input.telefonoDestinatario
  };
}

async function confirmOrder(db, { id, usuarioId, actorId, input, lines, messages }) {
  const entrega = await deliveryData(db, usuarioId, input.entrega);
  const costoEnvio = money(entrega.tipo === 'RETIRO' ? 0 : await shippingCost(db, entrega));
  const porcentajeIva = money((await getBusinessSettings(db)).ivaPorcentaje);
  const { total } = totals(sum(lines.map(row => row.producto.precio.times(row.cantidad))), porcentajeIva, costoEnvio);
  if (input.totalCotizado !== undefined && !total.eq(input.totalCotizado)) {
    fail(409, 'El total cambió. Revisa el resumen actualizado antes de pagar.');
  }
  const needs = await requirements(db, lines);
  const order = await orders.createOrder(db, {
    id, usuarioId, costoEnvio, porcentajeIva, observacion: input.observacion,
    detallePedidoList: { create: lines.map(row => ({
      productoId: row.productoId, cantidad: row.cantidad, precioUnitario: row.producto.precio,
      mensaje: messages.get(row.productoId)
    })) },
    entrega: { create: entrega },
    pagoList: { create: { metodo: 'TARJETA', monto: total, usuarioId: actorId, estado: 'CONFIRMADO',
      fechaConfirmacion: new Date(), observacion: 'Pago simulado confirmado' } },
    historialEstadoPedidoList: { create: { usuarioId: actorId, estado: 'CONFIRMADO', observacion: 'Pago simulado confirmado' } }
  });
  await reserveForOrder(db, id, needs);
  return order;
}

function persistOrder(usuarioId, key, operator, create) {
  const id = key
    ? 'VIO' + createHash('sha256').update((operator ? 'manual:' : '') + usuarioId + ':' + key).digest('hex').slice(0, 12).toUpperCase()
    : code('VIO');
  return transaction(async db => {
    if (key) {
      const previous = await orders.findOrder(id, db);
      if (previous?.usuarioId === usuarioId) return { data: serialize(previous, operator), repeated: true };
    }
    return { data: serialize(await create(db, id), operator), repeated: false };
  }).catch(async error => {
    if (key && error.code === 'P2002') {
      const previous = await orders.findOrder(id);
      if (previous?.usuarioId === usuarioId) return { data: serialize(previous, operator), repeated: true };
    }
    throw error;
  });
}

export function checkout(user, input, key) {
  const usuarioId = user.id;
  return persistOrder(usuarioId, key, false, async (db, id) => {
    const lines = await cart.lines(usuarioId, db);
    if (!lines.length) fail(409, 'Agrega un arreglo al carrito para confirmar el pedido.');
    if (lines.some(row => row.producto.estado !== 'A')) fail(409, 'Retira del carrito los arreglos desactivados.');
    const messages = new Map((input.dedicatorias ?? []).map(row => [row.productoId, row.mensaje]));
    if (messages.size !== (input.dedicatorias ?? []).length
      || [...messages.keys()].some(itemId => !lines.some(row => row.productoId === itemId))) {
      fail(400, 'Las dedicatorias deben corresponder a los arreglos de tu carrito.');
    }
    if (input.metodoPago !== 'TARJETA') fail(400, 'Usa el pago simulado de Violetta.');
    const order = await confirmOrder(db, { id, usuarioId, actorId: usuarioId, input, lines, messages });
    await cart.remove(db, usuarioId);
    return order;
  });
}

export function registerOrder(user, input, key) {
  const { clienteId: usuarioId, items } = input;
  return persistOrder(usuarioId, key, true, async (db, id) => {
    if (!await orders.findCustomer(usuarioId, db)) fail(404, 'Selecciona un cliente activo.');
    const ids = items.map(item => item.productoId);
    if (new Set(ids).size !== ids.length) fail(400, 'Registra una sola línea por arreglo.');
    const products = await orders.orderProducts(db, ids);
    if (products.length !== ids.length) fail(409, 'Uno de los arreglos ya no está activo.');
    const byId = new Map(products.map(product => [product.id, product]));
    const lines = items.map(item => ({ ...item, producto: byId.get(item.productoId) }));
    const messages = new Map(items.map(item => [item.productoId, item.mensaje]));
    return confirmOrder(db, { id, usuarioId, actorId: user.id, input, lines, messages });
  });
}

export async function customerAddresses(id) {
  if (!await orders.findCustomer(id)) fail(404, 'Selecciona un cliente activo.');
  return addresses(id);
}

export function cancel(id, user, input) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db);
    const state = stateOf(order);
    if (state === 'CANCELADO') return serialize(order, isOperator(user));
    if (!['PENDIENTE_PAGO', 'CONFIRMADO'].includes(state)) fail(409, 'El pedido ya pasó a preparación o entrega.');
    const paid = order.pagoList.find(row => row.estado === 'CONFIRMADO');
    if (paid) {
      const simulated = paid.observacion === 'Pago simulado confirmado';
      if (!simulated && (!isOperator(user) || !input.referenciaReversion || !input.motivo)) {
        fail(409, 'Este pedido requiere una reversión verificada por el personal.');
      }
      await orders.changePayment(db, paid.id, {
        estado: 'CANCELADO', observacion: simulated ? 'Cancelación de pago simulado' : 'Reversión ' + input.referenciaReversion + '. ' + input.motivo
      });
      await orders.annulInvoice(db, id);
    }
    await orders.closePendingPayments(db, id);
    await deactivateUnavailable(db, [...new Set(order.detallePedidoList.flatMap(line =>
      line.producto.productoComponenteList.map(recipe => recipe.componenteId)))]);
    await updateReservations(db, id, 'LIBERADA');
    await orders.addHistory(db, { pedidoId: id, usuarioId: user.id, estado: 'CANCELADO', observacion: input.motivo });
    return serialize(await orders.findOrder(id, db), isOperator(user));
  });
}

const nextStatus = {
  CONFIRMADO: 'EN_PREPARACION', EN_PREPARACION: 'LISTO_ENVIO', ENVIADO: 'ENTREGADO'
};

export function changeState(id, user, input, recipient = false) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db, recipient);
    const state = stateOf(order);
    if (recipient && (order.entrega.tipo !== 'DOMICILIO' || !['ENVIADO', 'ENTREGADO'].includes(state))) {
      fail(409, 'Puedes confirmar la recepción cuando el pedido esté enviado.');
    }
    if (state === input.estado) return serialize(order, !recipient);
    const next = state === 'LISTO_ENVIO'
      ? (order.entrega.tipo === 'RETIRO' ? 'ENTREGADO' : 'ENVIADO')
      : nextStatus[state];
    if (input.estado !== next) fail(409, 'El pedido no puede pasar al estado solicitado.');
    if (next === 'EN_PREPARACION') {
      await consume(db, id, user.id);
      if (!order.factura && order.entrega.tipo === 'DOMICILIO' && order.pagoList.some(payment => payment.estado === 'CONFIRMADO')) {
        const destination = order.entrega;
        await emitInvoice(db, order, {
          identificacion: order.usuarioId, nombreRazonSocial: order.usuario.nombre + ' ' + order.usuario.apellido,
          direccion: [destination.callePrincipal, destination.numeroDomicilio, destination.ciudad].filter(Boolean).join(', '),
          correo: order.usuario.correo
        });
      }
    }
    if (next === 'ENTREGADO') {
      const pending = order.pagoList.find(row => row.estado === 'PENDIENTE' && row.metodo === 'EFECTIVO');
      const paid = order.pagoList.some(row => row.estado === 'CONFIRMADO');
      if (!paid && (!pending || !input.efectivoRecibido)) fail(409, 'Registra el cobro antes de confirmar la entrega.');
      if (pending) await orders.changePayment(db, pending.id, {
        estado: 'CONFIRMADO', fechaConfirmacion: new Date(), usuarioId: user.id
      });
      await orders.updateDelivery(db, id, new Date());
    }
    await orders.addHistory(db, {
      pedidoId: id, usuarioId: user.id, estado: next, observacion: input.observacion
    });
    return serialize(await orders.findOrder(id, db), !recipient);
  });
}

export function retryPayment(id, user, { metodo }) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db, true);
    if (stateOf(order) !== 'PENDIENTE_PAGO') {
      if (order.pagoList.some(row => row.estado === 'CONFIRMADO' && row.observacion === 'Pago simulado confirmado')) return serialize(order);
      fail(409, 'El pedido ya no está pendiente de pago.');
    }
    await orders.closePendingPayments(db, id);
    await reserveForOrder(db, id, await requirements(db, order.detallePedidoList));
    await orders.addPayment(db, { pedidoId: id, metodo, monto: totalOf(order), estado: 'CONFIRMADO',
      fechaConfirmacion: new Date(), usuarioId: user.id, observacion: 'Pago simulado confirmado' });
    await orders.addHistory(db, { pedidoId: id, usuarioId: user.id, estado: 'CONFIRMADO' });
    return serialize(await orders.findOrder(id, db));
  });
}

function selectPayment(order, id) {
  const payment = order.pagoList.find(row => row.id === id);
  if (!payment) fail(404, 'El intento de pago no existe.');
  return payment;
}

export function reportTransfer(id, paymentId, user, { referencia }) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db, true);
    const payment = selectPayment(order, paymentId);
    if (stateOf(order) !== 'PENDIENTE_PAGO' || payment.estado !== 'PENDIENTE' || payment.metodo !== 'TRANSFERENCIA') {
      fail(409, 'El pedido no tiene una transferencia pendiente.');
    }
    await orders.changePayment(db, paymentId, { referencia });
    return serialize(await orders.findOrder(id, db));
  });
}

export function reviewPayment(id, paymentId, user, confirm, input = {}) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db);
    const payment = selectPayment(order, paymentId);
    if (confirm && payment.estado === 'CONFIRMADO') return serialize(order, true);
    if (stateOf(order) !== 'PENDIENTE_PAGO' || payment.estado !== 'PENDIENTE' || payment.metodo === 'EFECTIVO') {
      fail(409, 'El intento no está pendiente de verificación.');
    }
    if (confirm) {
      if (!payment.monto.eq(totalOf(order))) fail(409, 'El pago registrado no coincide con el total.');
      if (payment.metodo === 'TRANSFERENCIA' && !payment.referencia) fail(409, 'Falta la referencia de la transferencia.');
      await reserveForOrder(db, id, await requirements(db, order.detallePedidoList));
      await orders.changePayment(db, paymentId, {
        estado: 'CONFIRMADO', fechaConfirmacion: new Date(), usuarioId: user.id
      });
      await orders.closePendingPayments(db, id);
      await orders.addHistory(db, { pedidoId: id, usuarioId: user.id, estado: 'CONFIRMADO' });
    } else {
      await orders.changePayment(db, paymentId, { estado: 'RECHAZADO', observacion: input.motivo, usuarioId: user.id });
    }
    return serialize(await orders.findOrder(id, db), true);
  });
}

export function invoice(id, user, data) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db);
    if (order.factura) fail(409, 'El pedido ya tiene una factura.');
    const paid = order.pagoList.find(row => row.estado === 'CONFIRMADO');
    if (!paid?.monto.eq(totalOf(order)) || stateOf(order) === 'CANCELADO') {
      fail(409, 'Emite la factura después de registrar el pago.');
    }
    return emitInvoice(db, order, data);
  });
}

async function emitInvoice(db, order, data) {
  const pricing = pricingOf(order);
  const { lines, base, tax } = order.porcentajeIva === null
    ? historicalInvoiceAmounts(order, money((await getBusinessSettings(db)).ivaPorcentaje), pricing.total)
    : invoiceAmounts(order, pricing);
  return orders.createInvoice(db, {
    id: code('FAC'), pedidoId: order.id, ...data, subtotal: base, iva: tax, total: pricing.total,
    detalleFacturaList: { create: lines }
  });
}

function invoiceLine(row) {
  return { productoId: row.productoId, cantidad: row.cantidad, descripcion: row.producto.nombre,
    precioUnitario: row.precioUnitario };
}

function invoiceAmounts(order, { base, tax }) {
  const porcentajeIva = order.porcentajeIva;
  let runningBase = money();
  let runningTax = money();
  const lines = order.detallePedidoList.map(row => {
    const subtotal = row.precioUnitario.times(row.cantidad);
    runningBase = runningBase.plus(subtotal);
    const cumulativeTax = taxOn(runningBase, porcentajeIva);
    const valorIva = cumulativeTax.minus(runningTax);
    runningTax = cumulativeTax;
    return { ...invoiceLine(row), subtotal, porcentajeIva, valorIva, precioIncluyeIva: false };
  });
  return { lines, base, tax };
}

function historicalInvoiceAmounts(order, porcentajeIva, total) {
  const factor = porcentajeIva.div(100).plus(1);
  const net = gross => gross.div(factor).toDecimalPlaces(2);
  const lines = order.detallePedidoList.map(row => {
    const gross = row.precioUnitario.times(row.cantidad);
    const subtotal = net(gross);
    return { ...invoiceLine(row), subtotal, porcentajeIva, valorIva: gross.minus(subtotal) };
  });
  const base = sum(lines.map(row => row.subtotal)).plus(net(order.costoEnvio));
  return { lines, base, tax: total.minus(base) };
}
export async function readInvoice(where, user) {
  const record = await orders.getInvoice(where);
  if (!record || (!isOperator(user) && record.pedido.usuarioId !== user.id)) fail(404, 'La factura no existe.');
  const { pedido, ...invoice } = record;
  return { ...invoice, costoEnvio: pedido.costoEnvio };
}

export function annul(id) {
  return transaction(db => db.factura.update({ where: { id }, data: { estado: 'ANULADA' },
    select: { id: true, pedidoId: true, estado: true } }));
}

export function production(id, user) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db);
    const reservations = await db.reservaInventario.findMany({ where: { pedidoId: id },
      include: { componente: { select: { nombre: true, unidad: true } } }, orderBy: { componenteId: 'asc' } });
    const movements = await db.movimientoInventario.findMany({ where: { pedidoId: id, tipo: 'PRODUCCION' },
      include: { lote: { select: { componenteId: true } } }, orderBy: { id: 'asc' } });
    let motivo = 'Pendiente de preparación.';
    if (movements.length) motivo = 'Se produjo con los lotes vigentes indicados.';
    else if (stateOf(order) === 'CANCELADO') motivo = 'Pedido cancelado antes de producir.';
    else if (!reservations.length) motivo = 'Pendiente de confirmación del pago.';
    else {
      const stock = await inventorySnapshot(db, reservations.map(row => row.componenteId));
      const missing = reservations.filter(row => stock.components.get(row.componenteId).deficit.gt(0));
      if (missing.length) motivo = 'No se produjo: stock vigente insuficiente de ' + missing.map(row => row.componente.nombre).join(', ') + '.';
    }
    return { pedidoId: id, estado: stateOf(order), motivo, componentes: reservations.map(row => ({
      id: row.componenteId, nombre: row.componente.nombre, unidad: row.componente.unidad, cantidad: row.cantidad, estado: row.estado
    })), salidas: movements.map(row => ({ componenteId: row.lote.componenteId, loteId: row.loteId, cantidad: row.cantidad })) };
  });
}
