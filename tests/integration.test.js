import assert from 'node:assert/strict';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import 'dotenv/config';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('Configura TEST_DATABASE_URL con la base de pruebas ya migrada y con datos iniciales.');
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.DATABASE_SCHEMA = '';
process.env.NODE_ENV = 'test';
process.env.CORS_ORIGINS = 'https://frontend.example';
const { app } = await import('../app.js');
const { prisma } = await import('../config/prisma.js');
const { today } = await import('../utils/domain.js');

let server;
let base;
let admin;
let customer;
let other;
let product;
const password = 'Prueba' + randomBytes(14).toString('hex');
const day = today().toISOString().slice(0, 10);

async function call(path, { method = 'GET', token, data, expected = 200, key, origin = 'https://frontend.example' } = {}) {
  const headers = { origin, 'X-Violetta-Request': '1' };
  if (token) headers.authorization = 'Bearer ' + token;
  if (data !== undefined) headers['content-type'] = 'application/json';
  if (key) headers['idempotency-key'] = key;
  const response = await fetch(base + '/api/v1' + path, {
    method, headers, body: data === undefined ? undefined : JSON.stringify(data)
  });
  const body = response.status === 204 ? null : await response.json();
  assert.equal(response.status, expected, method + ' ' + path + ': ' + JSON.stringify(body?.error));
  return body;
}

function userData() {
  const cedula = String(randomInt(1000000000, 9999999999));
  return { cedula, nombre: 'Persona', apellido: 'De prueba', correo: 'prueba-' + cedula + '@violetta.example', password };
}

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  base = 'http://127.0.0.1:' + server.address().port;
  assert.ok(process.env.SEED_ADMIN_PASSWORD, 'Configura la clave de prueba de la cuenta administradora.');
  admin = (await call('/auth/login', {
    method: 'POST', data: { correo: process.env.SEED_ADMIN_EMAIL ?? 'administracion@violetta.example',
      password: process.env.SEED_ADMIN_PASSWORD }
  })).token;
});

after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await prisma.$disconnect();
});

