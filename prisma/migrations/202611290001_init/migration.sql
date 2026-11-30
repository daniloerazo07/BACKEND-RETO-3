-- CreateTable
CREATE TABLE "usuario" (
    "usu_cedula" VARCHAR(10) NOT NULL,
    "usu_nombre" VARCHAR(60) NOT NULL,
    "usu_apellido" VARCHAR(60) NOT NULL,
    "usu_correo" VARCHAR(150) NOT NULL,
    "usu_clave_hash" VARCHAR(255) NOT NULL,
    "usu_telefono" VARCHAR(15),
    "usu_fecha_registro" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usu_estado" VARCHAR(10) NOT NULL DEFAULT 'ACTIVO',

    CONSTRAINT "usuario_pkey" PRIMARY KEY ("usu_cedula")
);

-- CreateTable
CREATE TABLE "rol" (
    "rol_codigo" VARCHAR(5) NOT NULL,
    "rol_nombre" VARCHAR(30) NOT NULL,
    "rol_descripcion" VARCHAR(200),
    "rol_estado" CHAR(1) NOT NULL DEFAULT 'A',

    CONSTRAINT "rol_pkey" PRIMARY KEY ("rol_codigo")
);

-- CreateTable
CREATE TABLE "usuario_rol" (
    "usu_cedula" VARCHAR(10) NOT NULL,
    "rol_codigo" VARCHAR(5) NOT NULL,
    "uro_fecha_asignacion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uro_estado" CHAR(1) NOT NULL DEFAULT 'A',

    CONSTRAINT "usuario_rol_pkey" PRIMARY KEY ("usu_cedula","rol_codigo")
);

-- CreateTable
CREATE TABLE "direccion" (
    "dir_numero" SERIAL NOT NULL,
    "usu_cedula" VARCHAR(10) NOT NULL,
    "dir_alias" VARCHAR(30),
    "dir_provincia" VARCHAR(60) NOT NULL,
    "dir_ciudad" VARCHAR(60) NOT NULL,
    "dir_sector" VARCHAR(80),
    "dir_calle_principal" VARCHAR(120) NOT NULL,
    "dir_calle_secundaria" VARCHAR(120),
    "dir_numero_domicilio" VARCHAR(20),
    "dir_referencia" VARCHAR(250),
    "dir_principal" CHAR(1) NOT NULL DEFAULT 'N',
    "dir_estado" CHAR(1) NOT NULL DEFAULT 'A',

    CONSTRAINT "direccion_pkey" PRIMARY KEY ("dir_numero")
);

-- CreateTable
CREATE TABLE "componente" (
    "cmp_codigo" VARCHAR(10) NOT NULL,
    "cmp_nombre" VARCHAR(80) NOT NULL,
    "cmp_descripcion" VARCHAR(250),
    "cmp_tipo" VARCHAR(15) NOT NULL,
    "cmp_unidad" VARCHAR(10) NOT NULL,
    "cmp_perecible" CHAR(1) NOT NULL,
    "cmp_stock_minimo" DECIMAL(10,2) NOT NULL,
    "cmp_estado" CHAR(1) NOT NULL DEFAULT 'A',

    CONSTRAINT "componente_pkey" PRIMARY KEY ("cmp_codigo")
);

-- CreateTable
CREATE TABLE "producto" (
    "prd_codigo" VARCHAR(10) NOT NULL,
    "prd_nombre" VARCHAR(100) NOT NULL,
    "prd_descripcion" VARCHAR(500),
    "prd_precio" DECIMAL(10,2) NOT NULL,
    "prd_imagen" VARCHAR(500),
    "prd_fecha_creacion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "prd_estado" CHAR(1) NOT NULL DEFAULT 'A',

    CONSTRAINT "producto_pkey" PRIMARY KEY ("prd_codigo")
);

-- CreateTable
CREATE TABLE "producto_componente" (
    "prd_codigo" VARCHAR(10) NOT NULL,
    "cmp_codigo" VARCHAR(10) NOT NULL,
    "pdc_cantidad" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "producto_componente_pkey" PRIMARY KEY ("prd_codigo","cmp_codigo")
);

-- CreateTable
CREATE TABLE "proveedor" (
    "prv_ruc" VARCHAR(13) NOT NULL,
    "prv_razon_social" VARCHAR(150) NOT NULL,
    "prv_contacto" VARCHAR(100),
    "prv_telefono" VARCHAR(15),
    "prv_correo" VARCHAR(150),
    "prv_direccion" VARCHAR(250),
    "prv_estado" CHAR(1) NOT NULL DEFAULT 'A',

    CONSTRAINT "proveedor_pkey" PRIMARY KEY ("prv_ruc")
);

