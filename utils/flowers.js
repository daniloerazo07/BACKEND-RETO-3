const shelfLife = [
  [5, /tulipan|hortensia|peonia|ranuncul/],
  [6, /girasol|gerbera/],
  [7, /rosa|lirio/],
  [8, /clavel|crisantem|alstroemeria|astromelia|eucalipt|ruscus|follaje/]
];

export function shelfDays(component) {
  if (component.perecible !== 'S') return null;
  if (component.diasVidaUtil != null) return component.diasVidaUtil;
  const name = component.nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  // Plazo académico conservador para lisianthus, flor de temporada y nuevas especies.
  return shelfLife.find(([, species]) => species.test(name))?.[0] ?? (component.tipo === 'FOLLAJE' ? 8 : 5);
}

export function expirationDate(component, received) {
  const days = shelfDays(component);
  return days === null ? null : new Date(received.valueOf() + days * 86_400_000);
}
