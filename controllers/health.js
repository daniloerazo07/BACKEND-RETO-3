import { checkDatabase } from '../models/health.js';
import { fail } from '../utils/http.js';

export async function health(_req, res) {
  try {
    await checkDatabase();
  } catch {
    fail(503, 'La base de datos no está disponible.');
  }
  res.json({ status: 'ok', database: 'ok', version: '2.0.0' });
}
