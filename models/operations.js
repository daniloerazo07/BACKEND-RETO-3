import { prisma } from '../config/prisma.js';

export const vendors = () => prisma.proveedor.findMany({
  orderBy: { razonSocial: 'asc' },
  include: {
    proveedorComponenteList: { select: { componenteId: true, estado: true } },
    compraList: {
      where: { estado: 'REGISTRADA' }, select: { fecha: true }, orderBy: { fecha: 'asc' }, take: 1
    }
  }
});
export const createVendor = data => prisma.proveedor.create({ data });
export const editVendor = (id, data) => prisma.proveedor.update({ where: { id }, data });
export const vendor = (db, id) => db.proveedor.findUnique({ where: { id }, include: { proveedorComponenteList: true } });
export const cancelVendorComponents = (db, proveedorId) => db.proveedorComponente.updateMany({
  where: { proveedorId }, data: { estado: 'I' }
});

export const setVendorComponent = (db, proveedorId, componenteId) => db.proveedorComponente.upsert({
  where: { proveedorId_componenteId: { proveedorId, componenteId } },
  update: { estado: 'A' }, create: { proveedorId, componenteId }
});

const purchaseInclude = { detalleCompraList: { include: {
  componente: { select: { nombre: true, unidad: true } },
  loteList: { include: { movimientoInventarioList: { where: { tipo: { in: ['COMPRA', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO'] } } } } }
} }, proveedor: { select: { id: true, razonSocial: true } } };

export const purchase = (id, db = prisma) => db.compra.findUnique({ where: { id }, include: purchaseInclude });
export const purchases = ({ skip, take }) => Promise.all([
  prisma.compra.findMany({ skip, take, orderBy: [{ fechaRegistro: 'desc' }, { id: 'desc' }], include: purchaseInclude }),
  prisma.compra.count()
]);
export const createPurchase = (db, data) => db.compra.create({ data, include: purchaseInclude });

export const listReservations = (where, { skip, take }) => Promise.all([
  prisma.reservaInventario.findMany({ where, skip, take, orderBy: [{ fecha: 'desc' }, { pedidoId: 'asc' }, { componenteId: 'asc' }] }),
  prisma.reservaInventario.count({ where })
]);

export async function summary() {
  const [productos, componentes, pedidos, facturas, ventas] = await Promise.all([
    prisma.producto.count({ where: { estado: 'A' } }),
    prisma.componente.count({ where: { estado: 'A' } }),
    prisma.pedido.count(),
    prisma.factura.count({ where: { estado: 'EMITIDA' } }),
    prisma.factura.aggregate({ where: { estado: 'EMITIDA' }, _sum: { total: true } })
  ]);
  return { productos, componentes, pedidos, facturas, ventasFacturadas: Number(ventas._sum.total ?? 0) };
}