test('migraciones, catálogo y CORS para la tienda', async () => {
  assert.equal((await call('/salud')).database, 'ok');
  const rows = await prisma.$queryRaw`SELECT COUNT(*)::int AS total
    FROM information_schema.tables WHERE table_schema = current_schema()
    AND table_type = 'BASE TABLE' AND table_name <> '_prisma_migrations'`;
  assert.equal(rows[0].total, 22);
  const { data } = await call('/productos');
  assert.ok(data.length >= 6);
  assert.equal(data.find(row => row.id === 'PRD001').precio, 48);
  assert.ok(data.find(row => row.id === 'PRD001').cantidadFabricable > 0);
  const preflight = await fetch(base + '/api/v1/pedidos', {
    method: 'OPTIONS', headers: { origin: 'https://frontend.example',
      'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization,x-violetta-request,idempotency-key' }
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://frontend.example');
  await call('/productos', { origin: 'https://otro.example', expected: 403 });
});

test('autenticación, roles y sesión revocable', async () => {
  await call('/carrito', { expected: 401 });
  await call('/auth/register', { method: 'POST', data: { ...userData(), rol: 'admin' }, expected: 400 });
  await call('/auth/register', { method: 'POST', data: { ...userData(), nombre: '<etiqueta>' }, expected: 400 });
  const first = userData();
  const second = userData();
  customer = (await call('/auth/register', { method: 'POST', data: first, expected: 201 })).token;
  other = (await call('/auth/register', { method: 'POST', data: second, expected: 201 })).token;
  assert.deepEqual((await call('/auth/me', { token: customer })).usuario.roles, ['CLI']);
  await call('/admin/usuarios', { token: customer, expected: 403 });
  await call('/productos', { method: 'POST', token: customer, data: {}, expected: 403 });
  const login = await fetch(base + '/api/v1/auth/login', { method: 'POST', headers: {
    'Content-Type': 'application/json', 'X-Violetta-Request': '1'
  }, body: JSON.stringify({ correo: first.correo, password }) });
  assert.equal(login.status, 200);
  assert.ok(!('token' in await login.json()));
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  const read = await fetch(base + '/api/v1/auth/me', { headers: { cookie: cookie.split(';')[0] } });
  assert.equal(read.status, 200);
  const token = (await call('/auth/login', { method: 'POST', data: { correo: first.correo, password } })).token;
  await call('/auth/logout', { method: 'POST', token, expected: 204 });
  await call('/auth/me', { token, expected: 401 });
  const stored = await prisma.usuario.findUnique({ where: { id: first.cedula } });
  assert.match(stored.claveHash, /^\$2[aby]\$12\$/);
  assert.notEqual(stored.claveHash, password);
});

test('CRUD de arreglo y panel restringido', async () => {
  product = 'T' + randomBytes(4).toString('hex').toUpperCase();
  const data = { id: product, nombre: 'Arreglo de prueba ' + product, precio: 19.99, receta: [{ componenteId: 'FLORERO', cantidad: 1 }] };
  await call('/productos', { method: 'POST', token: admin, data, expected: 201 });
  await call('/productos/' + product, { method: 'PUT', token: admin, data: { nombre: data.nombre, precio: 20.50 } });
  assert.equal((await call('/productos/' + product)).data.precio, 20.50);
  assert.equal((await call('/admin/tablas', { token: admin })).data.length, 22);
  const meta = await call('/admin/tablas/usuario/meta', { token: admin });
  assert.ok(meta.data.columnas.every(row => row.campo !== 'claveHash'));
  const accounts = await call('/admin/tablas/usuario', { token: admin });
  assert.ok(accounts.data.every(row => !Object.hasOwn(row, 'claveHash')));
});

test('carrito persistente, checkout concurrente, preparación, cobro y comprobante', async () => {
  const item = { productoId: product, cantidad: 2 };
  await call('/carrito/items', { method: 'POST', token: customer, data: item, expected: 201 });
  const own = await call('/carrito', { token: customer });
  assert.equal(own.data.subtotal, 41);
  assert.equal((await call('/carrito', { token: other })).data.cantidad, 0);
  const key = randomUUID();
  const input = { metodoPago: 'EFECTIVO', entrega: { tipo: 'RETIRO', fechaProgramada: day },
    dedicatorias: [{ productoId: product, mensaje: 'Felicitaciones' }] };
  const headers = {
    origin: 'https://frontend.example', 'X-Violetta-Request': '1', authorization: 'Bearer ' + customer,
    'content-type': 'application/json', 'idempotency-key': key
  };
  const orders = await Promise.all([1, 2].map(() => fetch(base + '/api/v1/pedidos', {
    method: 'POST', headers, body: JSON.stringify(input)
  })));
  const codes = orders.map(response => response.status).sort();
  const payloads = await Promise.all(orders.map(response => response.json()));
  assert.deepEqual(codes, [200, 201], JSON.stringify(payloads.map(body => body.error)));
  const [{ data }] = payloads;
  assert.equal(payloads[1].data.id, data.id);
  assert.equal(data.total, 41);
  assert.equal(data.estado, 'CONFIRMADO');
  assert.equal(data.items[0].mensaje, 'Felicitaciones');
  assert.equal((await call('/carrito', { token: customer })).data.cantidad, 0);
  const path = '/pedidos/' + data.id;
  await call(path, { token: other, expected: 404 });
  await call(path + '/estado', { method: 'PATCH', token: customer, data: { estado: 'EN_PREPARACION' }, expected: 403 });
  await call(path + '/estado', { method: 'PATCH', token: admin, data: { estado: 'ENTREGADO' }, expected: 409 });
  for (const estado of ['EN_PREPARACION', 'EN_PREPARACION', 'LISTO_ENVIO', 'ENTREGADO']) {
    await call(path + '/estado', { method: 'PATCH', token: admin, data: { estado, efectivoRecibido: true } });
  }
  const moves = await prisma.movimientoInventario.count({ where: { pedidoId: data.id, tipo: 'PRODUCCION' } });
  assert.equal(moves, 1);
  const bill = { identificacion: '1111111111', nombreRazonSocial: 'Cuenta de prueba', direccion: 'Calle de prueba' };
  await call(path + '/factura', { method: 'POST', token: admin, data: bill, expected: 201 });
  await call(path + '/factura', { method: 'POST', token: admin, data: bill, expected: 409 });
  assert.equal(Number((await call(path + '/factura', { token: customer })).data.total), 41);
  assert.ok((await call('/pedidos?estado=ENTREGADO', { token: admin })).data.some(order => order.id === data.id));
  await call('/productos/' + product, { method: 'DELETE', token: admin, expected: 204 });
  await call('/productos/' + product, { expected: 404 });
  assert.equal((await call(path, { token: customer })).data.total, 41);
});

test('domicilio, transferencia pendiente y cancelación antes del cobro', async () => {
  const address = { alias: 'Demo', provincia: 'Pichincha', ciudad: 'Quito', callePrincipal: 'Calle demostrativa', principal: 'S' };
  const { data } = await call('/direcciones', { method: 'POST', token: customer, data: address, expected: 201 });
  await call('/direcciones/' + data.id, { method: 'PUT', token: other, data: address, expected: 404 });
  await call('/carrito/items', { method: 'POST', token: customer,
    data: { productoId: 'PRD001', cantidad: 1 }, expected: 201 });
  const { data: order } = await call('/pedidos', { method: 'POST', token: customer, data: {
    metodoPago: 'TRANSFERENCIA', entrega: { tipo: 'DOMICILIO', direccionId: data.id,
      fechaProgramada: day, franja: 'TARDE', nombreDestinatario: 'Persona de prueba', telefonoDestinatario: '0990000000' }
  }, expected: 201 });
  assert.equal(order.estado, 'PENDIENTE_PAGO');
  assert.equal(order.entrega.callePrincipal, 'Calle demostrativa');
  assert.equal(order.costoEnvio, Number(process.env.DELIVERY_FEE ?? 3.50));
  const path = '/pedidos/' + order.id;
  await call(path + '/pagos/' + order.pagos[0].id + '/referencia', { method: 'PATCH', token: customer, data: { referencia: 'REF-PRUEBA' } });
  const canceled = await call(path + '/cancelar', { method: 'PATCH', token: customer, data: {} });
  assert.equal(canceled.data.estado, 'CANCELADO');
  assert.equal(canceled.data.pagos[0].estado, 'CANCELADO');
  await call('/direcciones/' + data.id, { method: 'DELETE', token: customer, expected: 204 });
  assert.equal((await call(path + '/entrega', { token: customer })).data.callePrincipal, 'Calle demostrativa');
});

test('recepción de compras y stock derivado', async () => {
  const before = (await call('/componentes', { token: admin })).data.find(row => row.id === 'CINTA');
  const { data } = await call('/compras', { method: 'POST', token: admin, expected: 201, data: {
    proveedorId: '0000000000001', numeroDocumento: 'TEST-' + randomBytes(4).toString('hex'),
    fecha: day, detalles: [{ componenteId: 'CINTA', precioUnitario: 1.10, lotes: [{ cantidad: 2.5 }, { cantidad: 3 }] }]
  } });
  assert.equal(data.detalleCompraList[0].loteList.length, 2);
  const after = (await call('/componentes', { token: admin })).data.find(row => row.id === 'CINTA');
  assert.equal(Number(after.stock.fisico) - Number(before.stock.fisico), 5.5);
});
