import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import * as orders from '../models/orders.js';
import * as cart from '../models/cart.js';
import { active as activeAddress } from '../models/addresses.js';
import { updateReservations } from '../models/inventory.js';
import { transaction } from '../models/transaction.js';
import { requirements, reserveForOrder, consume } from './inventory.js';
import { amount, calendarDate, checkedMoney, code, money, sum, today } from '../utils/domain.js';
import { fail, pageResponse } from '../utils/http.js';

export const statuses = [
  'PENDIENTE_PAGO', 'CONFIRMADO', 'EN_PREPARACION', 'LISTO_ENVIO', 'ENVIADO', 'ENTREGADO', 'CANCELADO'
];
export const isOperator = user => user.roles.includes('ADM') || user.roles.includes('EMP');
const stateOf = order => order.historialEstadoPedidoList[0]?.estado;
const subtotalOf = order => sum(order.detallePedidoList.map(line => line.precioUnitario.times(line.cantidad)));
const totalOf = order => subtotalOf(order).plus(order.costoEnvio);

function serialize(order, operator = false) {
  return {
    id: order.id, fecha: order.fecha, estado: stateOf(order),
    subtotal: amount(subtotalOf(order)), costoEnvio: amount(order.costoEnvio),
    total: amount(totalOf(order)), observacion: order.observacion,
    items: order.detallePedidoList.map(row => ({
      productoId: row.productoId, nombre: row.producto.nombre, cantidad: row.cantidad,
      precioUnitario: amount(row.precioUnitario), totalLinea: amount(row.precioUnitario.times(row.cantidad)),
      mensaje: row.mensaje
    })),
    entrega: order.entrega,
    pagos: order.pagoList.map(row => ({
      id: row.id, metodo: row.metodo, estado: row.estado, monto: amount(row.monto), fecha: row.fecha,
      referencia: row.referencia, fechaConfirmacion: row.fechaConfirmacion, observacion: row.observacion
    })),
    historial: order.historialEstadoPedidoList.map(row => ({
      estado: row.estado, fecha: row.fecha, ...(operator ? { observacion: row.observacion } : {})
    })),
    factura: order.factura,
    ...(operator ? { comprador: order.usuario } : {})
  };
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

export function checkout(user, input, key) {
  const usuarioId = user.id;
  const id = key
    ? 'VIO' + createHash('sha256').update(usuarioId + ':' + key).digest('hex').slice(0, 12).toUpperCase()
    : code('VIO');
  return transaction(async db => {
    if (key) {
      const previous = await orders.findOrder(id, db);
      if (previous?.usuarioId === usuarioId) return { data: serialize(previous), repeated: true };
    }
    const lines = await cart.lines(usuarioId, db);
    if (!lines.length) fail(409, 'Agrega un arreglo al carrito para confirmar el pedido.');
    if (lines.some(row => row.producto.estado !== 'A')) fail(409, 'Retira del carrito los arreglos desactivados.');
    const messages = new Map((input.dedicatorias ?? []).map(row => [row.productoId, row.mensaje]));
    if (messages.size !== (input.dedicatorias ?? []).length
      || [...messages.keys()].some(itemId => !lines.some(row => row.productoId === itemId))) {
      fail(400, 'Las dedicatorias deben corresponder a los arreglos de tu carrito.');
    }
    const entrega = await deliveryData(db, usuarioId, input.entrega);
    const costoEnvio = money(entrega.tipo === 'DOMICILIO' ? env.deliveryFee : 0);
    const needs = await requirements(db, lines);
    const total = checkedMoney(sum(lines.map(row => row.producto.precio.times(row.cantidad))).plus(costoEnvio));
    const cash = input.metodoPago === 'EFECTIVO';
    const order = await orders.createOrder(db, {
      id, usuarioId, costoEnvio, observacion: input.observacion,
      detallePedidoList: { create: lines.map(row => ({
        productoId: row.productoId, cantidad: row.cantidad, precioUnitario: row.producto.precio,
        mensaje: messages.get(row.productoId)
      })) },
      entrega: { create: entrega },
      pagoList: { create: { metodo: input.metodoPago, monto: total } },
      historialEstadoPedidoList: { create: { usuarioId, estado: cash ? 'CONFIRMADO' : 'PENDIENTE_PAGO' } }
    });
    if (cash) await reserveForOrder(db, id, needs);
    await cart.remove(db, usuarioId);
    return { data: serialize(order), repeated: false };
  });
}

export function cancel(id, user, input) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db);
    const state = stateOf(order);
    if (state === 'CANCELADO') return serialize(order, isOperator(user));
    if (!['PENDIENTE_PAGO', 'CONFIRMADO'].includes(state)) fail(409, 'El pedido ya pasó a preparación o entrega.');
    const paid = order.pagoList.find(row => row.estado === 'CONFIRMADO');
    if (paid) {
      if (!isOperator(user) || !input.referenciaReversion || !input.motivo) {
        fail(409, 'Este pedido requiere una reversión verificada por el personal.');
      }
      await orders.changePayment(db, paid.id, {
        estado: 'CANCELADO', observacion: 'Reversión ' + input.referenciaReversion + '. ' + input.motivo
      });
      await orders.annulInvoice(db, id);
    }
    await orders.closePendingPayments(db, id);
    await updateReservations(db, id, 'LIBERADA');
    await orders.addHistory(db, { pedidoId: id, usuarioId: user.id, estado: 'CANCELADO', observacion: input.motivo });
    return serialize(await orders.findOrder(id, db), isOperator(user));
  });
}

