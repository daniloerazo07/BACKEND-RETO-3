import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { env } from '../config/env.js';

const args = process.argv.slice(2);
if (args[0] === '--render-only') {
  if (process.env.RENDER !== 'true') process.exit(0);
  args.shift();
}

const result = spawnSync(process.execPath, [join(import.meta.dirname, '../node_modules/prisma/build/index.js'), ...args], {
  env: { ...process.env, DATABASE_URL: env.databaseUrl() },
  stdio: 'inherit'
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
