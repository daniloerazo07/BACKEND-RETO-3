ALTER TABLE usuario ADD CHECK (usu_cedula ~ '^[0-9]{10}$');
ALTER TABLE usuario ADD CHECK (usu_estado IN ('ACTIVO', 'INACTIVO', 'BLOQUEADO'));
ALTER TABLE rol ADD CHECK (rol_estado IN ('A', 'I'));
ALTER TABLE usuario_rol ADD CHECK (uro_estado IN ('A', 'I'));
ALTER TABLE direccion ADD CHECK (dir_principal IN ('S', 'N'));
ALTER TABLE direccion ADD CHECK (dir_estado IN ('A', 'I'));
ALTER TABLE componente ADD CHECK (cmp_tipo IN ('FLOR', 'FOLLAJE', 'INSUMO', 'ENVOLTURA', 'DECORACION'));
ALTER TABLE componente ADD CHECK (cmp_unidad IN ('TALLO', 'UNIDAD', 'METRO', 'PAQUETE'));
ALTER TABLE componente ADD CHECK (cmp_perecible IN ('S', 'N'));
ALTER TABLE componente ADD CHECK (cmp_stock_minimo >= 0);
ALTER TABLE componente ADD CHECK (cmp_estado IN ('A', 'I'));
ALTER TABLE producto ADD CHECK (prd_precio > 0);
ALTER TABLE producto ADD CHECK (prd_estado IN ('A', 'I'));
ALTER TABLE producto_componente ADD CHECK (pdc_cantidad > 0);
ALTER TABLE proveedor ADD CHECK (prv_ruc ~ '^[0-9]{13}$');
ALTER TABLE proveedor ADD CHECK (prv_estado IN ('A', 'I'));
ALTER TABLE proveedor_componente ADD CHECK (pvc_estado IN ('A', 'I'));
ALTER TABLE compra ADD CHECK (com_estado IN ('REGISTRADA', 'ANULADA'));
ALTER TABLE detalle_compra ADD CHECK (dco_cantidad > 0);
ALTER TABLE detalle_compra ADD CHECK (dco_precio_unitario >= 0);
ALTER TABLE lote ADD CHECK (lot_estado IN ('ACTIVO', 'BLOQUEADO'));
ALTER TABLE movimiento_inventario ADD CHECK (mov_tipo IN ('COMPRA', 'PRODUCCION', 'CADUCIDAD', 'DETERIORO', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO'));
ALTER TABLE movimiento_inventario ADD CHECK (mov_cantidad > 0);
ALTER TABLE detalle_carrito ADD CHECK (dca_cantidad BETWEEN 1 AND 99999);
ALTER TABLE pedido ADD CHECK (ped_costo_envio >= 0);
ALTER TABLE detalle_pedido ADD CHECK (dpe_cantidad BETWEEN 1 AND 99999);
ALTER TABLE detalle_pedido ADD CHECK (dpe_precio_unitario > 0);
ALTER TABLE reserva_inventario ADD CHECK (res_cantidad > 0);
ALTER TABLE reserva_inventario ADD CHECK (res_estado IN ('ACTIVA', 'LIBERADA', 'CONSUMIDA'));
ALTER TABLE historial_estado_pedido ADD CHECK (his_estado IN ('PENDIENTE_PAGO', 'CONFIRMADO', 'EN_PREPARACION', 'LISTO_ENVIO', 'ENVIADO', 'ENTREGADO', 'CANCELADO'));
ALTER TABLE pago ADD CHECK (pag_metodo IN ('TARJETA', 'TRANSFERENCIA', 'EFECTIVO'));
ALTER TABLE pago ADD CHECK (pag_estado IN ('PENDIENTE', 'CONFIRMADO', 'RECHAZADO', 'CANCELADO'));
ALTER TABLE pago ADD CHECK (pag_monto > 0);
ALTER TABLE entrega ADD CHECK (ent_tipo IN ('DOMICILIO', 'RETIRO'));
ALTER TABLE entrega ADD CHECK (ent_franja IN ('MANANA', 'TARDE', 'NOCHE'));
ALTER TABLE factura ADD CHECK (fac_identificacion ~ '^([0-9]{10}|[0-9]{13})$');
ALTER TABLE factura ADD CHECK (fac_subtotal >= 0);
ALTER TABLE factura ADD CHECK (fac_iva >= 0);
ALTER TABLE factura ADD CHECK (fac_estado IN ('EMITIDA', 'ANULADA'));
ALTER TABLE detalle_factura ADD CHECK (dfa_cantidad BETWEEN 1 AND 99999);
ALTER TABLE detalle_factura ADD CHECK (dfa_precio_unitario > 0);
ALTER TABLE detalle_factura ADD CHECK (dfa_subtotal >= 0);
ALTER TABLE detalle_factura ADD CHECK (dfa_porcentaje_iva BETWEEN 0 AND 100);
ALTER TABLE detalle_factura ADD CHECK (dfa_valor_iva >= 0);
ALTER TABLE lote ADD CHECK (lot_fecha_caducidad >= lot_fecha_ingreso);
ALTER TABLE factura ADD CHECK (fac_total = fac_subtotal + fac_iva);
ALTER TABLE detalle_factura ADD CHECK (dfa_subtotal + dfa_valor_iva = dfa_cantidad * dfa_precio_unitario);
CREATE UNIQUE INDEX direccion_principal_activa ON direccion(usu_cedula) WHERE dir_principal='S' AND dir_estado='A';
CREATE UNIQUE INDEX pago_confirmado ON pago(ped_numero) WHERE pag_estado='CONFIRMADO';
ALTER TABLE movimiento_inventario ADD CHECK (
  (mov_tipo = 'PRODUCCION') = (ped_numero IS NOT NULL)
  AND (mov_tipo IN ('COMPRA', 'PRODUCCION') OR NULLIF(BTRIM(mov_motivo), '') IS NOT NULL)
);
ALTER TABLE pago ADD CHECK (pag_estado <> 'CONFIRMADO' OR pag_fecha_confirmacion IS NOT NULL);
ALTER TABLE entrega ADD CHECK (
  ent_tipo <> 'DOMICILIO' OR (
    NULLIF(BTRIM(ent_nombre_destinatario), '') IS NOT NULL
    AND NULLIF(BTRIM(ent_telefono_destinatario), '') IS NOT NULL
    AND NULLIF(BTRIM(ent_provincia), '') IS NOT NULL AND NULLIF(BTRIM(ent_ciudad), '') IS NOT NULL
    AND NULLIF(BTRIM(ent_calle_principal), '') IS NOT NULL AND ent_franja IS NOT NULL
  )
);
CREATE INDEX lote_componente_caducidad ON lote(cmp_codigo, lot_fecha_caducidad);
CREATE INDEX movimiento_lote_fecha ON movimiento_inventario(lot_codigo, mov_fecha);
CREATE INDEX historial_pedido_fecha ON historial_estado_pedido(ped_numero, his_fecha DESC, his_numero DESC);
CREATE INDEX reserva_componente_estado ON reserva_inventario(cmp_codigo, res_estado);
CREATE INDEX pedido_usuario_fecha ON pedido(usu_cedula, ped_fecha);
CREATE INDEX pago_pedido_estado ON pago(ped_numero, pag_estado);
