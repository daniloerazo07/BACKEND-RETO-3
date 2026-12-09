ALTER TABLE producto ADD COLUMN prd_inactivo_por_stock BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE producto ADD CONSTRAINT producto_inactivo_por_stock_check
  CHECK (NOT prd_inactivo_por_stock OR prd_estado = 'I');
