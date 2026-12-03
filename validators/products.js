import { body } from 'express-validator';
import { choice, codeField, codePattern, decimal, text } from './common.js';
import { fail } from '../utils/http.js';

export function validateProductId(req, _res, next) {
  if (!codePattern.test(req.params.id)) fail(400, 'El código de arreglo no es válido.');
  next();
}

function validImage(value) {
  if (/^assets\/img\/[\w-]+\.(jpg|jpeg|png|webp|avif)$/i.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const productFields = () => [
  text('nombre', 2, 100), text('descripcion', 0, 500, true),
  decimal('precio', 0.01), text('imagen', 0, 500, true)
    .custom(value => value === '' || validImage(value)).withMessage('Usa una imagen local del catálogo o una URL HTTPS.')
    .customSanitizer(value => value || null),
  choice('estado', ['A', 'I']).optional(),
  body('categorias').optional().isArray({ max: 20 }).bail().custom(items =>
    items.every(id => typeof id === 'string' && /^[a-z0-9_-]{1,40}$/.test(id)))
    .withMessage('Selecciona ocasiones válidas.')
];
export const recipeFields = () => [
  body('receta').isArray({ min: 1, max: 30 }).withMessage('Agrega entre 1 y 30 componentes.')
    .bail().custom(value => value.every(row => row && typeof row === 'object'
      && !Array.isArray(row) && Object.keys(row).every(key => ['componenteId', 'cantidad'].includes(key))))
    .withMessage('Cada componente requiere código y cantidad.'),
  codeField('receta.*.componenteId'), decimal('receta.*.cantidad', 0.01, 99999)
];
