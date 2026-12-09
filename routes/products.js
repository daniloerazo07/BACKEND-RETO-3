import { Router } from 'express';
import { body } from 'express-validator';
import * as controller from '../controllers/products.js';
import { authenticated, allow } from '../middleware/session.js';
import { validated } from '../middleware/security.js';
import { productFields, recipeFields, validateProductId } from '../validators/products.js';

export const productRoutes = Router();
productRoutes.get('/', controller.list);
productRoutes.get('/reabastecidos', authenticated, allow('ADM'), controller.restockOffers);
productRoutes.get('/:id/disponibilidad', validateProductId, controller.availability);
productRoutes.get('/:id', validateProductId, controller.read);
productRoutes.post('/', authenticated, allow('ADM'), ...validated(...productFields(), ...recipeFields()), controller.create);
productRoutes.put('/:id', authenticated, allow('ADM'), validateProductId, ...validated(...productFields()), controller.edit);
productRoutes.put('/:id/receta', authenticated, allow('ADM'), validateProductId, ...validated(...recipeFields()), controller.recipe);
productRoutes.patch('/:id/reactivacion', authenticated, allow('ADM'), validateProductId,
  ...validated(body('aceptar').custom(value => typeof value === 'boolean')), controller.decideRestock);
productRoutes.delete('/:id', authenticated, allow('ADM'), validateProductId, controller.deactivate);
