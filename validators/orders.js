import { body } from 'express-validator';
import {
  choice, codeField, dateField, decimal, emailField, integer, phoneField, telephonePattern, text
} from './common.js';
import { fail } from '../utils/http.js';

export const methods = ['TARJETA'];
export const timeSlots = ['MANANA', 'TARDE', 'NOCHE'];
const deliveryFields = new Set([
  'tipo', 'fechaProgramada', 'franja', 'instruccion', 'direccionId', 'nombreDestinatario', 'telefonoDestinatario'
]);

export const checkoutFields = () => [
  choice('metodoPago', methods), text('observacion', 0, 500, true),
  decimal('totalCotizado', 0, 99999999.99).optional(),
  body('entrega').isObject({ strict: true }).bail().custom(value => Object.keys(value).every(key => deliveryFields.has(key)))
    .withMessage('Revisa los campos de entrega.'),
  choice('entrega.tipo', ['DOMICILIO']), dateField('entrega.fechaProgramada'),
  choice('entrega.franja', timeSlots).optional(), text('entrega.instruccion', 0, 500, true),
  integer('entrega.direccionId', 2147483647).optional(), text('entrega.nombreDestinatario', 1, 100, true),
  text('entrega.telefonoDestinatario', 7, 15, true).matches(telephonePattern).withMessage('Ingresa un teléfono válido.'),
  body('dedicatorias').optional().isArray({ max: 100 }).bail().custom(value => value.every(row =>
    row && typeof row === 'object' && !Array.isArray(row) && Object.keys(row).every(key => ['productoId', 'mensaje'].includes(key))
  )).withMessage('Revisa las dedicatorias del pedido.'),
  codeField('dedicatorias.*.productoId'), text('dedicatorias.*.mensaje', 1, 250)
];

export const invoiceFields = () => [
  body('identificacion').isString().bail().matches(/^(?:\d{10}|\d{13})$/).withMessage('Usa una identificación de 10 o 13 dígitos.'),
  text('nombreRazonSocial', 1, 150), text('direccion', 1, 250),
  emailField('correo').optional(), phoneField('telefono')
];

export function orderId(req, _res, next) {
  if (!/^[A-Z0-9][A-Z0-9-]{0,14}$/.test(req.params.id)) fail(400, 'El número de pedido no es válido.');
  next();
}

export function paymentId(req, _res, next) {
  const value = req.params.pagoId;
  if (!/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2147483647) fail(400, 'El número de pago no es válido.');
  req.paymentId = Number(value);
  next();
}
