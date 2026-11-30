import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';

await prisma.$connect();
const server = app.listen(env.port, '0.0.0.0', () => console.info('Violetta está escuchando en el puerto ' + env.port));

function stop() {
  server.close(async () => {
    await prisma.$disconnect();
  });
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
