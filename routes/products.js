import { Router } from 'express';
import * as controller from '../controllers/products.js';
import { authenticated, allow } from '../middleware/session.js';
import { validated } from '../middleware/security.js';
import { codeField } from '../validators/common.js';
import { productFields, recipeFields, validateProductId } from '../validators/products.js';

export const productRoutes = Router();
productRoutes.get('/', controller.list);
productRoutes.get('/:id/disponibilidad', validateProductId, controller.availability);
productRoutes.get('/:id', validateProductId, controller.read);
productRoutes.post('/', authenticated, allow('ADM'), ...validated(codeField('id'), ...productFields(), ...recipeFields()), controller.create);
productRoutes.put('/:id', authenticated, allow('ADM'), validateProductId, ...validated(...productFields()), controller.edit);
productRoutes.put('/:id/receta', authenticated, allow('ADM'), validateProductId, ...validated(...recipeFields()), controller.recipe);
productRoutes.delete('/:id', authenticated, allow('ADM'), validateProductId, controller.deactivate);
