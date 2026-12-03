import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { fail, pageResponse } from '../utils/http.js';
import { calendarDate } from '../utils/domain.js';

const groups = new Map([
  ['Cuentas', ['usuario', 'rol', 'usuario_rol', 'direccion']],
  ['Catálogo', ['producto', 'componente', 'producto_componente']],
  ['Compras', ['proveedor', 'proveedor_componente', 'compra', 'detalle_compra']],
  ['Inventario', ['lote', 'movimiento_inventario', 'reserva_inventario']],
  ['Pedidos', ['detalle_carrito', 'pedido', 'detalle_pedido', 'historial_estado_pedido']],
  ['Pagos y entregas', ['pago', 'entrega', 'factura', 'detalle_factura']]
]);

const allowed = new Map([...groups].flatMap(([group, names]) => names.map(name => [name, group])));
const labels = {
  usuario: 'Usuarios', rol: 'Roles', usuario_rol: 'Asignación de roles', direccion: 'Direcciones y ciudades',
  producto: 'Arreglos', componente: 'Componentes e inventario', producto_componente: 'Recetas',
  proveedor: 'Proveedores', proveedor_componente: 'Insumos por proveedor', compra: 'Compras y recepción',
  detalle_compra: 'Detalles de compra', lote: 'Lotes y caducidad', movimiento_inventario: 'Kardex',
  reserva_inventario: 'Reservas de stock', detalle_carrito: 'Carritos', pedido: 'Pedidos y producción',
  detalle_pedido: 'Arreglos por pedido', historial_estado_pedido: 'Historial de pedidos', pago: 'Pagos',
  entrega: 'Entregas', factura: 'Facturas', detalle_factura: 'Detalles de factura'
};
export const tables = () => [...allowed].map(([tabla, grupo]) => ({ tabla, grupo, etiqueta: labels[tabla] }));

function modelFor(name) {
  if (!allowed.has(name)) fail(404, 'La tabla no está disponible.');
  const model = Prisma.dmmf.datamodel.models.find(item => item.dbName === name);
  const fields = model.fields.filter(field => field.kind === 'scalar' && field.name !== 'claveHash');
  const idCampos = model.primaryKey?.fields ?? fields.filter(field => field.isId).map(field => field.name);
  const columns = fields.map(({ name, dbName, type, isRequired, hasDefaultValue }) => ({
    campo: name, columna: dbName, tipo: type, requerido: isRequired, autogenerado: hasDefaultValue
  }));
  const select = Object.fromEntries(fields.map(field => [field.name, true]));
  const delegate = prisma[model.name[0].toLowerCase() + model.name.slice(1)];
  const referencias = model.fields.filter(field => field.kind === 'object' && field.relationFromFields?.length).map(field => ({
    tabla: Prisma.dmmf.datamodel.models.find(parent => parent.name === field.type).dbName,
    campos: field.relationFromFields, destino: field.relationToFields
  }));
  return { fields, idCampos, columns, referencias, select, delegate };
}

export function metadata(name) {
  const { idCampos, columns, referencias } = modelFor(name);
  return { tabla: name, idCampos, columnas: columns, referencias };
}

function convert(field, value) {
  if (typeof value !== 'string' || value.length > 500) fail(400, 'El valor del filtro no es válido.');
  if (field.type === 'Int') {
    if (!/^\d{1,10}$/.test(value) || Number(value) > 2147483647) fail(400, 'El valor debe ser un entero válido.');
    return Number(value);
  }
  if (field.type === 'Decimal') {
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) fail(400, 'El valor debe ser un decimal válido.');
    return value;
  }
  if (field.type === 'DateTime') return calendarDate(value);
  return value;
}

export async function list(name, query, page) {
  const { fields, idCampos, select, delegate } = modelFor(name);
  const where = {};
  for (const [key, value] of Object.entries(query)) {
    if (['page', 'limit'].includes(key)) continue;
    const field = fields.find(item => item.name === key);
    if (!field) fail(400, 'El campo de filtro no está disponible.');
    where[key] = convert(field, value);
  }
  const [data, total] = await Promise.all([
    delegate.findMany({ where, skip: page.skip, take: page.take, select, orderBy: idCampos.map(key => ({ [key]: 'asc' })) }),
    delegate.count({ where })
  ]);
  return pageResponse(data, total, page);
}

export async function row(name, id) {
  const { fields, idCampos, select, delegate } = modelFor(name);
  const parts = id.split('~');
  if (parts.length !== idCampos.length || parts.some(part => !part)) fail(400, 'Clave primaria no válida.');
  const where = Object.fromEntries(idCampos.map((key, index) => [key, convert(fields.find(field => field.name === key), parts[index])]));
  const record = await delegate.findFirst({ where, select });
  if (!record) fail(404, 'El registro no existe.');
  return record;
}
