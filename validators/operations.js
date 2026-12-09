import { body } from 'express-validator';
import { choice, codeField, dateField, decimal, emailField, integer, phoneField, text } from './common.js';

export const componentTypes = ['FLOR', 'FOLLAJE', 'INSUMO', 'ENVOLTURA', 'DECORACION'];
export const units = ['TALLO', 'UNIDAD', 'METRO', 'PAQUETE'];

export const componentFields = () => [
  text('nombre', 1, 80), text('descripcion', 0, 250, true), choice('tipo', componentTypes),
  choice('unidad', units), choice('perecible', ['S', 'N']), decimal('stockMinimo'),
  integer('diasVidaUtil').optional(),
  choice('estado', ['A', 'I']).optional()
];

export const vendorFields = () => [
  text('razonSocial', 1, 150), text('contacto', 0, 100, true), phoneField('telefono'),
  emailField('correo').optional(), text('direccion', 0, 250, true)
];
export const rucField = field => body(field).isString().bail().matches(/^\d{13}$/).withMessage('Ingresa 13 dígitos.');

const importRows = (field, properties, max = 30) => body(field).isArray({ min: 1, max }).bail()
  .custom(rows => rows.every(row => row && typeof row === 'object' && !Array.isArray(row)
    && Object.keys(row).every(key => properties.includes(key))))
  .withMessage('Ingresa datos válidos de recepción.');

export const purchaseFields = () => [
  rucField('proveedorId'), dateField('fecha'), text('numeroDocumento', 0, 30, true), text('observacion', 0, 500, true),
  importRows('detalles', ['componenteId', 'precioUnitario', 'lotes']),
  codeField('detalles.*.componenteId'), decimal('detalles.*.precioUnitario'),
  importRows('detalles.*.lotes', ['id', 'cantidad', 'fechaCaducidad', 'observacion'], 20),
  body('detalles.*.lotes.*.id').optional().isString().bail().matches(/^[A-Z0-9][A-Z0-9-]{0,19}$/),
  decimal('detalles.*.lotes.*.cantidad', 0.01), dateField('detalles.*.lotes.*.fechaCaducidad').optional(),
  text('detalles.*.lotes.*.observacion', 0, 300, true)
];
