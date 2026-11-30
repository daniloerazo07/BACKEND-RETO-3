import { prisma } from '../config/prisma.js';

export const userSelect = {
  id: true, nombre: true, apellido: true, correo: true, telefono: true, estado: true,
  usuarioRolList: {
    where: { estado: 'A', rol: { estado: 'A' } },
    select: { rolId: true },
    orderBy: { rolId: 'asc' }
  }
};

export function userDto({ usuarioRolList, ...user }) {
  const roles = usuarioRolList.map(({ rolId }) => rolId);
  return { ...user, roles, rol: roles.includes('ADM') ? 'admin' : 'user' };
}

export const findUser = id => prisma.usuario.findUnique({ where: { id }, select: userSelect });
export const findCredentials = correo => prisma.usuario.findUnique({
  where: { correo }, select: { ...userSelect, claveHash: true }
});

export function createUser({ cedula, password, ...data }, claveHash, roles = ['CLI']) {
  return prisma.usuario.create({
    data: {
      id: cedula, ...data, claveHash,
      usuarioRolList: { create: roles.map(rolId => ({ rolId })) }
    },
    select: userSelect
  });
}
