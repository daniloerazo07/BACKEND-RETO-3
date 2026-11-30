import 'dotenv/config';

function origin(value) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.origin !== value) {
    throw new Error('Configura los orígenes CORS sin rutas ni barra final.');
  }
  return url.origin;
}

function decimalSetting(key, fallback, max) {
  const value = process.env[key] ?? fallback;
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(value) || Number(value) > max) {
    throw new Error(key + ' debe ser un importe válido de hasta dos decimales.');
  }
  return value;
}

function databaseUrl() {
  if (!process.env.DATABASE_URL) throw new Error('Configura DATABASE_URL en el entorno.');
  let url;
  try {
    url = new URL(process.env.DATABASE_URL);
  } catch {
    throw new Error('DATABASE_URL debe ser una URL de PostgreSQL válida.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL debe usar PostgreSQL.');
  }
  const schema = process.env.DATABASE_SCHEMA;
  if (schema) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(schema)) throw new Error('DATABASE_SCHEMA no es válido.');
    url.searchParams.set('schema', schema);
  }
  return url.href;
}

const port = Number(process.env.PORT ?? 5050);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT no es válido.');

const production = process.env.NODE_ENV === 'production';
const ownOrigins = process.env.RENDER_EXTERNAL_URL
  ? [origin(process.env.RENDER_EXTERNAL_URL)]
  : ['http://localhost:' + port, 'http://127.0.0.1:' + port];
const externalOrigins = (process.env.CORS_ORIGINS ?? '')
  .split(',').map(value => value.trim()).filter(Boolean).map(origin);
if (production && externalOrigins.some(value => !value.startsWith('https://'))) {
  throw new Error('CORS_ORIGINS debe usar HTTPS en producción.');
}

export const env = {
  port, production, ownOrigins, externalOrigins,
  deliveryFee: decimalSetting('DELIVERY_FEE', '3.50', 99999),
  iva: decimalSetting('IVA_PORCENTAJE', '0', 100),
  databaseUrl
};
