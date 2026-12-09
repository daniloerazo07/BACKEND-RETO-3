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

async function call(path, { method = 'GET', cookie, data, expected = 200, key, origin = 'https://frontend.example' } = {}) {
  const headers = { origin, 'X-Violetta-Request': '1' };
  if (cookie) headers.cookie = cookie;
  if (data !== undefined) headers['content-type'] = 'application/json';
  if (key) headers['idempotency-key'] = key;
  const response = await fetch(base + '/api/v1' + path, {
    method, headers, body: data === undefined ? undefined : JSON.stringify(data)
  });
  const body = response.status === 204 ? null : await response.json();
  assert.equal(response.status, expected, method + ' ' + path + ': ' + JSON.stringify(body?.error));
  const setCookie = response.headers.get('set-cookie');
  if (setCookie && body) body.cookie = setCookie.split(';')[0];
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
  })).cookie;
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
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true');
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://frontend.example');
  await call('/productos', { origin: 'https://otro.example', expected: 403 });
});

test('autenticación, roles y sesión revocable', async () => {
  await call('/carrito', { expected: 401 });
  await call('/auth/register', { method: 'POST', data: { ...userData(), rol: 'admin' }, expected: 400 });
  await call('/auth/register', { method: 'POST', data: { ...userData(), nombre: '<etiqueta>' }, expected: 400 });
  const first = userData();
  const second = userData();
  customer = (await call('/auth/register', { method: 'POST', data: first, expected: 201 })).cookie;
  other = (await call('/auth/register', { method: 'POST', data: second, expected: 201 })).cookie;
  assert.deepEqual((await call('/auth/me', { cookie: customer })).usuario.roles, ['CLI']);
  await call('/admin/usuarios', { cookie: customer, expected: 403 });
  await call('/productos', { method: 'POST', cookie: customer, data: {}, expected: 403 });
  const login = await fetch(base + '/api/v1/auth/login', { method: 'POST', headers: {
    'Content-Type': 'application/json', 'X-Violetta-Request': '1'
  }, body: JSON.stringify({ correo: first.correo, password }) });
  assert.equal(login.status, 200);
  const loginBody = await login.json();
  assert.equal(Object.hasOwn(loginBody, 'token'), false);
  assert.equal(loginBody.usuario.correo, first.correo);
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  const read = await fetch(base + '/api/v1/auth/me', { headers: { cookie: cookie.split(';')[0] } });
  assert.equal(read.status, 200);
  const secondLogin = await call('/auth/login', { method: 'POST', data: { correo: first.correo, password } });
  await call('/auth/logout', { method: 'POST', cookie: secondLogin.cookie, expected: 204 });
  await call('/auth/me', { cookie: secondLogin.cookie, expected: 401 });
  const stored = await prisma.usuario.findUnique({ where: { id: first.cedula } });
  assert.match(stored.claveHash, /^\$2[aby]\$12\$/);
  assert.notEqual(stored.claveHash, password);
});

