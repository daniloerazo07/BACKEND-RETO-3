// Pequeños documentos del servidor que sobreviven a los reinicios de Render.
// La API de objetos grandes de PostgreSQL permite guardarlos sin migrar las tablas del negocio.
import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';

function identity(name) {
  const schema = new URL(env.databaseUrl()).searchParams.get('schema') || 'public';
  const tag = 'violetta/' + schema + '/' + name;
  const hash = createHash('sha256').update(tag).digest().readUInt32BE(0);
  return { tag, oid: String(0x80000000 + (hash % 0x80000000)) };
}

async function load(db, { tag, oid }) {
  const [row] = await db.$queryRaw`
    SELECT convert_from(lo_get(oid), 'UTF8') AS contents
    FROM pg_catalog.pg_largeobject_metadata WHERE oid = ${oid}::oid`;
  if (!row) return null;
  const document = JSON.parse(row.contents);
  if (document.tag !== tag) throw new Error('El identificador del documento de PostgreSQL ya está ocupado.');
  return document.value;
}

export const readDocument = (name, db = prisma) => load(db, identity(name));

export function updateDocument(name, initial, edit, transaction) {
  const key = identity(name);
  async function change(db) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(${key.oid}::bigint)`;
    const current = await load(db, key);
    const value = current ?? structuredClone(initial);
    const changed = edit(value);
    if (current !== null && !changed) return value;
    const contents = JSON.stringify({ tag: key.tag, value });
    if (current === null) {
      await db.$executeRaw`SELECT lo_from_bytea(${key.oid}::oid, convert_to(${contents}, 'UTF8'))`;
    } else {
      const [{ fd }] = await db.$queryRaw`SELECT lo_open(${key.oid}::oid, 131072) AS fd`;
      await db.$executeRaw`SELECT lo_truncate(${fd}::int, 0)`;
      await db.$executeRaw`SELECT lowrite(${fd}::int, convert_to(${contents}, 'UTF8'))`;
      await db.$executeRaw`SELECT lo_close(${fd}::int)`;
    }
    return value;
  }
  if (transaction) return change(transaction);
  return prisma.$transaction(change, { isolationLevel: 'ReadCommitted', maxWait: 5000, timeout: 12000 });
}
