import * as products from '../services/products.js';
import { paginate } from '../utils/http.js';

export const list = async (req, res) => res.json(await products.catalog(paginate(req.query), req.query.q));
export const adminList = async (req, res) => res.json(await products.catalog(paginate(req.query), req.query.q, true));
export const read = async (req, res) => res.json({ data: await products.publicProduct(req.params.id) });
export async function availability(req, res) {
  const { id, cantidadFabricable } = await products.publicProduct(req.params.id);
  res.json({ data: { id, cantidadFabricable } });
}
export async function create(req, res) {
  const data = await products.create(req.input);
  res.location(req.baseUrl + '/' + data.id).status(201).json({ data });
}
export const edit = async (req, res) => res.json({ data: await products.edit(req.params.id, req.input) });
export const restockOffers = async (_req, res) => res.json({ data: await products.restockOffers() });
export async function decideRestock(req, res) {
  await products.decideRestock(req.params.id, req.input.aceptar);
  res.sendStatus(204);
}
export const recipe = async (req, res) => res.json({ data: await products.recipe(req.params.id, req.input.receta) });
export async function deactivate(req, res) {
  await products.edit(req.params.id, { estado: 'I' });
  res.sendStatus(204);
}