-- CreateTable
CREATE TABLE "proveedor_componente" (
    "prv_ruc" VARCHAR(13) NOT NULL,
    "cmp_codigo" VARCHAR(10) NOT NULL,
    "pvc_codigo_referencia" VARCHAR(30),
    "pvc_estado" CHAR(1) NOT NULL DEFAULT 'A',

    CONSTRAINT "proveedor_componente_pkey" PRIMARY KEY ("prv_ruc","cmp_codigo")
);

-- CreateTable
CREATE TABLE "compra" (
    "com_numero" VARCHAR(15) NOT NULL,
    "prv_ruc" VARCHAR(13) NOT NULL,
    "usu_cedula" VARCHAR(10) NOT NULL,
    "com_numero_documento" VARCHAR(30),
    "com_fecha" DATE NOT NULL,
    "com_fecha_registro" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "com_observacion" VARCHAR(500),
    "com_estado" VARCHAR(10) NOT NULL DEFAULT 'REGISTRADA',

    CONSTRAINT "compra_pkey" PRIMARY KEY ("com_numero")
);

-- CreateTable
CREATE TABLE "detalle_compra" (
    "com_numero" VARCHAR(15) NOT NULL,
    "cmp_codigo" VARCHAR(10) NOT NULL,
    "dco_cantidad" DECIMAL(10,2) NOT NULL,
    "dco_precio_unitario" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "detalle_compra_pkey" PRIMARY KEY ("com_numero","cmp_codigo")
);

-- CreateTable
CREATE TABLE "lote" (
    "lot_codigo" VARCHAR(20) NOT NULL,
    "com_numero" VARCHAR(15) NOT NULL,
    "cmp_codigo" VARCHAR(10) NOT NULL,
    "lot_fecha_ingreso" DATE NOT NULL,
    "lot_fecha_caducidad" DATE,
    "lot_estado" VARCHAR(10) NOT NULL DEFAULT 'ACTIVO',
    "lot_observacion" VARCHAR(300),

    CONSTRAINT "lote_pkey" PRIMARY KEY ("lot_codigo")
);

-- CreateTable
CREATE TABLE "movimiento_inventario" (
    "mov_numero" SERIAL NOT NULL,
    "lot_codigo" VARCHAR(20) NOT NULL,
    "usu_cedula" VARCHAR(10) NOT NULL,
    "ped_numero" VARCHAR(15),
    "mov_tipo" VARCHAR(20) NOT NULL,
    "mov_cantidad" DECIMAL(10,2) NOT NULL,
    "mov_fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mov_motivo" VARCHAR(300),
    "mov_referencia" VARCHAR(50),

    CONSTRAINT "movimiento_inventario_pkey" PRIMARY KEY ("mov_numero")
);

-- CreateTable
CREATE TABLE "detalle_carrito" (
    "usu_cedula" VARCHAR(10) NOT NULL,
    "prd_codigo" VARCHAR(10) NOT NULL,
    "dca_cantidad" INTEGER NOT NULL,
    "dca_fecha_agregado" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dca_fecha_actualizacion" TIMESTAMP(3),

    CONSTRAINT "detalle_carrito_pkey" PRIMARY KEY ("usu_cedula","prd_codigo")
);

-- CreateTable
CREATE TABLE "pedido" (
    "ped_numero" VARCHAR(15) NOT NULL,
    "usu_cedula" VARCHAR(10) NOT NULL,
    "ped_fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ped_costo_envio" DECIMAL(10,2) NOT NULL,
    "ped_observacion" VARCHAR(500),

    CONSTRAINT "pedido_pkey" PRIMARY KEY ("ped_numero")
);

-- CreateTable
CREATE TABLE "detalle_pedido" (
    "ped_numero" VARCHAR(15) NOT NULL,
    "prd_codigo" VARCHAR(10) NOT NULL,
    "dpe_cantidad" INTEGER NOT NULL,
    "dpe_precio_unitario" DECIMAL(10,2) NOT NULL,
    "dpe_mensaje" VARCHAR(250),

    CONSTRAINT "detalle_pedido_pkey" PRIMARY KEY ("ped_numero","prd_codigo")
);