test('CRUD de arreglo y panel restringido', async () => {
  const data = { nombre: 'Arreglo de prueba ' + suffix(), categorias: ['gratitud'], receta: [{ componenteId: 'FLORERO', cantidad: 1 }] };
  await call('/productos', { method: 'POST', cookie: admin, data: { ...data, precio: 0.01 }, expected: 400 });
  await call('/productos', { method: 'POST', cookie: admin, data: { ...data, id: 'TEST001' }, expected: 400 });
  const created = await call('/productos', { method: 'POST', cookie: admin, data, expected: 201 });
  const id = created.data.id;
  assert.match(id, /^PRD\d{3,7}$/);
  const latest = await prisma.detalleCompra.findFirst({ where: { componenteId: 'FLORERO', compra: { estado: 'REGISTRADA' } },
    orderBy: [{ compra: { fecha: 'desc' } }, { compra: { fechaRegistro: 'desc' } }, { compraId: 'desc' }] });
  assert.equal(created.data.precio, Number(latest.precioUnitario.times('1.5')));
  assert.equal((await call('/productos?q=' + encodeURIComponent(data.nombre))).data.some(row => row.id === id), true);
  const editedName = data.nombre + ' editado';
  await call('/productos/' + id, { method: 'PUT', cookie: admin, data: { nombre: editedName } });
  const published = (await call('/productos/' + id)).data;
  assert.equal(published.nombre, editedName);
  assert.equal(published.precio, created.data.precio);
  assert.deepEqual(published.categorias, ['gratitud']);
  await call('/productos/' + id, { method: 'DELETE', cookie: admin, expected: 204 });
  await call('/productos/' + id, { expected: 404 });
  assert.equal((await call('/admin/tablas', { cookie: admin })).data.length, 22);
  const meta = await call('/admin/tablas/usuario/meta', { cookie: admin });
  assert.ok(meta.data.columnas.every(row => row.campo !== 'claveHash'));
  const accounts = await call('/admin/tablas/usuario', { cookie: admin });
  assert.ok(accounts.data.every(row => !Object.hasOwn(row, 'claveHash')));
});

const suffix = () => randomBytes(3).toString('hex').toUpperCase();
const daysFromToday = count => new Date(today().valueOf() + count * 86400000).toISOString().slice(0, 10);
const supplier = '777' + String(randomInt(1000000000, 9999999999));
const flower = 'F' + suffix();
const early = 'L-' + suffix();
const later = 'L-' + suffix();
let receipt;
let delivery;
let city;
const orderIds = [];
const post = (path, cookie, data, expected = 201) => call(path, { method: 'POST', cookie, data, expected });
const patch = (path, cookie, data, expected = 200) => call(path, { method: 'PATCH', cookie, data, expected });

async function receive(componenteId, lote, cantidad, fecha) {
  return (await post('/compras', admin, { proveedorId: supplier, fecha,
    detalles: [{ componenteId, precioUnitario: 2, lotes: [{ id: lote, cantidad }] }] })).data;
}
async function makeDelivery(provincia, ciudad) {
  const address = { provincia, ciudad, callePrincipal: 'Avenida de prueba ' + ciudad, principal: 'N' };
  const { data } = await post('/direcciones', customer, address);
  return { tipo: 'DOMICILIO', direccionId: data.id, fechaProgramada: day, franja: 'TARDE',
    nombreDestinatario: 'Destinatario de prueba', telefonoDestinatario: '0990000000' };
}

test('recepción por especie, corrección trazable y receta con existencias vigentes', async () => {
  const { data: arrangement } = await post('/productos', admin, {
    nombre: 'Arreglo de pedidos ' + suffix(), receta: [{ componenteId: 'FLORERO', cantidad: 1 }]
  });
  product = arrangement.id;
  await post('/componentes', admin, { id: flower, nombre: 'Rosa de prueba ' + flower, tipo: 'FLOR',
    unidad: 'TALLO', perecible: 'S', stockMinimo: 1 });
  await post('/proveedores', admin, { id: supplier, razonSocial: 'Proveedor de prueba ' + supplier });
  await call('/proveedores/' + supplier + '/componentes', { method: 'PUT', cookie: admin, data: { componentes: [flower, 'CINTA'] } });
  const first = await receive(flower, early, 3, daysFromToday(-2));
  receipt = (await post('/compras', admin, { proveedorId: supplier, fecha: day, detalles: [
    { componenteId: flower, precioUnitario: 2, lotes: [{ id: later, cantidad: 8 }] },
    { componenteId: 'CINTA', precioUnitario: 2, lotes: [{ id: 'NP-' + suffix(), cantidad: 5.5 }] }
  ] })).data;
  const flowerReceipt = purchase => purchase.detalleCompraList.find(line => line.componenteId === flower);
  assert.equal(first.detalleCompraList[0].loteList[0].fechaCaducidad.slice(0, 10), daysFromToday(5));
  assert.equal(receipt.detalleCompraList.length, 2);
  assert.equal(flowerReceipt(receipt).loteList[0].fechaCaducidad.slice(0, 10), daysFromToday(7));
  assert.equal(receipt.detalleCompraList.find(line => line.componenteId === 'CINTA').loteList[0].fechaCaducidad, null);
  const corrections = { lotes: [{ id: later, cantidad: 9 }], estado: 'REGISTRADA', observacion: 'Conteo de recepción' };
  for (let i = 0; i < 2; i++) await patch('/compras/' + receipt.id, admin, corrections);
  const after = (await call('/compras/' + receipt.id, { cookie: admin })).data;
  assert.equal(Number(flowerReceipt(after).cantidad), 9);
  assert.equal(await prisma.movimientoInventario.count({ where: { loteId: later, tipo: 'AJUSTE_POSITIVO' } }), 1);
  await call('/productos/' + product + '/receta', { method: 'PUT', cookie: admin,
    data: { receta: [{ componenteId: flower, cantidad: 2 }, { componenteId: 'CINTA', cantidad: 0.5 }] } });
  const updated = (await call('/productos/' + product)).data;
  assert.equal(updated.cantidadFabricable, 6);
  assert.equal(updated.precio, 7.5);
});

