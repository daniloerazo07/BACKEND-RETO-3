import { destinations, addCity, shippingRates } from '../services/destinations.js';
import * as customer from '../services/customer.js';
import * as addresses from '../models/addresses.js';
import { codePattern } from '../validators/common.js';
import { fail } from '../utils/http.js';

export const readCart = async (req, res) => res.json({ data: await customer.getCart(req.user.id) });
export const addLine = async (req, res) => res.status(201).json({ data: await customer.setCart(
  req.user.id, req.input.productoId, req.input.cantidad, true
) });
export const updateLine = async (req, res) => res.json({ data: await customer.setCart(
  req.user.id, req.params.productoId, req.input.cantidad, false
) });

export function cartId(req, _res, next) {
  if (!codePattern.test(req.params.productoId)) fail(400, 'El código de arreglo no es válido.');
  next();
}

export const deleteLine = async (req, res) => res.json({ data: await customer.removeCart(req.user.id, req.params.productoId) });
export const clearCart = async (req, res) => res.json({ data: await customer.removeCart(req.user.id) });

export const listAddresses = async (req, res) => res.json({ data: await addresses.all(req.user.id) });
export async function createAddress(req, res) {
  const data = await customer.saveAddress(req.user.id, null, req.input);
  res.location(req.baseUrl + '/' + data.id).status(201).json({ data });
}
export const updateAddress = async (req, res) => res.json({ data: await customer.saveAddress(req.user.id, req.addressId, req.input) });
export async function deleteAddress(req, res) {
  await customer.removeAddress(req.user.id, req.addressId);
  res.sendStatus(204);
}

export function addressId(req, _res, next) {
  if (!/^[1-9]\d{0,9}$/.test(req.params.id) || Number(req.params.id) > 2147483647) fail(400, 'La dirección no es válida.');
  req.addressId = Number(req.params.id);
  next();
}

export const locations = async (_req, res) => res.json({ data: await destinations() });
export const deliveryPricing = async (_req, res) => res.json({ data: await shippingRates() });
export const createCity = async (req, res) => res.status(201).json({ data: await addCity(req.input.provincia, req.input.ciudad) });
