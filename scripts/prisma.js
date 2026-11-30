import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { env } from '../config/env.js';

const result = spawnSync(process.execPath, [join(import.meta.dirname, '../node_modules/prisma/build/index.js'), ...process.argv.slice(2)], {
  env: { ...process.env, DATABASE_URL: env.databaseUrl() },
  stdio: 'inherit'
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