test('catálogo de 24 provincias, alta de ciudad y dirección por pedido', async () => {
  const { data: catalog } = await call('/destinos');
  assert.equal(Object.keys(catalog).length, 24);
  city = 'Ciudad de prueba ' + suffix();
  await post('/admin/ciudades', customer, { provincia: 'Pichincha', ciudad: city }, 403);
  await post('/admin/ciudades', admin, { provincia: 'Pichincha', ciudad: city });
  await post('/admin/ciudades', admin, { provincia: 'Pichincha', ciudad: city.toLowerCase() }, 409);
  assert.ok((await call('/destinos')).data.Pichincha.includes(city));
  await post('/direcciones', customer, { provincia: 'Azuay', ciudad: city, callePrincipal: 'Prueba' }, 400);
  delivery = await makeDelivery('Pichincha', city);
});

test('la vida útil editable recalcula lotes con distintas fechas de ingreso y se aplica en nuevas compras', async () => {
  const id = 'F' + suffix();
  const input = { id, nombre: 'Rosa con vida útil ' + id, tipo: 'FLOR', unidad: 'TALLO', perecible: 'S', stockMinimo: 1 };
  await post('/componentes', admin, { ...input, diasVidaUtil: 1.5 }, 400);
  await post('/componentes', admin, { ...input, diasVidaUtil: 4 });
  await call('/proveedores/' + supplier + '/componentes', { method: 'PUT', cookie: admin,
    data: { componentes: [flower, 'CINTA', id] } });
  const firstId = 'L-' + suffix();
  const secondId = 'L-' + suffix();
  const first = await receive(id, firstId, 3, daysFromToday(-2));
  await receive(id, secondId, 3, day);
  assert.equal(first.detalleCompraList[0].loteList[0].fechaCaducidad.slice(0, 10), daysFromToday(2));

  const path = '/componentes/' + id + '/vida-util';
  await patch(path, customer, { diasVidaUtil: 9 }, 403);
  await patch(path, admin, { diasVidaUtil: 0 }, 400);
  await patch('/componentes/CINTA/vida-util', admin, { diasVidaUtil: 9 }, 400);
  assert.equal((await patch(path, admin, { diasVidaUtil: 9 })).data.diasVidaUtil, 9);
  const { data: lots } = await call('/inventario/lotes?componenteId=' + id, { cookie: admin });
  assert.deepEqual(lots.map(lot => [lot.id, lot.fechaCaducidad.slice(0, 10)]), [
    [firstId, daysFromToday(7)], [secondId, daysFromToday(9)]
  ]);
  const corrected = (await call('/compras/' + first.id, { cookie: admin })).data;
  assert.equal(corrected.detalleCompraList[0].loteList[0].fechaCaducidad.slice(0, 10), daysFromToday(7));
  const next = await receive(id, 'L-' + suffix(), 3, day);
  assert.equal(next.detalleCompraList[0].loteList[0].fechaCaducidad.slice(0, 10), daysFromToday(9));

  await patch(path, admin, { diasVidaUtil: 1 });
  const { data: shortened } = await call('/inventario/lotes?componenteId=' + id, { cookie: admin });
  assert.equal(shortened.find(lot => lot.id === firstId).utilizable, false);
  assert.equal(shortened.find(lot => lot.id === secondId).utilizable, true);
});

