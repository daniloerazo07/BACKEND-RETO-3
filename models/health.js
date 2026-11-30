import { prisma } from '../config/prisma.js';

export const checkDatabase = () => prisma.$queryRaw`SELECT 1`;
