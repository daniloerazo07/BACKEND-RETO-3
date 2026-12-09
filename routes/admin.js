import { Router } from 'express';
import { body } from 'express-validator';
import * as admin from '../controllers/admin.js';
import { adminList } from '../controllers/products.js';
import { summary } from '../controllers/operations.js';
import { allow, authenticated } from '../middleware/session.js';
import { validated } from '../middleware/security.js';
import { createCity } from '../controllers/customer.js';
import { choice, decimal, registerFields, text } from '../validators/common.js';
import { fail } from '../utils/http.js';

export const adminRoutes = Router();
adminRoutes.use(authenticated, allow('ADM', 'EMP'));
adminRoutes.get('/resumen', summary);
adminRoutes.get('/productos', adminList);
adminRoutes.use(allow('ADM'));
adminRoutes.get('/configuracion-comercial', admin.businessSettings);
adminRoutes.put('/configuracion-comercial', ...validated(
  decimal('ivaPorcentaje', 0, 100)
), admin.updateBusinessSettingsController);
adminRoutes.put('/tarifas-envio', ...validated(
  text('provincia', 1, 60), decimal('tarifa', 0, 99999)
), admin.saveShippingRate);
const roleFields = () => body('roles').isArray({ min: 1, max: 3 }).bail().custom(values =>
  new Set(values).size === values.length && values.every(value => ['CLI', 'ADM', 'EMP'].includes(value))
).withMessage('Selecciona entre uno y tres roles diferentes.');

function validId(req, _res, next) {
  if (!/^\d{10}$/.test(req.params.id)) fail(400, 'La cédula no es válida.');
  next();
}

adminRoutes.post('/ciudades', ...validated(text('provincia', 1, 60), text('ciudad', 1, 60)), createCity);
adminRoutes.post('/provincias', ...validated(text('provincia', 2, 60)), admin.createProvince);
adminRoutes.post('/ocasiones', ...validated(text('nombre', 2, 60), text('detalle', 0, 120, true)), admin.createOccasion);
adminRoutes.get('/roles', admin.listRoles);
adminRoutes.get('/usuarios', admin.listUsers);
adminRoutes.post('/usuarios', ...validated(...registerFields(), roleFields()), admin.createUser);
adminRoutes.patch('/usuarios/:id/estado', validId, ...validated(choice('estado', ['ACTIVO', 'INACTIVO', 'BLOQUEADO'])), admin.state);
adminRoutes.put('/usuarios/:id/roles', validId, ...validated(roleFields()), admin.roles);
adminRoutes.get('/tablas', admin.listTables);
adminRoutes.get('/tablas/:tabla/meta', admin.meta);
adminRoutes.get('/tablas/:tabla', admin.table);
adminRoutes.get('/tablas/:tabla/:id', admin.row);