test('el administrador puede persistir tarifas provinciales e IVA con permisos separados', async () => {
  const initialRates = (await call('/destinos/tarifas')).data;
  assert.deepEqual(initialRates.gratis, { provincia: 'Pichincha', ciudad: 'Quito' });
  assert.equal(Object.keys(initialRates.tarifas).length, 24);
  assert.notEqual(initialRates.tarifas.Guayas, initialRates.tarifas['Galápagos']);
  const update = { method: 'PUT', cookie: admin, data: { provincia: 'pichincha', tarifa: 4.75 } };
  await call('/admin/tarifas-envio', { ...update, cookie: customer, expected: 403 });
  await call('/admin/tarifas-envio', { ...update, data: { ...update.data, tarifa: -1 }, expected: 400 });
  await call('/admin/tarifas-envio', { ...update, data: { ...update.data, provincia: 'Inexistente' }, expected: 404 });
  for (const [provincia, tarifa] of [['pichincha', 4.75], ['Guayas', 9.25]]) {
    await call('/admin/tarifas-envio', { ...update, data: { provincia, tarifa } });
  }
  const updated = (await call('/destinos/tarifas')).data;
  assert.equal(updated.tarifas.Pichincha, 4.75);
  assert.equal(updated.tarifas.Guayas, 9.25);
  const settings = await call('/admin/configuracion-comercial', { method: 'PUT', cookie: admin, data: { ivaPorcentaje: 15 } });
  assert.deepEqual(settings.data, { ivaPorcentaje: 15 });
});

