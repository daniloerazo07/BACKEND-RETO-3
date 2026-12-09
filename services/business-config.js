import { env } from '../config/env.js';
import { readDocument, updateDocument } from '../models/documents.js';

const initial = () => ({ ivaPorcentaje: Number(env.iva) });

function normalize(settings) {
  const ivaPorcentaje = Number(settings.ivaPorcentaje);
  if (!Number.isFinite(ivaPorcentaje) || ivaPorcentaje < 0 || ivaPorcentaje > 100) {
    throw new Error('La configuración comercial almacenada no es válida.');
  }
  return { ivaPorcentaje };
}

export async function getBusinessSettings(db) {
  const settings = await readDocument('configuracion_comercial', db);
  return normalize(settings ?? initial());
}

export async function updateBusinessSettings(input) {
  const updated = await updateDocument('configuracion_comercial', initial(), settings => {
    settings.ivaPorcentaje = input.ivaPorcentaje;
    return true;
  });
  return normalize(updated);
}
