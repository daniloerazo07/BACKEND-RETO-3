import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { expirationDate } from '../utils/flowers.js';
import { initializeDestinations } from '../services/destinations.js';
import { initializeOptions } from '../services/options.js';
import { today } from '../utils/domain.js';

const templates = [
  ['CORAL', 'Rosa coral', 'FLOR', 'TALLO'],
  ['BLANCA', 'Rosa blanca', 'FLOR', 'TALLO'],
  ['MALVA', 'Rosa malva', 'FLOR', 'TALLO'],
  ['RANUNCULO', 'Ranúnculo', 'FLOR', 'TALLO'],
  ['LISIANTHUS', 'Lisianthus blanco', 'FLOR', 'TALLO'],
  ['CLAVEL', 'Clavel', 'FLOR', 'TALLO'],
  ['TEMPORADA', 'Flor de temporada', 'FLOR', 'TALLO'],
  ['EUCALIPTO', 'Eucalipto', 'FOLLAJE', 'TALLO'],
  ['FOLLAJE', 'Follaje', 'FOLLAJE', 'TALLO'],
  ['CINTA', 'Cinta', 'DECORACION', 'METRO'],
  ['ENVOLTURA', 'Envoltura', 'ENVOLTURA', 'UNIDAD'],
  ['FLORERO', 'Florero', 'INSUMO', 'UNIDAD']
];
const recipes = [
  { CORAL: 8, LISIANTHUS: 4, FOLLAJE: 3, CINTA: 1, ENVOLTURA: 1 },
  { RANUNCULO: 10, EUCALIPTO: 4, FLORERO: 1 },
  { LISIANTHUS: 8, EUCALIPTO: 4, FLORERO: 1 },
  { MALVA: 8, CLAVEL: 4, FOLLAJE: 3, CINTA: 1, ENVOLTURA: 1 },
  { CORAL: 6, TEMPORADA: 6, FOLLAJE: 3, CINTA: 1, ENVOLTURA: 1 },
  { LISIANTHUS: 6, BLANCA: 4, EUCALIPTO: 4, FLORERO: 1 }
];

function secondaryAdministrator() {
  const setting = process.env.SEED_SECONDARY_ADMIN;
  if (!setting) return null;
  let data;
  try {
    data = JSON.parse(setting);
  } catch {
    throw new Error('SEED_SECONDARY_ADMIN requiere un objeto JSON.');
  }
  const { id, correo, claveHash } = data ?? {};
  if (typeof id !== 'string' || !/^\d{10}$/.test(id)
    || typeof correo !== 'string' || correo.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)
    || typeof claveHash !== 'string' || !/^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/.test(claveHash)) {
    throw new Error('Configura el identificador, correo y hash bcrypt de SEED_SECONDARY_ADMIN.');
  }
  return { id, correo: correo.toLowerCase(), claveHash };
}

async function createAdministrator(db, { id, correo, claveHash }, { updateExisting = false } = {}) {
  const existing = await db.usuario.findUnique({ where: { id }, select: { correo: true } });
  if (existing) {
    if (updateExisting) {
      await db.usuario.update({ where: { id }, data: { correo, claveHash } });
    } else if (existing.correo !== correo) {
      throw new Error('El identificador de la cuenta inicial está ocupado.');
    }
    return;
  }
  if (!claveHash) return;
  await db.usuario.create({
    data: {
      id, correo, claveHash, nombre: 'Administración', apellido: 'Violetta',
      usuarioRolList: { create: { rolId: 'ADM' } }
    }
  });
}

async function initialize() {
  const provider = '0000000000001';
  const purchase = 'COMPRA-DEMO-01';
  const adminId = process.env.SEED_ADMIN_ID ?? '0000000001';
  const email = (process.env.SEED_ADMIN_EMAIL ?? 'administracion@violetta.example').trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? '';
  const secondary = secondaryAdministrator();
  if (!/^\d{10}$/.test(adminId) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Los datos del administrador inicial no son válidos.');
  }
  const catalog = JSON.parse(await readFile(new URL('../data/productos.json', import.meta.url), 'utf8'));
  if (password.length < 12 || Buffer.byteLength(password, 'utf8') > 72) {
    throw new Error('Configura SEED_ADMIN_PASSWORD con 12 caracteres o más y hasta 72 bytes.');
  }
  const claveHash = await bcrypt.hash(password, 12);

  await prisma.$transaction(async db => {
    for (const [id, nombre] of [['CLI', 'CLIENTE'], ['EMP', 'EMPLEADO'], ['ADM', 'ADMINISTRADOR']]) {
      await db.rol.upsert({ where: { id }, create: { id, nombre }, update: {} });
    }
    await createAdministrator(db, { id: adminId, correo: email, claveHash }, { updateExisting: true });
    if (secondary) await createAdministrator(db, secondary);

    const components = new Map();
    for (const [id, nombre, tipo, unidad] of templates) {
      const perecible = unidad === 'TALLO' ? 'S' : 'N';
      const component = await db.componente.upsert({
        where: { id }, create: { id, nombre, tipo, unidad, perecible, stockMinimo: 10 }, update: {}
      });
      components.set(id, component);
    }
    for (const { id: number, nombre, descripcion, precio, imagen } of catalog) {
      const id = 'PRD' + String(number).padStart(3, '0');
      const create = Object.entries(recipes[number - 1]).map(([componenteId, cantidad]) => ({ componenteId, cantidad }));
      await db.producto.upsert({
        where: { id }, update: {},
        create: { id, nombre, descripcion, precio, imagen, productoComponenteList: { create } }
      });
    }
    if (await db.compra.findUnique({ where: { id: purchase }, select: { id: true } })) return;
    await db.proveedor.upsert({
      where: { id: provider }, update: {}, create: {
        id: provider, razonSocial: 'Proveedor demostrativo de Violetta',
        proveedorComponenteList: { create: templates.map(([componenteId]) => ({ componenteId })) }
      }
    });

    const date = today();
    await db.compra.create({ data: {
      id: purchase, proveedorId: provider, usuarioId: adminId, fecha: date,
      observacion: 'Inventario inicial para la demostración académica.'
    } });
    for (const [componenteId, component] of components) {
      const quantity = component.unidad === 'TALLO' ? 600 : 250;
      const split = componenteId === 'CORAL';
      await db.detalleCompra.create({
        data: { compraId: purchase, componenteId, cantidad: quantity, precioUnitario: 1 }
      });
      for (let index = 0; index < (split ? 2 : 1); index += 1) {
        await db.lote.create({
          data: {
            id: 'DEMO-' + componenteId + '-' + (index + 1), compraId: purchase,
            componenteId, fechaIngreso: date, fechaCaducidad: expirationDate(component, date),
            movimientoInventarioList: { create: {
              usuarioId: adminId, tipo: 'COMPRA', cantidad: split ? quantity / 2 : quantity
            } }
          }
        });
      }
    }
  }, { timeout: 35_000 });
}

try {
  await initialize();
  await initializeDestinations();
  await initializeOptions();
  console.info('Catálogo, roles, administrador e inventario inicial verificados.');
} catch (error) {
  console.error('Error del seed', error.code ?? error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