test('tres pagos simulados, compra idempotente, FEFO, factura y entrega al comprador', async () => {
  const fares = (await call('/destinos/tarifas')).data.tarifas;
  const destinations = [delivery, await makeDelivery('Guayas', 'Guayaquil'), await makeDelivery('Azuay', 'Cuenca')];
  for (const [index, entrega] of destinations.entries()) {
    const cart = (await post('/carrito/items', customer, { productoId: product, cantidad: 1 })).data;
    assert.equal(cart.ivaPorcentaje, 15);
    assert.equal(cart.envio, null);
    assert.equal(cart.iva, Math.round(cart.subtotal * 15) / 100);
    const province = ['Pichincha', 'Guayas', 'Azuay'][index];
    const shipping = fares[province];
    const taxableCents = Math.round((cart.subtotal + shipping) * 100);
    const taxCents = Math.round(taxableCents * .15);
    const tax = taxCents / 100;
    const total = (taxableCents + taxCents) / 100;
    assert.equal((await call('/carrito', { cookie: other })).data.cantidad, 0);
    const key = randomUUID();
    const input = { metodoPago: 'TARJETA', totalCotizado: total, entrega, dedicatorias: [{ productoId: product, mensaje: 'Felicitaciones' }] };
    if (index === 0) {
      await post('/pedidos', customer, { ...input, metodoPago: 'EFECTIVO' }, 400);
      await post('/pedidos', customer, { ...input, entrega: { ...entrega, tipo: 'RETIRO' } }, 400);
      await post('/pedidos', customer, { ...input, totalCotizado: total - 1 }, 409);
    }
    const headers = { origin: 'https://frontend.example', 'X-Violetta-Request': '1', cookie: customer,
      'content-type': 'application/json', 'idempotency-key': key };
    const attempts = await Promise.all([1, 2].map(() => fetch(base + '/api/v1/pedidos',
      { method: 'POST', headers, body: JSON.stringify(input) })));
    const results = await Promise.all(attempts.map(r => r.json()));
    assert.deepEqual(attempts.map(r => r.status).sort(), [200, 201], JSON.stringify(results.map(r => r.error)));
    const order = results[0].data;
    orderIds.push(order.id);
    assert.equal(results[1].data.id, order.id);
    assert.equal(order.items[0].mensaje, 'Felicitaciones');
    assert.equal(order.costoEnvio, shipping);
    assert.equal(order.iva, tax);
    assert.equal(order.total, total);
    assert.equal(order.pagos[0].monto, total);
    assert.equal(order.pagos[0].estado, 'CONFIRMADO');
    assert.equal(order.pagos[0].observacion, 'Pago simulado confirmado');
    const path = '/pedidos/' + order.id;
    await call(path, { cookie: other, expected: 404 });
    await patch(path + '/recibir', customer, {}, 409);
    await patch(path + '/estado', customer, { estado: 'EN_PREPARACION' }, 403);
    if (index === 0) {
      await call('/admin/configuracion-comercial', { method: 'PUT', cookie: admin, data: { ivaPorcentaje: 21 } });
      await call('/admin/tarifas-envio', { method: 'PUT', cookie: admin, data: { provincia: 'Pichincha', tarifa: 6 } });
    }
    for (const estado of ['EN_PREPARACION', 'EN_PREPARACION', 'LISTO_ENVIO', 'ENVIADO']) {
      await patch(path + '/estado', admin, { estado });
    }
    const work = (await call(path + '/produccion', { cookie: admin })).data;
    assert.match(work.motivo, /Se produjo/);
    const flowerLots = work.salidas.filter(row => row.componenteId === flower);
    if (index === 0) assert.deepEqual(flowerLots.map(row => [row.loteId, Number(row.cantidad)]), [[early, 2]]);
    if (index === 1) assert.deepEqual(flowerLots.map(row => [row.loteId, Number(row.cantidad)]), [[early, 1], [later, 1]]);
    await patch(path + '/recibir', other, {}, 404);
    await patch(path + '/recibir', customer, {});
    await patch(path + '/recibir', customer, {});
    const final = (await call(path, { cookie: customer })).data;
    assert.equal(final.estado, 'ENTREGADO');
    assert.equal(final.historial.filter(row => row.estado === 'ENTREGADO').length, 1);
    assert.ok(final.entrega.fechaReal);
    const bill = (await call(path + '/factura', { cookie: customer })).data;
    assert.equal(Number(bill.total), order.total);
    assert.equal(Number(bill.iva), tax);
    assert.equal(Number(bill.detalleFacturaList[0].porcentajeIva), 15);
    assert.equal(bill.detalleFacturaList[0].precioIncluyeIva, false);
    if (index === 0) {
      await call('/admin/configuracion-comercial', { method: 'PUT', cookie: admin, data: { ivaPorcentaje: 15 } });
    }
    assert.equal(bill.detalleFacturaList.length, 1);
    assert.equal(await prisma.movimientoInventario.count({ where: { pedidoId: order.id,
      motivo: 'Salida por venta e-commerce - Pedido #' + order.id } }), work.salidas.length);
  }
  assert.equal(new Set(orderIds).size, 3);
  const delivered = await Promise.all(orderIds.map(id => call('/pedidos/' + id + '/entrega', { cookie: customer })));
  assert.deepEqual(delivered.map(x => x.data.ciudad), [city, 'Guayaquil', 'Cuenca']);
  const address = { provincia: 'Pichincha', ciudad: 'Quito', callePrincipal: 'Otra dirección' };
  await call('/direcciones/' + delivery.direccionId, { method: 'PUT', cookie: other, data: address, expected: 404 });
  await call('/direcciones/' + delivery.direccionId, { method: 'PUT', cookie: customer, data: address });
  assert.equal((await call('/pedidos/' + orderIds[0] + '/entrega', { cookie: customer })).data.ciudad, city);
});

