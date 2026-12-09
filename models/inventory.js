import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { expirationDate } from '../utils/flowers.js';
import { money, today } from '../utils/domain.js';

const entry = new Set(['COMPRA', 'AJUSTE_POSITIVO']);
const zero = money();

export async function inventorySnapshot(db = prisma, ids) {
  if (ids?.length === 0) return { lots: [], components: new Map() };
  const where = ids ? { componenteId: { in: ids } } : {};
  const [lots, movements, reserves] = await Promise.all([
    db.lote.findMany({ where, include: { detalleCompra: { select: { componente: { select: {
      nombre: true, tipo: true, perecible: true, diasVidaUtil: true
    } } } } } }),
    db.movimientoInventario.groupBy({
      by: ['loteId', 'tipo'], where: { lote: where }, _sum: { cantidad: true }
    }),
    db.reservaInventario.groupBy({
      by: ['componenteId'], where: { ...where, estado: 'ACTIVA' }, _sum: { cantidad: true }
    })
  ]);
  const balances = new Map();
  for (const row of movements) {
    const previous = balances.get(row.loteId) ?? zero;
    balances.set(row.loteId, entry.has(row.tipo) ? previous.plus(row._sum.cantidad) : previous.minus(row._sum.cantidad));
  }

  const reserved = new Map(reserves.map(row => [row.componenteId, row._sum.cantidad]));
  const components = new Map();
  const cutoff = today();
  for (const lot of lots) {
    const limit = expirationDate(lot.detalleCompra.componente, lot.fechaIngreso);
    lot.fechaCaducidadRegistrada = lot.fechaCaducidad;
    lot.fechaCaducidad = limit && lot.fechaCaducidad && lot.fechaCaducidad < limit ? lot.fechaCaducidad : limit;
    delete lot.detalleCompra;
    lot.saldo = balances.get(lot.id) ?? zero;
    lot.utilizable = lot.estado === 'ACTIVO' && (!lot.fechaCaducidad || lot.fechaCaducidad >= cutoff);
    const stock = components.get(lot.componenteId) ?? { fisico: zero, utilizable: zero };
    stock.fisico = stock.fisico.plus(lot.saldo);
    if (lot.utilizable) stock.utilizable = stock.utilizable.plus(lot.saldo);
    components.set(lot.componenteId, stock);
  }
  for (const id of new Set([...reserved.keys(), ...components.keys(), ...(ids ?? [])])) {
    const stock = components.get(id) ?? { fisico: zero, utilizable: zero };
    stock.reservado = reserved.get(id) ?? zero;
    stock.disponible = Prisma.Decimal.max(0, stock.utilizable.minus(stock.reservado));
    stock.deficit = Prisma.Decimal.max(0, stock.reservado.minus(stock.utilizable));
    components.set(id, stock);
  }
  // Las recepciones antiguas pueden tener una fecha registrada más larga que la vida útil de la especie.
  const expiry = lot => lot.fechaCaducidad?.valueOf() ?? Infinity;
  lots.sort((a, b) => expiry(a) - expiry(b) || a.fechaIngreso - b.fechaIngreso || a.id.localeCompare(b.id));
  return { lots, components };
}

export const components = (db = prisma) => db.componente.findMany({ orderBy: { nombre: 'asc' } });
export const findComponents = (db, ids) => db.componente.findMany({ where: { id: { in: ids } } });
export const newComponent = data => prisma.componente.create({ data });
export const component = (db, id) => db.componente.findUnique({ where: { id } });
export const editComponent = (db, id, data) => db.componente.update({ where: { id }, data });
export const recalculateLotExpirations = (db, componenteId, diasVidaUtil) => db.$executeRaw`
  UPDATE lote SET lot_fecha_caducidad = lot_fecha_ingreso + ${diasVidaUtil}::int
  WHERE cmp_codigo = ${componenteId}
`;
export const activeRecipes = (db, componenteId) => db.productoComponente.count({
  where: { componenteId, producto: { estado: 'A' } }
});
export const lotCount = (db, componenteId) => db.lote.count({ where: { componenteId } });
export const reserve = (db, data) => db.reservaInventario.createMany({ data });
export const activeReservations = (db, pedidoId) => db.reservaInventario.findMany({
  where: { pedidoId, estado: 'ACTIVA' }, orderBy: { componenteId: 'asc' }
});
export const updateReservations = (db, pedidoId, estado) => db.reservaInventario.updateMany({
  where: { pedidoId, estado: 'ACTIVA' }, data: { estado }
});
export const addMovements = (db, data) => db.movimientoInventario.createMany({ data });
export const lot = (db, id) => db.lote.findUnique({ where: { id } });

export async function listMovements(where, { skip, take }) {
  return Promise.all([
    prisma.movimientoInventario.findMany({ where, skip, take, orderBy: { id: 'desc' } }),
    prisma.movimientoInventario.count({ where })
  ]);
}
