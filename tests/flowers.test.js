import test from 'node:test';
import assert from 'node:assert/strict';
import { shelfDays } from '../utils/flowers.js';

test('plazo académico de cada especie e insumo sin vencimiento', () => {
  const species = [[5,'Tulipanes','Hortensias','Peonías','Ranúnculos'], [6,'Girasoles','Gerberas'],
    [7,'Rosas blancas','Lirios'], [8,'Claveles','Crisantemos','Alstroemerias','Eucalipto','Ruscus']];
  for (const [dias, ...names] of species) {
    for (const nombre of names) assert.equal(shelfDays({ nombre, tipo: 'FLOR', perecible: 'S' }), dias, nombre);
  }
  assert.equal(shelfDays({ nombre: 'Cinta', tipo: 'INSUMO', perecible: 'N' }), null);
});
