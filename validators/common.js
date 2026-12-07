import { body } from 'express-validator';

export const codePattern = /^[A-Z0-9][A-Z0-9_-]{0,9}$/;
export const telephonePattern = /^\+?\d{7,14}$/;
// eslint-disable-next-line no-control-regex
const plainText = /^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]*$/u;

export function text(field, min, max, optional = false) {
  let chain = body(field);
  if (optional) chain = chain.optional({ values: 'null' });
  return chain.isString().withMessage('Ingresa texto.').bail().trim()
    .isLength({ min, max }).withMessage('Usa entre ' + min + ' y ' + max + ' caracteres.')
    .matches(plainText).withMessage('Usa texto sin etiquetas ni caracteres de control.');
}

export const codeField = field => body(field).isString().bail().matches(codePattern)
  .withMessage('Usa un código de hasta 10 letras mayúsculas, números o guiones.');
export const integer = (field, max = 99999) => body(field)
  .custom(value => Number.isInteger(value) && value >= 1 && value <= max)
  .withMessage('Ingresa una cantidad entera entre 1 y ' + max + '.');
export const decimal = (field, min = 0, max = 99999999.99) => body(field).custom(value =>
  typeof value === 'number' && Number.isFinite(value)
  && value >= min && value <= max && /^\d+(\.\d{1,2})?$/.test(String(value))
).withMessage('Ingresa un valor válido con hasta dos decimales.');
export const choice = (field, values) => body(field).isString().bail()
  .isIn(values).withMessage('Selecciona una opción válida.');
export const dateField = field => body(field).isString().bail()
  .matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Ingresa una fecha válida.');
export const emailField = field => body(field).isString().bail().trim()
  .isLength({ max: 150 }).bail().isEmail().withMessage('Ingresa un correo válido.')
  .customSanitizer(value => value.toLowerCase());
export const idField = body('cedula').isString().bail().matches(/^\d{10}$/)
  .withMessage('Ingresa 10 dígitos.');
export const phoneField = field => body(field).optional({ values: 'falsy' }).isString().bail().trim()
  .matches(telephonePattern).withMessage('Ingresa un teléfono válido.');
export const passwordField = minimum => body('password').isString().bail()
  .custom(value => Buffer.byteLength(value, 'utf8') <= 72 && value.length >= minimum)
  .withMessage('La contraseña debe tener al menos ' + minimum + ' caracteres y hasta 72 bytes.');
export const registerFields = () => [
  idField, text('nombre', 1, 60), text('apellido', 1, 60), emailField('correo'),
  phoneField('telefono'), passwordField(8).matches(/^(?=.*\p{L})(?=.*\d)/u)
    .withMessage('Usa letras y números en tu contraseña.')
];