test('el historial de pagos informa la confirmación y se limita al personal', async () => {
  await call('/pagos', { expected: 401 });
  await call('/pagos', { cookie: customer, expected: 403 });
  const firstPage = await call('/pagos?limit=2', { cookie: admin });
  const nextPage = await call('/pagos?limit=2&page=2', { cookie: admin });
  assert.equal(firstPage.total, 3);
  assert.equal(firstPage.totalPages, 2);
  const payments = [...firstPage.data, ...nextPage.data];
  assert.deepEqual(payments.map(row => row.pedidoId), [...orderIds].reverse());
  const order = (await call('/pedidos/' + orderIds[2], { cookie: customer })).data;
  const payment = payments[0];
  assert.ok(payment.fechaConfirmacion);
  assert.equal(payment.fechaConfirmacion, order.pagos[0].fechaConfirmacion);
  assert.equal(payment.fecha, order.pagos[0].fecha);
  assert.equal(payment.monto, order.total);
  assert.equal(payment.metodo, 'TARJETA');
  assert.equal(payment.cliente, 'Persona De prueba');
});

test('caducidad automática inclusive, observaciones, factura anulable e historial protegido', async () => {
  const expired = 'EX-' + suffix();
  await receive(flower, expired, 11, daysFromToday(-8));
  await Promise.all([post('/inventario/caducidades', admin, {}, 200), post('/inventario/caducidades', admin, {}, 200)]);
  const where = { loteId: expired, tipo: 'CADUCIDAD' };
  assert.equal(await prisma.movimientoInventario.count({ where }), 1);
  const movement = await prisma.movimientoInventario.findFirst({ where });
  assert.equal(Number(movement.cantidad), 11);
  assert.equal(movement.motivo, 'Salida por caducidad');
  const expiring = 'HOY-' + suffix();
  await receive(flower, expiring, 1, daysFromToday(-7));
  const lots = await call('/inventario/lotes?componenteId=' + flower, { cookie: admin });
  assert.equal(Number(lots.data.find(row => row.id === expired).saldo), 0);
  assert.equal(lots.data.find(row => row.id === expiring).utilizable, true);
  const note = '/inventario/movimientos/' + movement.id + '/observacion';
  await patch(note, admin, { observacion: 'Revisado' });
  await patch(note, admin, { observacion: 'Prueba', cantidad: 500 }, 400);
  await patch('/inventario/lotes/' + early + '/observacion', admin, { observacion: 'Verificado' });
  const kept = await prisma.movimientoInventario.findUnique({ where: { id: movement.id } });
  assert.equal(kept.motivo, 'Salida por caducidad');
  assert.equal(kept.referencia, 'Revisado');
  const invoice = (await call('/pedidos/' + orderIds[0] + '/factura', { cookie: customer })).data;
  await patch('/facturas/' + invoice.id + '/anular', customer, {}, 403);
  await patch('/facturas/' + invoice.id + '/anular', admin, {});
  assert.equal((await call('/facturas/' + invoice.id, { cookie: customer })).data.estado, 'ANULADA');
  for (const method of ['PUT', 'PATCH', 'DELETE']) {
    await call('/admin/tablas/historial_estado_pedido/1', { cookie: admin, method, expected: 404 });
  }
});

