import { randomUUID } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { matchedData, validationResult, checkExact } from 'express-validator';
import { env } from '../config/env.js';
import { ApiError, fail } from '../utils/http.js';

const unsafe = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function requestId(req, res, next) {
  const id = randomUUID();
  const start = performance.now();
  res.set('X-Correlation-Id', id);
  res.locals.requestId = id;
  res.on('finish', () => {
    // Registra la plantilla de ruta y omite cuerpos, tokens, consultas e identificadores personales.
    if (process.env.NODE_ENV !== 'test') console.info(JSON.stringify({
      id, method: req.method, route: req.route?.path ?? 'middleware',
      status: res.statusCode, durationMs: Math.round(performance.now() - start)
    }));
  });
  next();
}

export function restrictOrigin(req, _res, next) {
  const origin = req.get('origin');
  if (origin && ![...env.ownOrigins, ...env.externalOrigins].includes(origin)) {
    fail(403, 'Origen no permitido.');
  }
  if (unsafe.has(req.method) && req.get('X-Violetta-Request') !== '1') {
    fail(403, 'Falta la cabecera de solicitud de Violetta.');
  }
  if (unsafe.has(req.method) && (req.get('content-length') > 0 || req.get('transfer-encoding')) && !req.is('application/json')) {
    fail(415, 'Envía el cuerpo como application/json.');
  }
  next();
}

export function sanitize(req, _res, next) {
  function inspect(value, depth = 0) {
    if (depth > 8) fail(400, 'El JSON tiene demasiados niveles.');
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) fail(400, 'El JSON tiene un campo inválido.');
      inspect(child, depth + 1);
    }
  }

  if (req.body !== undefined && (Array.isArray(req.body) || req.body === null || typeof req.body !== 'object')) {
    fail(400, 'El cuerpo debe ser un objeto JSON.');
  }
  inspect(req.body);
  next();
}

export function limiter(limit) {
  return rateLimit({
    windowMs: 15 * 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false,
    handler: () => fail(429, 'Demasiadas solicitudes. Vuelve a intentarlo más tarde.')
  });
}

export function validated(...chains) {
  return [
    checkExact(chains, { locations: ['body'] }),
    (req, _res, next) => {
      const details = validationResult(req).array({ onlyFirstError: true }).flatMap(error => {
        if (error.type === 'unknown_fields') {
          return error.fields.map(field => ({ field: field.path, message: 'Campo no permitido.' }));
        }
        return [{ field: error.path, message: error.msg }];
      });
      if (details.length) throw new ApiError(400, 'Revisa los datos ingresados.', details);
      req.input = matchedData(req, { locations: ['body'] });
      next();
    }
  ];
}

export function errors(error, _req, res, _next) {
  let status = error.status ?? 500;
  let message = error.message;
  const prismaError = {
    P2000: [400, 'Uno de los datos supera su longitud permitida.'],
    P2002: [409, 'Ya existe un registro con ese identificador o nombre.'],
    P2003: [409, 'El registro depende de otro dato existente.'],
    P2025: [404, 'El registro solicitado no existe.'],
    P1001: [503, 'La base de datos no está disponible temporalmente.'],
    P1017: [503, 'La conexión a la base de datos se interrumpió.']
  }[error.code];
  if (prismaError) [status, message] = prismaError;
  if (error.type === 'entity.parse.failed') message = 'El cuerpo JSON no es válido.';
  if (error.type === 'entity.too.large') message = 'El cuerpo de la solicitud es demasiado grande.';
  if (status >= 500 && !prismaError && !(error instanceof ApiError)) {
    console.error(JSON.stringify({ id: res.locals.requestId, error: error.name, code: error.code }));
    message = 'Ocurrió un error en el servidor.';
  }
  const details = error instanceof ApiError ? error.details : undefined;
  res.status(status).json({ error: { message, details, requestId: res.locals.requestId } });
}
