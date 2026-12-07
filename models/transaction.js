import { prisma } from '../config/prisma.js';
import { fail } from '../utils/http.js';

// El aislamiento serializable protege las invariantes de inventario y carrito.
export async function transaction(operation, isolationLevel = 'Serializable') {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel, maxWait: 5000, timeout: 12000
      });
    } catch (error) {
      if (error.code !== 'P2034' && !(error.code === 'P2010' && ['40001', '40P01'].includes(error.meta?.code))) throw error;
    }
  }
  fail(409, 'La operación coincidió con otra actualización. Inténtalo de nuevo.');
}
