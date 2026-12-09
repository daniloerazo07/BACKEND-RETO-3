import { Router } from 'express';
import { body } from 'express-validator';
import * as controller from '../controllers/orders.js';
import { allow, authenticated } from '../middleware/session.js';
import { validated } from '../middleware/security.js';
import { choice, text } from '../validators/common.js';
import { checkoutFields, invoiceFields, methods, orderId, paymentId, registerOrderFields } from '../validators/orders.js';

const customer = allow('CLI');
const operator = allow('EMP', 'ADM');
const orderReader = allow('CLI', 'EMP', 'ADM');

export const orderRoutes = Router();
orderRoutes.use(authenticated);
orderRoutes.get('/mis-pedidos', customer, controller.own);
orderRoutes.get('/clientes', operator, controller.customers);
orderRoutes.get('/clientes/:id/direcciones', operator, controller.customerAddresses);
orderRoutes.get('/', operator, controller.list);
orderRoutes.post('/', customer, ...validated(...checkoutFields()), controller.create);
orderRoutes.post('/registro', operator, ...validated(...registerOrderFields()), controller.register);
orderRoutes.get('/:id', orderReader, orderId, controller.read);
orderRoutes.get('/:id/historial', orderReader, orderId, controller.history);
orderRoutes.get('/:id/produccion', operator, orderId, controller.production);
orderRoutes.get('/:id/entrega', orderReader, orderId, controller.delivery);
orderRoutes.patch('/:id/recibir', customer, orderId, ...validated(), controller.receive);
orderRoutes.patch('/:id/cancelar', orderReader, orderId,
  ...validated(text('motivo', 1, 160, true), text('referenciaReversion', 1, 80, true)), controller.cancel);
orderRoutes.patch('/:id/estado', operator, orderId, ...validated(
  choice('estado', ['EN_PREPARACION', 'LISTO_ENVIO', 'ENVIADO', 'ENTREGADO']),
  text('observacion', 0, 300, true), body('efectivoRecibido').optional().custom(value => typeof value === 'boolean')
), controller.status);
orderRoutes.post('/:id/pagos', customer, orderId, ...validated(choice('metodo', methods)), controller.retry);
orderRoutes.patch('/:id/pagos/:pagoId/referencia', customer, orderId, paymentId, ...validated(text('referencia', 1, 100)), controller.report);
orderRoutes.patch('/:id/pagos/:pagoId/confirmar', operator, orderId, paymentId, ...validated(), controller.confirm);
orderRoutes.patch('/:id/pagos/:pagoId/rechazar', operator, orderId, paymentId, ...validated(text('motivo', 1, 300)), controller.reject);
orderRoutes.post('/:id/factura', operator, orderId, ...validated(...invoiceFields()), controller.invoice);
orderRoutes.get('/:id/factura', orderReader, orderId, controller.orderInvoice);

export const invoiceRoutes = Router();
invoiceRoutes.use(authenticated);
invoiceRoutes.get('/', operator, controller.invoices);
invoiceRoutes.get('/:id', orderReader, controller.readInvoice);
invoiceRoutes.patch('/:id/anular', operator, ...validated(), controller.annul);

export const deliveryRoutes = Router();
deliveryRoutes.get('/', authenticated, operator, controller.deliveries);

export const paymentRoutes = Router();
paymentRoutes.get('/', authenticated, operator, controller.payments);