const nextStatus = {
  CONFIRMADO: 'EN_PREPARACION', EN_PREPARACION: 'LISTO_ENVIO', ENVIADO: 'ENTREGADO'
};

export function changeState(id, user, input) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db);
    const state = stateOf(order);
    if (state === input.estado) return serialize(order, true);
    const next = state === 'LISTO_ENVIO'
      ? (order.entrega.tipo === 'RETIRO' ? 'ENTREGADO' : 'ENVIADO')
      : nextStatus[state];
    if (input.estado !== next) fail(409, 'El pedido no puede pasar al estado solicitado.');
    if (next === 'EN_PREPARACION') await consume(db, id, user.id);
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
    return serialize(await orders.findOrder(id, db), true);
  });
}

export function retryPayment(id, user, { metodo }) {
  return transaction(async db => {
    const order = await checkedOrder(id, user, db, true);
    if (stateOf(order) !== 'PENDIENTE_PAGO' || order.pagoList.some(row => row.estado === 'PENDIENTE')) {
      fail(409, 'El pedido tiene un intento activo o ya fue confirmado.');
    }
    if (metodo === 'EFECTIVO') {
      await reserveForOrder(db, id, await requirements(db, order.detallePedidoList));
      await orders.addHistory(db, { pedidoId: id, usuarioId: user.id, estado: 'CONFIRMADO' });
    }
    await orders.addPayment(db, { pedidoId: id, metodo, monto: totalOf(order) });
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
    const porcentajeIva = money(env.iva);
    const factor = porcentajeIva.div(100).plus(1);
    const base = gross => gross.div(factor).toDecimalPlaces(2);
    const lines = order.detallePedidoList.map(row => {
      const gross = row.precioUnitario.times(row.cantidad);
      const subtotal = base(gross);
      return {
        productoId: row.productoId, cantidad: row.cantidad, descripcion: row.producto.nombre,
        precioUnitario: row.precioUnitario, subtotal, porcentajeIva, valorIva: gross.minus(subtotal)
      };
    });
    const subtotal = sum(lines.map(row => row.subtotal)).plus(base(order.costoEnvio));
    const total = checkedMoney(totalOf(order));
    return orders.createInvoice(db, {
      id: code('FAC'), pedidoId: id, ...data, subtotal, iva: total.minus(subtotal), total,
      detalleFacturaList: { create: lines }
    });
  });
}

export async function readInvoice(where, user) {
  const record = await orders.getInvoice(where);
  if (!record || (!isOperator(user) && record.pedido.usuarioId !== user.id)) fail(404, 'La factura no existe.');
  const { pedido, ...invoice } = record;
  return { ...invoice, costoEnvio: pedido.costoEnvio };
}