test('déficit posterior al pago bloquea producción y permite cancelar la simulación', async () => {
  await post('/carrito/items', customer, { productoId: product, cantidad: 1 });
  const quito = await makeDelivery('Pichincha', 'Quito');
  const { data: order } = await post('/pedidos', customer, { metodoPago: 'TARJETA', entrega: quito });
  assert.equal(order.costoEnvio, 0);
  assert.equal(order.ivaPorcentaje, 15);
  const stock = (await call('/inventario/lotes?componenteId=' + flower, { cookie: admin })).data;
  for (const lot of stock.filter(row => row.utilizable && Number(row.saldo) > 0)) {
    await post('/inventario/ajustes', admin, { loteId: lot.id, tipo: 'DETERIORO', cantidad: Number(lot.saldo), motivo: 'Deterioro de prueba' });
  }
  const path = '/pedidos/' + order.id;
  const failed = await patch(path + '/estado', admin, { estado: 'EN_PREPARACION' }, 409);
  assert.match(failed.error.message, /Rosa de prueba/);
  assert.match((await call(path + '/produccion', { cookie: admin })).data.motivo, /No se produjo/);
  assert.equal(await prisma.movimientoInventario.count({ where: { pedidoId: order.id } }), 0);
  assert.equal(await prisma.factura.count({ where: { pedidoId: order.id } }), 0);
  assert.equal((await patch(path + '/cancelar', customer, {})).data.estado, 'CANCELADO');
  assert.equal((await call(path, { cookie: customer })).data.pagos[0].estado, 'CANCELADO');
  await patch('/compras/' + receipt.id, admin, { estado: 'ANULADA' }, 409);
  await call('/productos/' + product, { method: 'DELETE', cookie: admin, expected: 204 });
  await call('/productos/' + product, { expected: 404 });
});

test('un lote antiguo conserva su fecha histórica y sale por caducidad una sola vez', async () => {
  const past = daysFromToday(-9);
  const legacy = 'VIEJO-' + suffix();
  // Recrea un lote de la versión anterior solo en la base aislada de integración.
  await prisma.lote.create({ data: { id: legacy, compraId: receipt.id, componenteId: flower,
    fechaIngreso: new Date(past + 'T00:00:00Z'), fechaCaducidad: new Date(daysFromToday(15) + 'T00:00:00Z'),
    movimientoInventarioList: { create: { usuarioId: process.env.SEED_ADMIN_ID ?? '0000000001', tipo: 'COMPRA', cantidad: 3 } }
  } });
  await Promise.all([post('/inventario/caducidades', admin, {}, 200), post('/inventario/caducidades', admin, {}, 200)]);
  const lots = (await call('/inventario/lotes?componenteId=' + flower, { cookie: admin })).data;
  const item = lots.find(row => row.id === legacy);
  assert.equal(item.fechaCaducidadRegistrada.slice(0, 10), daysFromToday(15));
  assert.equal(item.fechaCaducidad.slice(0, 10), daysFromToday(-2));
  assert.equal(Number(item.saldo), 0);
  assert.equal(await prisma.movimientoInventario.count({ where: { loteId: legacy, tipo: 'CADUCIDAD' } }), 1);
});

test('el personal registra pedidos para un cliente sin tocar su carrito', async () => {
  const clienteId = (await call('/auth/me', { cookie: customer })).usuario.id;
  const addresses = await call(`/pedidos/clientes/${clienteId}/direcciones`, { cookie: admin });
  assert.ok(addresses.data.some(row => row.id === delivery.direccionId));
  const customers = await call('/pedidos/clientes', { cookie: admin });
  assert.ok(customers.data.some(row => row.id === clienteId));
  await call('/pedidos/clientes', { cookie: customer, expected: 403 });

  await post('/carrito/items', customer, { productoId: 'PRD001', cantidad: 1 });
  const data = { clienteId, items: [{ productoId: 'PRD001', cantidad: 1, mensaje: 'Por tu graduación' }],
    entrega: { tipo: 'RETIRO', fechaProgramada: day } };
  await post('/pedidos/registro', customer, data, 403);
  const request = { method: 'POST', cookie: admin, data, key: randomUUID() };
  const { data: order } = await call('/pedidos/registro', { ...request, expected: 201 });
  assert.equal((await call('/pedidos/registro', request)).data.id, order.id);
  assert.equal(order.estado, 'CONFIRMADO');
  assert.equal(order.entrega.tipo, 'RETIRO');
  assert.equal(order.costoEnvio, 0);
  assert.equal(order.pagos[0].monto, order.total);
  assert.equal(order.items[0].mensaje, 'Por tu graduación');
  assert.equal((await call('/carrito', { cookie: customer })).data.cantidad, 1);
  assert.equal((await call(`/pedidos/${order.id}`, { cookie: customer })).data.id, order.id);
  assert.equal(await prisma.pago.count({ where: { pedidoId: order.id } }), 1);
  assert.ok(await prisma.reservaInventario.count({ where: { pedidoId: order.id, estado: 'ACTIVA' } }));

  const sent = await post('/pedidos/registro', admin, { ...data, entrega: delivery });
  assert.equal(sent.data.entrega.tipo, 'DOMICILIO');
  assert.equal(sent.data.entrega.ciudad, addresses.data.find(row => row.id === delivery.direccionId).ciudad);
});

