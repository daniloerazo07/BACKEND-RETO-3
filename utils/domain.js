import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { fail } from './http.js';

export const money = (value = 0) => new Prisma.Decimal(value);
export const sum = values => values.reduce((total, value) => total.plus(value), money());
export const code = prefix => prefix + randomBytes(6).toString('hex').toUpperCase();
export const amount = value => Number(value.toFixed(2));

export function today() {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Guayaquil' }).format();
  return calendarDate(date);
}

export function calendarDate(value) {
  const date = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
    fail(400, 'La fecha indicada no es válida.');
  }
  return date;
}

export function checkedMoney(value) {
  if (value.isNegative() || value.gt('99999999.99')) fail(400, 'El total supera el importe permitido.');
  return value;
}
