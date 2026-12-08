import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/violetta?schema=public';
process.env.JWT_SECRET ??= 'test-secret-with-more-than-thirty-two-chars';

const { sanitize } = await import('../middleware/security.js');
const { allow, sessionToken } = await import('../middleware/session.js');
const { validationResult } = await import('express-validator');
const { decimal } = await import('../validators/common.js');

test('sessionToken extrae JWT Bearer o cookie', () => {
  const jwt = 'aaa.bbb.ccc';
  assert.equal(sessionToken({ get: header => (header === 'authorization' ? `Bearer ${jwt}` : undefined) }), jwt);
  assert.equal(sessionToken({ get: header => (header === 'cookie' ? `violetta_sid=${jwt}` : undefined) }), jwt);
  assert.equal(sessionToken({ get: () => undefined }), undefined);
});

test('sanitize bloquea prototype pollution', () => {
  const polluted = JSON.parse('{"__proto__":{"admin":true}}');
  assert.throws(() => sanitize({ body: polluted }, {}, () => {}), { status: 400 });
});

test('allow restringe acceso por rol', () => {
  let called = false;
  allow('ADM')({ user: { roles: ['ADM'] } }, {}, () => { called = true; });
  assert.equal(called, true);
  assert.throws(() => allow('ADM')({ user: { roles: ['CLI'] } }, {}, () => {}), { status: 403 });
});

test('decimal acepta tasas e importes válidos y rechaza valores fuera de rango o precisión', async () => {
  async function accepted(field, value, min, max) {
    const request = { body: { [field]: value } };
    await decimal(field, min, max).run(request);
    return validationResult(request).isEmpty();
  }

  assert.equal(await accepted('ivaPorcentaje', 0, 0, 100), true);
  assert.equal(await accepted('ivaPorcentaje', 100, 0, 100), true);
  assert.equal(await accepted('deliveryFee', 99999, 0, 99999), true);
  assert.equal(await accepted('ivaPorcentaje', 100.01, 0, 100), false);
  assert.equal(await accepted('deliveryFee', -0.01, 0, 99999), false);
  assert.equal(await accepted('deliveryFee', 3.501, 0, 99999), false);
  assert.equal(await accepted('ivaPorcentaje', '15', 0, 100), false);
});
