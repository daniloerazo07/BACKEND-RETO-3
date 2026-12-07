import { readFileSync } from 'node:fs';
import { readDocument, updateDocument } from '../models/documents.js';
import { componentTypes, units } from '../validators/operations.js';
import { fail } from '../utils/http.js';
import { timeSlots } from '../validators/orders.js';

const originals = JSON.parse(readFileSync(new URL('../data/productos.json', import.meta.url), 'utf8'));
const initial = {
  ocasiones: [
    { id: 'amor', nombre: 'Amor', detalle: 'Detalles que acercan' },
    { id: 'cumpleanos', nombre: 'Cumpleaños', detalle: 'Color para celebrar' },
    { id: 'gratitud', nombre: 'Gratitud', detalle: 'Un gracias inolvidable' },
    { id: 'serenidad', nombre: 'Serenidad', detalle: 'Acompañar con respeto' }
  ],
  productos: Object.fromEntries(originals.map(row => ['PRD' + String(row.id).padStart(3, '0'),
    { categorias: row.categorias, detalle: row.detalle, alt: row.alt, imagen: row.imagen, crop: row.crop }]))
};

export const initializeOptions = () => updateDocument('catalogo', initial, () => false);
export const catalogMetadata = async (db) => (await readDocument('catalogo', db)) ?? initial;

const normalized = value => value.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export async function addOccasion({ nombre, detalle = '' }) {
  const name = nombre.trim().replace(/\s+/g, ' ');
  const id = normalized(name).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-+$/g, '');
  if (!id) fail(400, 'El nombre debe incluir letras o numeros.');
  const description = detalle.trim().replace(/\s+/g, ' ');
  return updateDocument('catalogo', initial, catalog => {
    if (catalog.ocasiones.some(row => row.id === id || normalized(row.nombre) === normalized(name))) {
      fail(409, 'Ya existe una ocasion con ese nombre.');
    }
    catalog.ocasiones.push({ id, nombre: name, detalle: description });
    catalog.ocasiones.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return true;
  });
}

export async function options() {
  const { ocasiones } = await catalogMetadata();
  return {
    ocasiones, tiposComponente: componentTypes, unidades: units, franjas: timeSlots,
    estados: [['A', 'Activo'], ['I', 'Inactivo']], perecible: [['N', 'No'], ['S', 'Sí']],
    estadosUsuario: [['ACTIVO', 'Activo'], ['INACTIVO', 'Inactivo'], ['BLOQUEADO', 'Bloqueado']],
    ajustes: ['AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO', 'DETERIORO'],
    estadosCompra: [['REGISTRADA', 'Registrada'], ['ANULADA', 'Anulada']]
  };
}

export function setOccasions(db, productId, selected) {
  return updateDocument('catalogo', initial, catalog => {
    const allowed = new Set(catalog.ocasiones.map(row => row.id));
    if (new Set(selected).size !== selected.length || selected.some(id => !allowed.has(id))) {
      fail(400, 'Selecciona ocasiones válidas del catálogo.');
    }
    const previous = catalog.productos[productId] ?? {};
    catalog.productos[productId] = { ...previous, categorias: selected };
    return true;
  }, db);
}
