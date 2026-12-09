ALTER TABLE "pedido"
ADD COLUMN "ped_porcentaje_iva" DECIMAL(5, 2),
ADD CONSTRAINT "pedido_porcentaje_iva_valido" CHECK ("ped_porcentaje_iva" BETWEEN 0 AND 100);
