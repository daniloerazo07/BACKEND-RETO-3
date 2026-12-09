import { readFileSync } from 'node:fs';
import { readDocument, updateDocument } from '../models/documents.js';
import { prisma } from '../config/prisma.js';
import { fail } from '../utils/http.js';

const initial = JSON.parse(readFileSync(new URL('../data/destinos.json', import.meta.url), 'utf8'));
const normalized = value => value.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const match = (values, name) => values.find(item => normalized(item) === normalized(name));
const freeDelivery = { provincia: 'Pichincha', ciudad: 'Quito' };
const defaultShippingRates = {
  Pichincha: 3.5, Cotopaxi: 5, Imbabura: 5, Napo: 5, 'Santo Domingo de los Tsáchilas': 5,
  Carchi: 6, Esmeraldas: 6, 'Los Ríos': 6, Orellana: 6, Pastaza: 6, Sucumbíos: 6, Tungurahua: 6,
  Bolívar: 7, Chimborazo: 7, Guayas: 7, Manabí: 7,
  Azuay: 8, Cañar: 8, 'Morona Santiago': 8, 'Santa Elena': 8,
  'El Oro': 9, Loja: 9, 'Zamora Chinchipe': 9, Galápagos: 15
};

export async function shippingRates(db = prisma) {
  const [catalog, overrides] = await Promise.all([
    destinations(db), readDocument('tarifas_envio', db)
  ]);
  const savedRates = new Map(Object.entries(overrides ?? {}));
  const fares = Object.fromEntries(Object.keys(catalog).map(province => [
    province, savedRates.get(province) ?? (Object.hasOwn(defaultShippingRates, province) ? defaultShippingRates[province] : 8)
  ]));
  return { tarifas: fares, gratis: freeDelivery };
}

export async function shippingCost(db, { provincia, ciudad }) {
  if (normalized(provincia) === normalized(freeDelivery.provincia) &&
      normalized(ciudad) === normalized(freeDelivery.ciudad)) return 0;
  const { tarifas } = await shippingRates(db);
  const province = match(Object.keys(tarifas), provincia);
  if (!province) fail(400, 'La provincia no tiene una tarifa de envío disponible.');
  return tarifas[province];
}

export async function updateShippingRate({ provincia, tarifa }) {
  const catalog = await destinations();
  const province = match(Object.keys(catalog), provincia);
  if (!province) fail(404, 'La provincia no existe.');
  await updateDocument('tarifas_envio', {}, rates => {
    Object.defineProperty(rates, province, { value: tarifa, enumerable: true, writable: true, configurable: true });
    return true;
  });
  return { provincia: province, tarifa };
}

export async function initializeDestinations() {
  const pairs = { select: { provincia: true, ciudad: true }, distinct: ['provincia', 'ciudad'] };
  const [addresses, deliveries] = await Promise.all([
    prisma.direccion.findMany(pairs), prisma.entrega.findMany({ ...pairs, where: { tipo: 'DOMICILIO' } })
  ]);
  await updateDocument('destinos', initial, catalog => {
    let changed = false;
    for (const row of [...addresses, ...deliveries]) {
      if (!row.provincia?.trim() || !row.ciudad?.trim()) continue;
      const province = match(Object.keys(catalog), row.provincia);
      if (province && !match(catalog[province], row.ciudad)) {
        catalog[province].push(row.ciudad.trim());
        changed = true;
      }
    }
    return changed;
  });
}

export const destinations = async (db = prisma) => (await readDocument('destinos', db)) ?? initial;

export async function addProvince(provincia) {
  const name = provincia.trim().replace(/\s+/g, ' ');
  if (!name) fail(400, 'Escribe el nombre de la provincia.');
  return updateDocument('destinos', initial, catalog => {
    if (match(Object.keys(catalog), name)) fail(409, 'La provincia ya esta registrada.');
    Object.defineProperty(catalog, name, { value: [], enumerable: true, writable: true, configurable: true });
    return true;
  });
}

export async function addressLocation(db, provincia, ciudad) {
  const catalog = await destinations(db);
  const province = match(Object.keys(catalog), provincia);
  const city = province && match(catalog[province], ciudad);
  if (!city) fail(400, 'Selecciona una ciudad disponible en la provincia elegida.');
  return { provincia: province, ciudad: city };
}

export async function addCity(provincia, ciudad) {
  const name = ciudad.trim().replace(/\s+/g, ' ');
  return updateDocument('destinos', initial, catalog => {
    const province = match(Object.keys(catalog), provincia);
    if (!province) fail(400, 'Selecciona una provincia disponible.');
    if (match(catalog[province], name)) fail(409, 'La ciudad ya está registrada en esa provincia.');
    catalog[province].push(name);
    catalog[province].sort((a, b) => a.localeCompare(b, 'es'));
    return true;
  });
}