-- CreateTable
CREATE TABLE "reserva_inventario" (
    "ped_numero" VARCHAR(15) NOT NULL,
    "cmp_codigo" VARCHAR(10) NOT NULL,
    "res_cantidad" DECIMAL(10,2) NOT NULL,
    "res_fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "res_estado" VARCHAR(10) NOT NULL DEFAULT 'ACTIVA',

    CONSTRAINT "reserva_inventario_pkey" PRIMARY KEY ("ped_numero","cmp_codigo")
);

-- CreateTable
CREATE TABLE "historial_estado_pedido" (
    "his_numero" SERIAL NOT NULL,
    "ped_numero" VARCHAR(15) NOT NULL,
    "usu_cedula" VARCHAR(10),
    "his_estado" VARCHAR(20) NOT NULL,
    "his_fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "his_observacion" VARCHAR(300),

    CONSTRAINT "historial_estado_pedido_pkey" PRIMARY KEY ("his_numero")
);

-- CreateTable
CREATE TABLE "pago" (
    "pag_numero" SERIAL NOT NULL,
    "ped_numero" VARCHAR(15) NOT NULL,
    "usu_cedula" VARCHAR(10),
    "pag_metodo" VARCHAR(15) NOT NULL,
    "pag_estado" VARCHAR(12) NOT NULL DEFAULT 'PENDIENTE',
    "pag_monto" DECIMAL(10,2) NOT NULL,
    "pag_fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pag_referencia" VARCHAR(100),
    "pag_fecha_confirmacion" TIMESTAMP(3),
    "pag_observacion" VARCHAR(300),

    CONSTRAINT "pago_pkey" PRIMARY KEY ("pag_numero")
);

-- CreateTable
CREATE TABLE "entrega" (
    "ped_numero" VARCHAR(15) NOT NULL,
    "ent_tipo" VARCHAR(10) NOT NULL,
    "ent_fecha_programada" DATE NOT NULL,
    "ent_franja" VARCHAR(10),
    "ent_nombre_destinatario" VARCHAR(100),
    "ent_telefono_destinatario" VARCHAR(15),
    "ent_provincia" VARCHAR(60),
    "ent_ciudad" VARCHAR(60),
    "ent_sector" VARCHAR(80),
    "ent_calle_principal" VARCHAR(120),
    "ent_calle_secundaria" VARCHAR(120),
    "ent_numero_domicilio" VARCHAR(20),
    "ent_referencia" VARCHAR(250),
    "ent_instruccion" VARCHAR(500),
    "ent_fecha_real" TIMESTAMP(3),

    CONSTRAINT "entrega_pkey" PRIMARY KEY ("ped_numero")
);

-- CreateTable
CREATE TABLE "factura" (
    "fac_numero" VARCHAR(20) NOT NULL,
    "ped_numero" VARCHAR(15) NOT NULL,
    "fac_fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fac_identificacion" VARCHAR(13) NOT NULL,
    "fac_nombre_razon_social" VARCHAR(150) NOT NULL,
    "fac_direccion" VARCHAR(250) NOT NULL,
    "fac_correo" VARCHAR(150),
    "fac_telefono" VARCHAR(15),
    "fac_subtotal" DECIMAL(10,2) NOT NULL,
    "fac_iva" DECIMAL(10,2) NOT NULL,
    "fac_total" DECIMAL(10,2) NOT NULL,
    "fac_estado" VARCHAR(10) NOT NULL DEFAULT 'EMITIDA',

    CONSTRAINT "factura_pkey" PRIMARY KEY ("fac_numero")
);

