# Violetta Floristería · Backend

API REST de la tienda académica de arreglos florales. Gestiona catálogo, cuentas, roles, carrito, pedidos, inventario y comprobantes de prueba.

- [Frontend en GitHub](https://github.com/daniloerazo07/FRONTEND-RETO-3)
- [Backend en GitHub](https://github.com/daniloerazo07/BACKEND-RETO-3)

## Ejecutar en local

Requiere Node.js 22 o superior, npm y PostgreSQL 15 o superior. Crea una base vacía, instala las dependencias y copia la configuración de ejemplo.

```bash
npm ci
cp .env.example .env
```

En PowerShell usa `Copy-Item .env.example .env`. Define `DATABASE_URL` y elige una clave inicial de 12 caracteres o más y hasta 72 bytes. Ejecuta los comandos desde la raíz del backend.

```bash
npm run db:generate
npm run db:deploy
npm run db:seed
npm start
```

Comprueba PostgreSQL en [localhost:5050/api/v1/salud](http://localhost:5050/api/v1/salud). Sirve el frontend desde su propio repositorio.

| Variable | Finalidad |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL. |
| `DATABASE_SCHEMA` | Esquema explícito de la aplicación (por ejemplo `violetta_rda3`). |
| `PORT` | Puerto HTTP. En local, `5050`. Render asigna el puerto del servicio. |
| `CORS_ORIGINS` | Orígenes HTTPS autorizados, separados por comas. En producción incluye `https://daniloerazo07.github.io` y, mientras siga activo, `https://violetta-rda3-web.onrender.com`. |
| `JWT_SECRET` | Clave secreta (>= 32 caracteres) para firmar tokens JWT `HS256`. |
| `JWT_EXPIRES_SECONDS` | Tiempo de vida del JWT en segundos (por defecto `28800`, equivalente a 8 horas). |
| `IVA_PORCENTAJE` | Tasa inicial de IVA (0 por defecto). Se puede editar desde Administración → Configuración comercial. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_ID`, `SEED_ADMIN_PASSWORD` | Cuenta administradora inicial para una base vacía. |
| `SEED_SECONDARY_ADMIN` | Alta opcional administrada en el entorno privado. El valor JSON contiene `id`, `correo` y `claveHash` bcrypt de coste 12. El seed conserva el acceso de las cuentas existentes. |

## MVC y persistencia

| Capa | Ubicación | Responsabilidad |
|---|---|---|
| Rutas y middleware | `routes/`, `middleware/` | Recursos HTTP, CORS, autenticación, autorización, validación y errores. |
| Controladores | `controllers/` | Reciben entradas validadas y entregan la representación JSON. |
| Servicios y modelos | `services/`, `models/` | Coordinan las reglas de negocio y la persistencia con Prisma. |
| Esquema y carga inicial | `prisma/`, `data/productos.json` | Modelos, migraciones, seed y catálogo inicial. |

## Del lote a la entrega

1. En **Compras y recepción**, el personal elige un proveedor y agrega los componentes recibidos a la misma compra. Puede indicar el código de cada lote o dejar que la API lo genere. La recepción crea los detalles, lotes y entradas de Kardex en una transacción.
2. En **Arreglos**, el administrador registra las ocasiones y la receta. La API toma el último precio de compra de cada componente y calcula el PVP con un margen del 50 %. La tienda calcula cuántos arreglos puede fabricar con los componentes disponibles y sus reservas.
3. Un cliente autenticado agrega el arreglo, elige su domicilio, destinatario, fecha y franja y pulsa **Pagar**. La API suma la tarifa provincial y el IVA, registra el pago académico confirmado, reserva los componentes, guarda una copia de la dirección y vacía el carrito. El mismo `Idempotency-Key` recupera el pedido si se repite la solicitud.
4. En **Pedidos y producción**, el personal marca **En preparación**. La misma transacción consume las reservas por lote, escribe `Salida por venta e-commerce - Pedido #<número>` y emite la factura del pedido pagado. **Ver orden de producción** muestra los componentes y los lotes efectivamente consumidos. Una falta de existencias identifica el componente y permite reintentar tras reponerlo.
5. El personal marca **Listo para entrega** y **Enviado**. El cliente abre **Mi cuenta → Mis pedidos** y pulsa **Confirmar que recibí mi pedido**. El personal también puede registrar la entrega. Ambas acciones conservan una sola fecha efectiva y un solo evento final en el historial.
6. Para demostrar entregas independientes, un mismo cliente puede hacer tres pedidos, cada uno con su dirección. Editar luego su libreta conserva las direcciones que figuraban en esos pedidos.

### IVA y tarifas de envío

El carrito devuelve el IVA configurado y el importe sobre los arreglos. Cuando el cliente elige su destino, el checkout calcula el IVA sobre arreglos más envío, con redondeo a centavos. Quito tiene envío gratis. Las demás ciudades usan la tarifa de su provincia. Los valores iniciales son académicos, van de USD 3,50 a USD 15 y se editan en **Administración → Zonas de entrega**.

La API vuelve a calcular el precio al confirmar el pedido y solicita revisar el total si la cotización cambió. Los pedidos nuevos conservan la tarifa y la tasa aplicadas para emitir el comprobante. La migración deja la tasa de los pedidos históricos vacía para conservar su total y el cálculo anterior del comprobante.

### Inventario y permisos de edición

| Regla | Aplicación |
|---|---|
| Vida útil | Los componentes perecibles admiten un plazo en días desde el ingreso. Los componentes sin plazo configurado usan el valor de su especie. Editar el plazo recalcula la fecha de caducidad de cada lote del componente. |
| Vigencia | El lote se puede usar durante su fecha de vencimiento en Ecuador continental. A partir del día siguiente, el procesamiento de caducidades da de baja el saldo positivo. Para los lotes históricos todavía sin recalcular se usa la fecha más temprana entre la registrada y la que indica la vida útil. |
| Salidas | Para perecibles se consume primero lo que antes vence (FEFO). Para insumos sin vencimiento se sigue la fecha de ingreso. Los empates se resuelven por código. |
| Caducidad | La recepción retroactiva y la consulta operativa de inventario procesan caducidades. El botón **Procesar caducidades** permite repetir la revisión. La salida `Salida por caducidad` deja el saldo en cero y conserva el lote. |
| Lotes y Kardex | El formulario de notas edita `lot_observacion` en el lote y usa el campo libre `mov_referencia` en el Kardex. El pedido vinculado, el motivo, el tipo, la cantidad y la fecha del movimiento se conservan. |
| Compras | Se pueden corregir proveedor habilitado, cantidades por lote, estado y observaciones. Los cambios de cantidad crean ajustes compensatorios. Anular una compra requiere saldo suficiente y respeta las reservas activas. |
| Factura e historial | Anular cambia la factura a `ANULADA`. Los eventos de historial se consultan en modo de lectura. |

## Correspondencia entre tablas y secciones

La API ofrece al rol administrador consultas de solo lectura, paginadas y con filtros, para las 22 tablas de negocio mediante `/admin/tablas`. El frontend las representa mediante secciones funcionales de Administración, como Usuarios, Arreglos, Inventario, Compras y Pedidos. Las operaciones sobre pedidos, facturas, compras y reservas se ejecutan a través de sus servicios para mantener consistentes los registros relacionados.

| Tabla PostgreSQL | Sección de Administración | Operación principal |
|---|---|---|
| `usuario` | Usuarios | Crear personal y gestionar el estado de una cuenta |
| `rol` | Roles | Consultar los roles configurados |
| `usuario_rol` | Asignación de roles | Asignar roles a una cuenta |
| `direccion` | Direcciones y ciudades | Consultar direcciones y administrar cobertura |
| `producto` | Arreglos | Crear, editar o desactivar un arreglo |
| `componente` | Componentes e inventario | Gestionar insumos y consultar saldos |
| `producto_componente` | Recetas | Editar componentes y cantidades de un arreglo |
| `proveedor` | Proveedores | Registrar y actualizar proveedores |
| `proveedor_componente` | Insumos por proveedor | Gestionar las asociaciones habilitadas |
| `compra` | Compras y recepción | Registrar, corregir o anular una recepción |
| `detalle_compra` | Detalles de compra | Consultar líneas y corregir cantidades por recepción |
| `lote` | Lotes y caducidad | Consultar vigencia, procesar vencimientos y anotar |
| `movimiento_inventario` | Kardex | Consultar entradas y salidas, registrar ajustes y anotar |
| `reserva_inventario` | Reservas de stock | Consultar reservas activas, consumidas o liberadas |
| `detalle_carrito` | Carritos | Consultar líneas del carrito persistente |
| `pedido` | Pedidos y producción | Consultar la orden de producción y avanzar el pedido |
| `detalle_pedido` | Arreglos por pedido | Consultar cantidades y precios históricos |
| `historial_estado_pedido` | Historial de pedidos | Consultar los eventos inmutables |
| `pago` | Pagos | Consultar los intentos y sus resultados |
| `entrega` | Entregas | Consultar destino, programación y fecha efectiva |
| `factura` | Facturas | Consultar y anular comprobantes académicos |
| `detalle_factura` | Detalles de factura | Consultar las líneas y totales emitidos |

El esquema conserva sus 8 claves primarias compuestas y 30 relaciones foráneas. Las sesiones, los destinos de las 24 provincias, los metadatos de ocasiones y la configuración comercial usan documentos privados de la misma base mediante la API de objetos grandes de PostgreSQL. La propiedad del documento se comprueba mediante su identificador de aplicación y esquema antes de actualizarlo. Las escrituras concurrentes del mismo documento se coordinan con un bloqueo transaccional. Las direcciones reales y sus copias de entrega siguen en `direccion` y `entrega`. Para respaldar todo el despliegue, el volcado debe incluir los objetos grandes.

## Autenticación y permisos (JWT)

La API implementa autenticación mediante **JSON Web Tokens (JWT)** firmados con `HS256` (`jsonwebtoken`). Al iniciar sesión (`POST /api/v1/auth/login`) o registrarse (`POST /api/v1/auth/register`), el servidor emite el JWT en una cookie `HttpOnly`, `Secure` y `SameSite=None` en producción; el cuerpo devuelve solo `{ usuario, expiraEn }`. Angular envía esa cookie con credenciales y restaura la sesión consultando `/api/v1/auth/me`. El token no se expone a JavaScript ni se almacena en `localStorage` o `sessionStorage`. Al cerrar sesión (`POST /api/v1/auth/logout`), el identificador `jti` del token se registra en PostgreSQL como revocado.

El registro público asigna `CLI` y concede acceso a recursos propios. El rol `EMP` atiende operaciones. El rol `ADM` administra usuarios, catálogo y las consultas autorizadas. La API aplica bcrypt, validación y sanitización de datos, límite de peticiones, Helmet, CORS con lista explícita y transacciones para operaciones relacionadas.

Cada respuesta lleva un `X-Correlation-Id`. Los logs registran método, plantilla de ruta, estado HTTP y duración. Si hay un error inesperado, el servidor registra su tipo y devuelve un mensaje genérico con el identificador de solicitud.

## API REST

Prefijo recomendado `/api/v1`. También está disponible `/api`. En POST, PUT, PATCH y DELETE agrega `X-Violetta-Request: 1`. Para cuerpo JSON agrega `Content-Type: application/json`. Las listas paginadas incluyen `data`, `page`, `limit`, `total` y `totalPages`.

| Recurso | Método y ruta | Acceso |
|---|---|---|
| Salud | GET `/salud` | Público |
| Cuenta | POST `/auth/register`, `/auth/login`, `/auth/logout` y GET `/auth/me` | Cuenta propia para consultar la identidad |
| Destinos y opciones | GET `/destinos` y `/opciones`. POST `/admin/ciudades` | Consulta pública y alta administrativa |
| Catálogo | GET `/productos`, `/productos/:id`, `/productos/:id/disponibilidad` | Público |
| Arreglos | POST `/productos`, PUT y DELETE `/productos/:id`, PUT `/productos/:id/receta` | ADMINISTRADOR |
| Direcciones | GET y POST `/direcciones`, PUT y DELETE `/direcciones/:id` | CLIENTE propietario |
| Carrito | GET y DELETE `/carrito`, POST `/carrito/items`, PUT y DELETE `/carrito/items/:productoId` | CLIENTE propietario |
| Pedidos | POST `/pedidos`, GET `/pedidos/mis-pedidos` | CLIENTE propietario |
| Seguimiento | GET `/pedidos/:id`, `/pedidos/:id/historial`, `/pedidos/:id/entrega` y PATCH `/pedidos/:id/cancelar` | Propietario o personal |
| Recepción del cliente | PATCH `/pedidos/:id/recibir` | CLIENTE propietario del pedido enviado |
| Orden de producción | GET `/pedidos/:id/produccion` | EMPLEADO o ADMINISTRADOR |
| Operación | GET `/pedidos` y PATCH `/pedidos/:id/estado` | EMPLEADO o ADMINISTRADOR |
| Registro manual de pedidos | POST `/pedidos/registro`, GET `/pedidos/clientes` y GET `/pedidos/clientes/:id/direcciones` | EMPLEADO o ADMINISTRADOR |
| Reposición de arreglos | GET `/productos/reabastecidos` y PATCH `/productos/:id/reactivacion` | ADMINISTRADOR |
| Pagos | POST `/pedidos/:id/pagos` y PATCH `/pedidos/:id/pagos/:pagoId/referencia` | CLIENTE propietario |
| Historial de pagos | GET `/pagos` con fecha de registro, fecha de confirmación, estado, referencia y monto | EMPLEADO o ADMINISTRADOR |
| Verificación de intentos históricos | PATCH `/pedidos/:id/pagos/:pagoId/confirmar` o `/rechazar` | EMPLEADO o ADMINISTRADOR |
| Entregas y comprobantes | GET `/entregas` y `/facturas`, POST `/pedidos/:id/factura` y PATCH `/facturas/:id/anular` | EMPLEADO o ADMINISTRADOR |
| Consulta de comprobante | GET `/pedidos/:id/factura` o `/facturas/:id` | Propietario o personal |
| Inventario | GET `/componentes`, `/inventario/lotes`, `/inventario/movimientos`, `/inventario/reservas` y `/inventario/alertas` | EMPLEADO o ADMINISTRADOR |
| Ajustes | POST `/inventario/ajustes` y `/inventario/caducidades`. PATCH `/inventario/lotes/:id/observacion` y `/inventario/movimientos/:id/observacion` | EMPLEADO o ADMINISTRADOR |
| Compras y proveedores | GET y POST `/compras`, GET y PATCH `/compras/:id`, GET y POST `/proveedores`, PUT `/proveedores/:id/componentes` | EMPLEADO o ADMINISTRADOR |
| Mantenimiento | POST `/componentes`, PUT y DELETE `/componentes/:id`, PATCH `/componentes/:id/vida-util`, DELETE `/proveedores/:id` | ADMINISTRADOR |
| Panel operativo | GET `/admin/resumen` y `/admin/productos` | EMPLEADO o ADMINISTRADOR |
| Configuración de IVA | GET y PUT `/admin/configuracion-comercial` | ADMINISTRADOR |
| Tarifas de envío | GET `/destinos/tarifas` y PUT `/admin/tarifas-envio` | Consulta pública y edición de ADMINISTRADOR |
| Roles | GET `/admin/roles`, GET y POST `/admin/usuarios`, PATCH `/admin/usuarios/:id/estado`, PUT `/admin/usuarios/:id/roles` | ADMINISTRADOR |
| Consulta del MER | GET `/admin/tablas`, `/admin/tablas/:tabla/meta`, `/admin/tablas/:tabla` y `/admin/tablas/:tabla/:id` | ADMINISTRADOR |

La API devuelve `201` al crear un recurso, `204` en bajas sin cuerpo, `400` para entradas inválidas, `401` para sesiones ausentes o caducadas, `403` para permisos insuficientes, `404` para recursos inaccesibles y `409` cuando una regla de estado o integridad impide una operación.

## Verificar el backend

Aplica migraciones y seed a una base de pruebas separada. Define `TEST_DATABASE_URL` y `SEED_ADMIN_PASSWORD` con la clave inicial de la cuenta administradora de esa base. Ejecuta `npm test` y `npm run lint`. La suite comprueba PostgreSQL, CORS, autenticación y roles, CRUD de arreglos, carrito, pedidos, comprobantes y stock. En el alta de arreglos comprueba el código `PRD` que genera la API, verifica la edición con una consulta y confirma que la baja devuelve `204` y retira el arreglo del catálogo.

También puedes usar `pruebas.http` en Visual Studio Code.

## Render

Conecta el repositorio `daniloerazo07/BACKEND-RETO-3` con la rama `main` y usa el Blueprint `render.yaml`. El servicio instala dependencias y genera Prisma durante la compilación. Al iniciar, aplica las migraciones con `npm run db:deploy`, carga los datos iniciales y abre el puerto HTTP. Las migraciones `202612080001_order_tax` y `202612080002_invoice_tax` guardan la tasa del pedido y distinguen los precios de los comprobantes históricos y nuevos.

Configura `CORS_ORIGINS` en Render con los orígenes HTTPS exactos autorizados: el sitio de GitHub Pages `https://daniloerazo07.github.io` y, temporalmente, el frontend anterior de Render. Render asigna `PORT` y la URL externa del servicio. El health check consulta `/api/v1/salud`. Mantén los secretos en las variables privadas del servicio.
