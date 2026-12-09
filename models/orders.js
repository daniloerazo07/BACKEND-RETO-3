import { prisma } from '../config/prisma.js';
import { recipeInclude } from './products.js';

const newest = [{ fecha: 'desc' }, { id: 'desc' }];
const activeCustomer = { estado: 'ACTIVO', usuarioRolList: { some: { rolId: 'CLI', estado: 'A', rol: { estado: 'A' } } } };
const orderInclude = {
  detallePedidoList: { include: { producto: { include: recipeInclude } }, orderBy: { productoId: 'asc' } },
  historialEstadoPedidoList: { orderBy: newest },
  pagoList: { orderBy: { id: 'desc' } },
  entrega: true,
  factura: { select: { id: true, estado: true } },
  usuario: { select: { nombre: true, apellido: true, correo: true } }
};

export const findOrder = (id, db = prisma) => db.pedido.findUnique({ where: { id }, include: orderInclude });
export const findCustomer = (id, db = prisma) => db.usuario.findFirst({ where: { id, ...activeCustomer }, select: { id: true } });
export function listCustomers({ skip, take }) {
  return Promise.all([
    prisma.usuario.findMany({ where: activeCustomer, skip, take, orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }, { id: 'asc' }],
      select: { id: true, nombre: true, apellido: true, telefono: true } }),
    prisma.usuario.count({ where: activeCustomer })
  ]);
}
export const orderProducts = (db, ids) => db.producto.findMany({ where: { id: { in: ids }, estado: 'A' }, include: recipeInclude });
export const createOrder = (db, data) => db.pedido.create({ data, include: orderInclude });
export const addHistory = (db, data) => db.historialEstadoPedido.create({ data });
export const updateDelivery = (db, pedidoId, fechaReal) => db.entrega.update({
  where: { pedidoId }, data: { fechaReal }
});
export const addPayment = (db, data) => db.pago.create({ data });
export const changePayment = (db, id, data) => db.pago.update({ where: { id }, data });
export const closePendingPayments = (db, pedidoId) => db.pago.updateMany({
  where: { pedidoId, estado: 'PENDIENTE' }, data: { estado: 'CANCELADO' }
});
export const annulInvoice = (db, pedidoId) => db.factura.updateMany({
  where: { pedidoId, estado: 'EMITIDA' }, data: { estado: 'ANULADA' }
});

export async function orderIdsByStatus(status) {
  const rows = await prisma.$queryRaw`
    SELECT ped_numero FROM (
      SELECT DISTINCT ON (ped_numero) ped_numero, his_estado
      FROM historial_estado_pedido
      ORDER BY ped_numero, his_fecha DESC, his_numero DESC
    ) AS ultimo
    WHERE his_estado = ${status}
  `;
  return rows.map(row => row.ped_numero);
}

export function listOrders(where, { skip, take }) {
  return Promise.all([
    prisma.pedido.findMany({ where, skip, take, orderBy: newest, include: orderInclude }),
    prisma.pedido.count({ where })
  ]);
}

export function getInvoice(where) {
  return prisma.factura.findUnique({
    where, include: { detalleFacturaList: { orderBy: { productoId: 'asc' } },
      pedido: { select: { usuarioId: true, costoEnvio: true } } }
  });
}
export const createInvoice = (db, data) => db.factura.create({ data, include: { detalleFacturaList: true } });

export function listDeliveries(where, { skip, take }) {
  return Promise.all([
    prisma.entrega.findMany({ where, skip, take, orderBy: [{ fechaProgramada: 'asc' }, { pedidoId: 'asc' }] }),
    prisma.entrega.count({ where })
  ]);
}

export function listPayments({ skip, take }) {
  return Promise.all([
    prisma.pago.findMany({ skip, take, orderBy: newest, select: {
      id: true, pedidoId: true, metodo: true, estado: true, monto: true, fecha: true, fechaConfirmacion: true,
      referencia: true, observacion: true, pedido: { select: { usuario: { select: { nombre: true, apellido: true } } } }
    } }),
    prisma.pago.count()
  ]);
}

export function listInvoices(where, { skip, take }) {
  return Promise.all([
    prisma.factura.findMany({ where, skip, take, orderBy: newest, select: {
      id: true, pedidoId: true, fecha: true, subtotal: true, iva: true, total: true, estado: true
    } }),
    prisma.factura.count({ where })
  ]);
}
