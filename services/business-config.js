import { env } from '../config/env.js';
import { readDocument, updateDocument } from '../models/documents.js';

const initial = () => ({
  ivaPorcentaje: Number(env.iva),
  deliveryFee: Number(env.deliveryFee)
});

function normalize(settings) {
  const ivaPorcentaje = Number(settings.ivaPorcentaje);
  const deliveryFee = Number(settings.deliveryFee);
  if (!Number.isFinite(ivaPorcentaje) || ivaPorcentaje < 0 || ivaPorcentaje > 100
    || !Number.isFinite(deliveryFee) || deliveryFee < 0 || deliveryFee > 99999) {
    throw new Error('La configuración comercial almacenada no es válida.');
  }
  return { ivaPorcentaje, deliveryFee };
}

export async function getBusinessSettings(db) {
  const settings = await readDocument('configuracion_comercial', db);
  return normalize(settings ?? initial());
}

export function updateBusinessSettings(input) {
  return updateDocument('configuracion_comercial', initial(), settings => {
    settings.ivaPorcentaje = input.ivaPorcentaje;
    settings.deliveryFee = input.deliveryFee;
    return true;
  });
}