-- CreateTable
CREATE TABLE "detalle_factura" (
    "fac_numero" VARCHAR(20) NOT NULL,
    "prd_codigo" VARCHAR(10) NOT NULL,
    "dfa_cantidad" INTEGER NOT NULL,
    "dfa_descripcion" VARCHAR(150) NOT NULL,
    "dfa_precio_unitario" DECIMAL(10,2) NOT NULL,
    "dfa_subtotal" DECIMAL(10,2) NOT NULL,
    "dfa_porcentaje_iva" DECIMAL(5,2) NOT NULL,
    "dfa_valor_iva" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "detalle_factura_pkey" PRIMARY KEY ("fac_numero","prd_codigo")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuario_usu_correo_key" ON "usuario"("usu_correo");

-- CreateIndex
CREATE UNIQUE INDEX "rol_rol_nombre_key" ON "rol"("rol_nombre");

-- CreateIndex
CREATE INDEX "usuario_rol_rol_codigo_idx" ON "usuario_rol"("rol_codigo");

-- CreateIndex
CREATE INDEX "direccion_usu_cedula_idx" ON "direccion"("usu_cedula");

-- CreateIndex
CREATE UNIQUE INDEX "componente_cmp_nombre_key" ON "componente"("cmp_nombre");

-- CreateIndex
CREATE UNIQUE INDEX "producto_prd_nombre_key" ON "producto"("prd_nombre");

-- CreateIndex
CREATE INDEX "producto_componente_cmp_codigo_idx" ON "producto_componente"("cmp_codigo");

-- CreateIndex
CREATE INDEX "proveedor_componente_cmp_codigo_idx" ON "proveedor_componente"("cmp_codigo");

-- CreateIndex
CREATE INDEX "compra_prv_ruc_idx" ON "compra"("prv_ruc");

-- CreateIndex
CREATE INDEX "compra_usu_cedula_idx" ON "compra"("usu_cedula");

-- CreateIndex
CREATE UNIQUE INDEX "compra_prv_ruc_com_numero_documento_key" ON "compra"("prv_ruc", "com_numero_documento");

-- CreateIndex
CREATE INDEX "detalle_compra_cmp_codigo_idx" ON "detalle_compra"("cmp_codigo");

-- CreateIndex
CREATE INDEX "lote_com_numero_cmp_codigo_idx" ON "lote"("com_numero", "cmp_codigo");

-- CreateIndex
CREATE INDEX "movimiento_inventario_lot_codigo_idx" ON "movimiento_inventario"("lot_codigo");

-- CreateIndex
CREATE INDEX "movimiento_inventario_usu_cedula_idx" ON "movimiento_inventario"("usu_cedula");

-- CreateIndex
CREATE INDEX "movimiento_inventario_ped_numero_idx" ON "movimiento_inventario"("ped_numero");

-- CreateIndex
CREATE INDEX "detalle_carrito_prd_codigo_idx" ON "detalle_carrito"("prd_codigo");

-- CreateIndex
CREATE INDEX "pedido_usu_cedula_idx" ON "pedido"("usu_cedula");

-- CreateIndex
CREATE INDEX "detalle_pedido_prd_codigo_idx" ON "detalle_pedido"("prd_codigo");

-- CreateIndex
CREATE INDEX "reserva_inventario_cmp_codigo_idx" ON "reserva_inventario"("cmp_codigo");

-- CreateIndex
CREATE INDEX "historial_estado_pedido_ped_numero_idx" ON "historial_estado_pedido"("ped_numero");

-- CreateIndex
CREATE INDEX "historial_estado_pedido_usu_cedula_idx" ON "historial_estado_pedido"("usu_cedula");

-- CreateIndex
CREATE INDEX "pago_ped_numero_idx" ON "pago"("ped_numero");

-- CreateIndex
CREATE INDEX "pago_usu_cedula_idx" ON "pago"("usu_cedula");

-- CreateIndex
CREATE UNIQUE INDEX "factura_ped_numero_key" ON "factura"("ped_numero");

-- CreateIndex
CREATE INDEX "detalle_factura_prd_codigo_idx" ON "detalle_factura"("prd_codigo");

-- AddForeignKey
ALTER TABLE "usuario_rol" ADD CONSTRAINT "usuario_rol_usu_cedula_fkey" FOREIGN KEY ("usu_cedula") REFERENCES "usuario"("usu_cedula") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "usuario_rol" ADD CONSTRAINT "usuario_rol_rol_codigo_fkey" FOREIGN KEY ("rol_codigo") REFERENCES "rol"("rol_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "direccion" ADD CONSTRAINT "direccion_usu_cedula_fkey" FOREIGN KEY ("usu_cedula") REFERENCES "usuario"("usu_cedula") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "producto_componente" ADD CONSTRAINT "producto_componente_prd_codigo_fkey" FOREIGN KEY ("prd_codigo") REFERENCES "producto"("prd_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "producto_componente" ADD CONSTRAINT "producto_componente_cmp_codigo_fkey" FOREIGN KEY ("cmp_codigo") REFERENCES "componente"("cmp_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "proveedor_componente" ADD CONSTRAINT "proveedor_componente_prv_ruc_fkey" FOREIGN KEY ("prv_ruc") REFERENCES "proveedor"("prv_ruc") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "proveedor_componente" ADD CONSTRAINT "proveedor_componente_cmp_codigo_fkey" FOREIGN KEY ("cmp_codigo") REFERENCES "componente"("cmp_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "compra" ADD CONSTRAINT "compra_prv_ruc_fkey" FOREIGN KEY ("prv_ruc") REFERENCES "proveedor"("prv_ruc") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "compra" ADD CONSTRAINT "compra_usu_cedula_fkey" FOREIGN KEY ("usu_cedula") REFERENCES "usuario"("usu_cedula") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "detalle_compra" ADD CONSTRAINT "detalle_compra_com_numero_fkey" FOREIGN KEY ("com_numero") REFERENCES "compra"("com_numero") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "detalle_compra" ADD CONSTRAINT "detalle_compra_cmp_codigo_fkey" FOREIGN KEY ("cmp_codigo") REFERENCES "componente"("cmp_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "lote" ADD CONSTRAINT "lote_com_numero_cmp_codigo_fkey" FOREIGN KEY ("com_numero", "cmp_codigo") REFERENCES "detalle_compra"("com_numero", "cmp_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_inventario" ADD CONSTRAINT "movimiento_inventario_lot_codigo_fkey" FOREIGN KEY ("lot_codigo") REFERENCES "lote"("lot_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_inventario" ADD CONSTRAINT "movimiento_inventario_usu_cedula_fkey" FOREIGN KEY ("usu_cedula") REFERENCES "usuario"("usu_cedula") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "movimiento_inventario" ADD CONSTRAINT "movimiento_inventario_ped_numero_fkey" FOREIGN KEY ("ped_numero") REFERENCES "pedido"("ped_numero") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "detalle_carrito" ADD CONSTRAINT "detalle_carrito_usu_cedula_fkey" FOREIGN KEY ("usu_cedula") REFERENCES "usuario"("usu_cedula") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "detalle_carrito" ADD CONSTRAINT "detalle_carrito_prd_codigo_fkey" FOREIGN KEY ("prd_codigo") REFERENCES "producto"("prd_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pedido" ADD CONSTRAINT "pedido_usu_cedula_fkey" FOREIGN KEY ("usu_cedula") REFERENCES "usuario"("usu_cedula") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "detalle_pedido" ADD CONSTRAINT "detalle_pedido_ped_numero_fkey" FOREIGN KEY ("ped_numero") REFERENCES "pedido"("ped_numero") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "detalle_pedido" ADD CONSTRAINT "detalle_pedido_prd_codigo_fkey" FOREIGN KEY ("prd_codigo") REFERENCES "producto"("prd_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reserva_inventario" ADD CONSTRAINT "reserva_inventario_ped_numero_fkey" FOREIGN KEY ("ped_numero") REFERENCES "pedido"("ped_numero") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "reserva_inventario" ADD CONSTRAINT "reserva_inventario_cmp_codigo_fkey" FOREIGN KEY ("cmp_codigo") REFERENCES "componente"("cmp_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "historial_estado_pedido" ADD CONSTRAINT "historial_estado_pedido_ped_numero_fkey" FOREIGN KEY ("ped_numero") REFERENCES "pedido"("ped_numero") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "historial_estado_pedido" ADD CONSTRAINT "historial_estado_pedido_usu_cedula_fkey" FOREIGN KEY ("usu_cedula") REFERENCES "usuario"("usu_cedula") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pago" ADD CONSTRAINT "pago_ped_numero_fkey" FOREIGN KEY ("ped_numero") REFERENCES "pedido"("ped_numero") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pago" ADD CONSTRAINT "pago_usu_cedula_fkey" FOREIGN KEY ("usu_cedula") REFERENCES "usuario"("usu_cedula") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "entrega" ADD CONSTRAINT "entrega_ped_numero_fkey" FOREIGN KEY ("ped_numero") REFERENCES "pedido"("ped_numero") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "factura" ADD CONSTRAINT "factura_ped_numero_fkey" FOREIGN KEY ("ped_numero") REFERENCES "pedido"("ped_numero") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "detalle_factura" ADD CONSTRAINT "detalle_factura_fac_numero_fkey" FOREIGN KEY ("fac_numero") REFERENCES "factura"("fac_numero") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "detalle_factura" ADD CONSTRAINT "detalle_factura_prd_codigo_fkey" FOREIGN KEY ("prd_codigo") REFERENCES "producto"("prd_codigo") ON DELETE RESTRICT ON UPDATE RESTRICT;
