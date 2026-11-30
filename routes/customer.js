import { Router } from 'express';
import * as controller from '../controllers/customer.js';
import { authenticated, allow } from '../middleware/session.js';
import { validated } from '../middleware/security.js';
import { choice, codeField, integer, text } from '../validators/common.js';

export const cartRoutes = Router();
cartRoutes.use(authenticated, allow('CLI'));
cartRoutes.get('/', controller.readCart);
cartRoutes.post('/items', ...validated(codeField('productoId'), integer('cantidad')), controller.addLine);
cartRoutes.put('/items/:productoId', controller.cartId, ...validated(integer('cantidad')), controller.updateLine);
cartRoutes.delete('/items/:productoId', controller.cartId, controller.deleteLine);
cartRoutes.delete('/', controller.clearCart);

export const addressRoutes = Router();
addressRoutes.use(authenticated, allow('CLI'));
const fields = () => [
  text('alias', 0, 30, true), text('provincia', 1, 60), text('ciudad', 1, 60),
  text('sector', 0, 80, true), text('callePrincipal', 1, 120), text('calleSecundaria', 0, 120, true),
  text('numeroDomicilio', 0, 20, true), text('referencia', 0, 250, true),
  choice('principal', ['S', 'N']).optional()
];
addressRoutes.get('/', controller.listAddresses);
addressRoutes.post('/', ...validated(...fields()), controller.createAddress);
addressRoutes.put('/:id', controller.addressId, ...validated(...fields()), controller.updateAddress);
addressRoutes.delete('/:id', controller.addressId, controller.deleteAddress);
