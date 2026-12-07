import { readFileSync } from 'node:fs';
import { readDocument, updateDocument } from '../models/documents.js';
import { prisma } from '../config/prisma.js';
import { fail } from '../utils/http.js';

const initial = JSON.parse(readFileSync(new URL('../data/destinos.json', import.meta.url), 'utf8'));
const normalized = value => value.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const match = (values, name) => values.find(item => normalized(item) === normalized(name));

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
    catalog[name] = [];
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
