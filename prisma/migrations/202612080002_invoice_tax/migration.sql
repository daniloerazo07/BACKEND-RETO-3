ALTER TABLE "detalle_factura"
ADD COLUMN "dfa_precio_incluye_iva" BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE "detalle_factura"
DROP CONSTRAINT "detalle_factura_check",
ADD CONSTRAINT "detalle_factura_importe_valido" CHECK (
  "dfa_cantidad" * "dfa_precio_unitario" =
  "dfa_subtotal" + CASE WHEN "dfa_precio_incluye_iva" THEN "dfa_valor_iva" ELSE 0 END
);
