import * as orders from '../services/orders.js';
import * as repository from '../models/orders.js';
import { paginate, pageResponse, fail } from '../utils/http.js';
import { calendarDate } from '../utils/domain.js';
import { timeSlots } from '../validators/orders.js';

export const own = async (req, res) => res.json(await orders.list(req.user, paginate(req.query), req.query));
export const list = async (req, res) => res.json(await orders.list(req.user, paginate(req.query), req.query, false));
export const read = async (req, res) => res.json({ data: await orders.read(req.params.id, req.user) });

function idempotencyKey(req) {
  const key = req.get('Idempotency-Key');
  if (key && !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(key)) fail(400, 'La clave de la solicitud no es válida.');
  return key;
}

export async function create(req, res) {
  const { data, repeated } = await orders.checkout(req.user, req.input, idempotencyKey(req));
  res.location(req.baseUrl + '/' + data.id).status(repeated ? 200 : 201).json({ data });
}

export async function register(req, res) {
  const { data, repeated } = await orders.registerOrder(req.user, req.input, idempotencyKey(req));
  res.location(req.baseUrl + '/' + data.id).status(repeated ? 200 : 201).json({ data });
}

export async function customers(req, res) {
  const page = paginate(req.query);
  const [data, total] = await repository.listCustomers(page);
  res.json(pageResponse(data, total, page));
}

export async function customerAddresses(req, res) {
  if (!/^\d{10}$/.test(req.params.id)) fail(400, 'El código del cliente no es válido.');
  res.json({ data: await orders.customerAddresses(req.params.id) });
}

export const cancel = async (req, res) => res.json({ data: await orders.cancel(req.params.id, req.user, req.input) });
export const status = async (req, res) => res.json({ data: await orders.changeState(req.params.id, req.user, req.input) });
export const retry = async (req, res) => res.status(201).json({ data: await orders.retryPayment(req.params.id, req.user, req.input) });
export const report = async (req, res) => res.json({ data: await orders.reportTransfer(req.params.id, req.paymentId, req.user, req.input) });
export const confirm = async (req, res) => res.json({ data: await orders.reviewPayment(req.params.id, req.paymentId, req.user, true) });
export const reject = async (req, res) => res.json({ data: await orders.reviewPayment(req.params.id, req.paymentId, req.user, false, req.input) });
export const history = async (req, res) => res.json({ data: (await orders.read(req.params.id, req.user)).historial });
export const delivery = async (req, res) => res.json({ data: (await orders.read(req.params.id, req.user)).entrega });
export const invoice = async (req, res) => res.status(201).json({ data: await orders.invoice(req.params.id, req.user, req.input) });
export const orderInvoice = async (req, res) => res.json({ data: await orders.readInvoice({ pedidoId: req.params.id }, req.user) });

export async function payments(req, res) {
  const page = paginate(req.query);
  const [rows, total] = await repository.listPayments(page);
  const data = rows.map(({ pedidoId, pedido, ...payment }) => ({
    ...orders.paymentDto(payment), pedidoId, cliente: [pedido.usuario.nombre, pedido.usuario.apellido].join(' ')
  }));
  res.json(pageResponse(data, total, page));
}

export async function invoices(req, res) {
  const page = paginate(req.query);
  const where = {};
  if (req.query.estado !== undefined) {
    if (!['EMITIDA', 'ANULADA'].includes(req.query.estado)) fail(400, 'Estado de factura inválido.');
    where.estado = req.query.estado;
  }
  const [rows, total] = await repository.listInvoices(where, page);
  res.json(pageResponse(rows, total, page));
}

export async function readInvoice(req, res) {
  if (!/^[A-Z0-9][A-Z0-9-]{0,19}$/.test(req.params.id)) fail(400, 'El número de factura no es válido.');
  res.json({ data: await orders.readInvoice({ id: req.params.id }, req.user) });
}

export async function deliveries(req, res) {
  const page = paginate(req.query);
  const { fecha, tipo, franja } = req.query;
  const where = {};
  if (fecha !== undefined) where.fechaProgramada = calendarDate(fecha);
  if (tipo !== undefined) {
    if (!['DOMICILIO', 'RETIRO'].includes(tipo)) fail(400, 'Modalidad de entrega inválida.');
    where.tipo = tipo;
  }
  if (franja !== undefined) {
    if (!timeSlots.includes(franja)) fail(400, 'Franja de entrega inválida.');
    where.franja = franja;
  }
  const [rows, total] = await repository.listDeliveries(where, page);
  res.json(pageResponse(rows, total, page));
}

export const annul = async (req, res) => res.json({ data: await orders.annul(req.params.id) });
export const production = async (req, res) => res.json({ data: await orders.production(req.params.id, req.user) });

export const receive = async (req, res) => res.json({ data: await orders.changeState(req.params.id, req.user,
  { estado: 'ENTREGADO', observacion: 'Recepción confirmada por el cliente' }, true) });
