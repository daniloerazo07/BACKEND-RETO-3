import { Router } from 'express';
import { body } from 'express-validator';
import * as controller from '../controllers/operations.js';
import { allow, authenticated } from '../middleware/session.js';
import { validated } from '../middleware/security.js';
import { choice, codeField, codePattern, decimal, integer, text } from '../validators/common.js';
import { componentFields, purchaseFields, rucField, vendorFields } from '../validators/operations.js';
import { fail } from '../utils/http.js';

const admin = allow('ADM');
const operator = allow('EMP', 'ADM');
const id = pattern => (req, _res, next) => {
  if (!pattern.test(req.params.id)) fail(400, 'El identificador no es válido.');
  next();
};
const ruc = id(/^\d{13}$/);
const lotId = /^[A-Z0-9][A-Z0-9-]{0,19}$/;
const componentId = id(codePattern);

export const componentRoutes = Router();
componentRoutes.use(authenticated, operator);
componentRoutes.get('/', controller.components);
componentRoutes.post('/', admin, ...validated(codeField('id'), ...componentFields()), controller.createComponent);
componentRoutes.put('/:id', admin, componentId, ...validated(...componentFields()), controller.updateComponent);
componentRoutes.patch('/:id/vida-util', admin, componentId, ...validated(integer('diasVidaUtil')), controller.updateComponent);
componentRoutes.delete('/:id', admin, componentId, controller.deactivateComponent);

export const vendorRoutes = Router();
vendorRoutes.use(authenticated, operator);
vendorRoutes.get('/', controller.vendors);
vendorRoutes.post('/', ...validated(rucField('id'), ...vendorFields()), controller.createVendor);
vendorRoutes.put('/:id', ruc, ...validated(...vendorFields()), controller.updateVendor);
vendorRoutes.delete('/:id', admin, ruc, controller.deactivateVendor);
vendorRoutes.put('/:id/componentes', ruc, ...validated(
  body('componentes').isArray({ max: 100 }).bail().custom(values =>
    values.every(value => typeof value === 'string' && codePattern.test(value))
  ).withMessage('Selecciona los componentes por código.')
), controller.vendorComponents);

export const purchaseRoutes = Router();
purchaseRoutes.use(authenticated, operator);
purchaseRoutes.get('/', controller.purchases);
purchaseRoutes.get('/:id', id(/^[A-Z0-9][A-Z0-9-]{0,14}$/), controller.readPurchase);
purchaseRoutes.post('/', ...validated(...purchaseFields()), controller.createPurchase);
purchaseRoutes.patch('/:id', id(/^[A-Z0-9][A-Z0-9-]{0,14}$/), ...validated(
  rucField('proveedorId').optional(), choice('estado', ['REGISTRADA', 'ANULADA']).optional(),
  text('observacion', 0, 500, true), body('lotes').optional().isArray({ max: 600 }),
  body('lotes.*.id').isString().matches(lotId), decimal('lotes.*.cantidad', 0.01)
), controller.revisePurchase);

export const inventoryRoutes = Router();
inventoryRoutes.use(authenticated, operator);
inventoryRoutes.get('/lotes', controller.lots);
inventoryRoutes.get('/movimientos', controller.movements);
inventoryRoutes.get('/reservas', controller.reservations);
inventoryRoutes.get('/alertas', controller.stockAlerts);
inventoryRoutes.patch('/lotes/:id/observacion', id(lotId), ...validated(text('observacion', 0, 300)), controller.noteLot);
inventoryRoutes.patch('/movimientos/:id/observacion', id(/^[1-9]\d{0,9}$/), ...validated(text('observacion', 0, 50)), controller.noteMovement);
inventoryRoutes.post('/caducidades', ...validated(), controller.expirations);
inventoryRoutes.post('/ajustes', ...validated(
  body('loteId').isString().bail().matches(lotId), decimal('cantidad', 0.01), text('motivo', 1, 300),
  choice('tipo', ['DETERIORO', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO'])
), controller.adjust);