test('el stock desactiva el arreglo y el personal decide si republicarlo tras una compra', async () => {
  const component = 'F' + suffix();
  const firstLot = 'L-' + suffix();
  const secondLot = 'L-' + suffix();
  await post('/componentes', admin, { id: component, nombre: 'Flor para reposición ' + component,
    tipo: 'FLOR', unidad: 'TALLO', perecible: 'S', diasVidaUtil: 5, stockMinimo: 0 });
  await call('/proveedores/' + supplier + '/componentes', { method: 'PUT', cookie: admin, data: { componentes: [component] } });
  await receive(component, firstLot, 2, day);
  const nombre = 'Arreglo de reposición ' + component;
  const { data: arrangement } = await post('/productos', admin, { nombre, receta: [{ componenteId: component, cantidad: 2 }] });
  const path = '/productos/' + arrangement.id;
  const state = () => call('/admin/productos?q=' + encodeURIComponent(nombre), { cookie: admin }).then(result => result.data[0]);
  const offers = () => call('/productos/reabastecidos', { cookie: admin }).then(result => result.data);
  const activate = expected => call(path, { method: 'PUT', cookie: admin, data: { nombre, estado: 'A' }, expected });
  const clienteId = (await call('/auth/me', { cookie: customer })).usuario.id;
  await post('/pedidos/registro', admin, { clienteId, items: [{ productoId: arrangement.id, cantidad: 1 }],
    entrega: { tipo: 'RETIRO', fechaProgramada: day } });
  const stored = await prisma.producto.findUnique({ where: { id: arrangement.id } });
  assert.equal(stored.estado, 'I');
  assert.equal(stored.inactivoPorStock, true);
  assert.equal((await state()).cantidadFabricable, 0);
  assert.match((await activate(409)).error.message, /insumos suficientes/);
  await call(path, { expected: 404 });
  assert.ok(!(await offers()).some(row => row.id === arrangement.id));

  await receive(component, secondLot, 4, day);
  assert.equal((await state()).estado, 'I');
  assert.equal((await state()).cantidadFabricable, 2);
  assert.equal((await offers()).find(row => row.id === arrangement.id).cantidadFabricable, 2);
  await patch(path + '/reactivacion', admin, { aceptar: false }, 204);
  assert.equal((await state()).estado, 'I');
  assert.ok(!(await offers()).some(row => row.id === arrangement.id));
  await activate(200);

  await post('/inventario/ajustes', admin, { loteId: secondLot, tipo: 'DETERIORO', cantidad: 4, motivo: 'Retiro de prueba' });
  assert.equal((await state()).estado, 'I');
  await receive(component, 'L-' + suffix(), 2, day);
  await patch(path + '/reactivacion', admin, { aceptar: true }, 204);
  assert.equal((await call(path)).data.cantidadFabricable, 1);
  assert.ok(!(await offers()).some(row => row.id === arrangement.id));
});
