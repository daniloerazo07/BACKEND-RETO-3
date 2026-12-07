import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

const target = new URL(env.databaseUrl());
const schema = target.searchParams.get('schema');

if (!schema) {
  console.log('DATABASE_SCHEMA no está configurado; se conserva el esquema por defecto de PostgreSQL.');
  process.exit(0);
}

// Prisma Migrate needs the destination schema to exist before it can store
// its migration history there. Connect through the default schema to create it.
target.searchParams.delete('schema');
const client = new PrismaClient({ datasourceUrl: target.href });

try {
  await client.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
  console.log(`Esquema PostgreSQL listo: ${schema}`);
} finally {
  await client.$disconnect();
}
