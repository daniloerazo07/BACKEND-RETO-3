import * as operations from '../services/operations.js';
import * as inventory from '../services/inventory.js';
import * as models from '../models/inventory.js';
import * as repository from '../models/operations.js';
import { transaction } from '../models/transaction.js';
import { codePattern } from '../validators/common.js';
import { paginate, pageResponse, fail } from '../utils/http.js';

export const summary = async (_req, res) => res.json({ data: await repository.summary() });
export const components = async (_req, res) => res.json({ data: await inventory.stock() });
export const createComponent = async (req, res) => res.status(201).json({ data: await inventory.createComponent(req.input) });
export const updateComponent = async (req, res) => res.json({ data: await inventory.editComponent(req.params.id, req.input) });
export async function deactivateComponent(req, res) {
  await inventory.editComponent(req.params.id, { estado: 'I' });
  res.sendStatus(204);
}

export const vendors = async (_req, res) => {
  const rows = await repository.vendors();
  res.json({ data: rows.map(({ compraList, ...vendor }) => ({
    ...vendor, antiguedadDesde: compraList[0]?.fecha ?? null
  })) });
};
export const createVendor = async (req, res) => res.status(201).json({ data: await repository.createVendor(req.input) });
export const updateVendor = async (req, res) => res.json({ data: await repository.editVendor(req.params.id, req.input) });
export const vendorComponents = async (req, res) => res.json({ data: await operations.vendorComponents(req.params.id, req.input.componentes) });
export async function deactivateVendor(req, res) {
  await repository.editVendor(req.params.id, { estado: 'I' });
  res.sendStatus(204);
}

export const stockAlerts = async (_req, res) => res.json({ data: await inventory.alerts() });
export const adjust = async (req, res) => res.status(201).json({ data: await inventory.adjust(req.user.id, req.input) });
export const noteLot = async (req, res) => res.json({ data: await transaction(db =>
  db.lote.update({ where: { id: req.params.id }, data: { observacion: req.input.observacion } })) });
export const noteMovement = async (req, res) => res.json({ data: await transaction(db =>
  db.movimientoInventario.update({ where: { id: Number(req.params.id) }, data: { referencia: req.input.observacion } })) });
export const expirations = async (req, res) => res.json({ data: { lotes: await inventory.processExpired(req.user.id) } });
export const revisePurchase = async (req, res) => res.json({ data: await operations.revisePurchase(req.params.id, req.user.id, req.input) });

export async function lots(req, res) {
  const page = paginate(req.query);
  const { componenteId } = req.query;
  if (componenteId !== undefined && (typeof componenteId !== 'string' || !codePattern.test(componenteId))) {
    fail(400, 'El código de componente no es válido.');
  }
  const snapshot = await models.inventorySnapshot(undefined, componenteId ? [componenteId] : undefined);
  res.json(pageResponse(snapshot.lots.slice(page.skip, page.skip + page.take), snapshot.lots.length, page));
}

function onlyIfDefined(query, key, pattern) {
  const value = query[key];
  if (value === undefined) return {};
  if (typeof value !== 'string' || !pattern.test(value)) fail(400, 'Filtro inválido.');
  return { [key]: value };
}

export async function movements(req, res) {
  const page = paginate(req.query);
  const where = { ...onlyIfDefined(req.query, 'loteId', /^[A-Z0-9-]{1,20}$/),
    ...onlyIfDefined(req.query, 'tipo', /^(COMPRA|PRODUCCION|CADUCIDAD|DETERIORO|AJUSTE_POSITIVO|AJUSTE_NEGATIVO)$/) };
  const [rows, total] = await models.listMovements(where, page);
  res.json(pageResponse(rows, total, page));
}

export async function reservations(req, res) {
  const page = paginate(req.query);
  const where = { ...onlyIfDefined(req.query, 'componenteId', codePattern),
    ...onlyIfDefined(req.query, 'pedidoId', /^[A-Z0-9-]{1,15}$/),
    ...onlyIfDefined(req.query, 'estado', /^(ACTIVA|LIBERADA|CONSUMIDA)$/) };
  const [rows, total] = await repository.listReservations(where, page);
  res.json(pageResponse(rows, total, page));
}

export async function purchases(req, res) {
  const page = paginate(req.query);
  const [rows, total] = await repository.purchases(page);
  res.json(pageResponse(rows.map(operations.purchaseDto), total, page));
}
export async function readPurchase(req, res) {
  const data = await repository.purchase(req.params.id);
  if (!data) fail(404, 'La recepción no existe.');
  res.json({ data: operations.purchaseDto(data) });
}
export async function createPurchase(req, res) {
  const data = await operations.purchase(req.user.id, req.input);
  res.location(req.baseUrl + '/' + data.id).status(201).json({ data: operations.purchaseDto(data) });
}
