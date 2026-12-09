ALTER TABLE componente ADD COLUMN cmp_dias_vida_util INTEGER;
ALTER TABLE componente ADD CONSTRAINT componente_dias_vida_util_check
  CHECK (cmp_dias_vida_util IS NULL OR (cmp_perecible = 'S' AND cmp_dias_vida_util BETWEEN 1 AND 99999));
