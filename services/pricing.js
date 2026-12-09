import { checkedMoney, money } from '../utils/domain.js';

export function taxOn(base, rate) {
  return base.times(rate).div(100).toDecimalPlaces(2);
}

export function totals(subtotal, rate, shipping = money()) {
  const base = subtotal.plus(shipping);
  const tax = taxOn(base, rate);
  return { base, tax, total: checkedMoney(base.plus(tax)) };
}
