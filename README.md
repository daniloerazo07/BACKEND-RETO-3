# Violetta Floristería · Backend

API REST de la tienda académica de arreglos florales. Gestiona catálogo, cuentas, roles, carrito, pedidos, inventario y comprobantes de prueba.

- [Frontend en GitHub](https://github.com/EstebanSimbana/PROYECTO_FINAL)
- [Tienda en GitHub Pages](https://estebansimbana.github.io/PROYECTO_FINAL/)
- [Estado de la API y PostgreSQL en Render](https://violetta-floristeria-api.onrender.com/api/v1/salud)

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
| `DATABASE_SCHEMA` | Esquema explícito de la aplicación. El despliegue usa `violetta`. |
| `PORT` | Puerto HTTP. En local, `5050`. Render asigna el puerto del servicio. |
| `CORS_ORIGINS` | Orígenes autorizados, separados por comas. |
| `DELIVERY_FEE` | Tarifa de domicilio en USD. Valor por defecto de 3.50. |
| `IVA_PORCENTAJE` | Tasa académica para comprobantes. Valor por defecto de 0. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_ID`, `SEED_ADMIN_PASSWORD` | Cuenta administradora inicial para una base vacía. |
| `SEED_SECONDARY_ADMIN` | Alta opcional administrada en el entorno privado. El valor JSON contiene `id`, `correo` y `claveHash` bcrypt de coste 12. El seed conserva el acceso de las cuentas existentes. |

## MVC y persistencia

| Capa | Ubicación | Responsabilidad |
|---|---|---|
| Rutas y middleware | `routes/`, `middleware/` | Recursos HTTP, CORS, autenticación, autorización, validación y errores. |
| Controladores | `controllers/` | Reciben entradas validadas y entregan la representación JSON. |
| Servicios y modelos | `services/`, `models/` | Coordinan las reglas de negocio y la persistencia con Prisma. |
| Esquema y carga inicial | `prisma/`, `data/productos.json` | Modelos, migraciones, seed y catálogo inicial. |

| Área | Tablas |
|---|---|
| Cuentas | `usuario`, `rol`, `usuario_rol`, `direccion` |
| Catálogo | `producto`, `componente`, `producto_componente` |
| Compras | `proveedor`, `proveedor_componente`, `compra`, `detalle_compra` |
| Inventario | `lote`, `movimiento_inventario`, `reserva_inventario` |
| Pedido | `detalle_carrito`, `pedido`, `detalle_pedido`, `historial_estado_pedido` |
| Pago, entrega y factura | `pago`, `entrega`, `factura`, `detalle_factura` |

El MER mantiene 8 claves primarias compuestas y 30 relaciones foráneas. Las migraciones aplican restricciones de dominio, índices y unicidad. El seed crea roles, el administrador inicial, los seis arreglos, sus recetas y lotes de demostración. Se puede ejecutar otra vez y conserva precios, contraseñas y movimientos ya registrados.

El carrito reside en PostgreSQL y pertenece al cliente autenticado. El checkout reúne pedido, líneas, pago, entrega e historial en una transacción serializable. Puede repetirse con el mismo `Idempotency-Key` para recuperar el pedido tras una interrupción de red. El precio histórico se conserva en el detalle. La disponibilidad resulta de movimientos, caducidad y reservas. La preparación consume primero los lotes utilizables con caducidad más cercana. Las bajas del catálogo conservan referencias históricas.

## Autenticación y permisos

La indicación del docente confirmada para esta entrega permite usar **sesiones de servidor** en el criterio 5. Desde GitHub Pages el cliente guarda en memoria un identificador opaco y lo envía en `Authorization: Bearer`. Cada solicitud protegida comprueba la sesión, el estado de la cuenta y sus roles vigentes. Las sesiones vencen a las dos horas y se revocan al cerrar sesión. Si el servidor reinicia, el usuario puede iniciar sesión y recuperar su carrito desde PostgreSQL.

El registro público asigna `CLI` y concede acceso a recursos propios. El rol `EMP` atiende operaciones. El rol `ADM` administra usuarios, catálogo y las consultas autorizadas. La API aplica bcrypt, validación y sanitización de datos, límite de peticiones, Helmet, CORS con lista explícita y transacciones para operaciones relacionadas.

## API REST

Prefijo recomendado `/api/v1`. También está disponible `/api`. En POST, PUT, PATCH y DELETE agrega `X-Violetta-Request: 1`. Para cuerpo JSON agrega `Content-Type: application/json`. Las listas paginadas incluyen `data`, `page`, `limit`, `total` y `totalPages`.

| Recurso | Método y ruta | Acceso |
|---|---|---|
| Salud | GET `/salud` | Público |
| Cuenta | POST `/auth/register`, `/auth/login`, `/auth/logout` y GET `/auth/me` | Cuenta propia para consultar la identidad |
| Catálogo | GET `/productos`, `/productos/:id`, `/productos/:id/disponibilidad` | Público |
| Arreglos | POST `/productos`, PUT y DELETE `/productos/:id`, PUT `/productos/:id/receta` | ADMINISTRADOR |
| Direcciones | GET y POST `/direcciones`, PUT y DELETE `/direcciones/:id` | CLIENTE propietario |
| Carrito | GET y DELETE `/carrito`, POST `/carrito/items`, PUT y DELETE `/carrito/items/:productoId` | CLIENTE propietario |
| Pedidos | POST `/pedidos`, GET `/pedidos/mis-pedidos` | CLIENTE propietario |
| Seguimiento | GET `/pedidos/:id`, `/pedidos/:id/historial`, `/pedidos/:id/entrega` y PATCH `/pedidos/:id/cancelar` | Propietario o personal |
| Operación | GET `/pedidos` y PATCH `/pedidos/:id/estado` | EMPLEADO o ADMINISTRADOR |
| Pagos | POST `/pedidos/:id/pagos` y PATCH `/pedidos/:id/pagos/:pagoId/referencia` | CLIENTE propietario |
| Verificación | PATCH `/pedidos/:id/pagos/:pagoId/confirmar` o `/rechazar` | EMPLEADO o ADMINISTRADOR |
| Entregas y comprobantes | GET `/entregas` y `/facturas`, POST `/pedidos/:id/factura` | EMPLEADO o ADMINISTRADOR |
| Consulta de comprobante | GET `/pedidos/:id/factura` o `/facturas/:id` | Propietario o personal |
| Inventario | GET `/componentes`, `/inventario/lotes`, `/inventario/movimientos`, `/inventario/reservas` y `/inventario/alertas` | EMPLEADO o ADMINISTRADOR |
| Ajustes | POST `/inventario/ajustes` y PATCH `/inventario/lotes/:id/estado` | EMPLEADO o ADMINISTRADOR |
| Compras y proveedores | GET y POST `/compras`, GET `/compras/:id`, GET y POST `/proveedores`, PUT `/proveedores/:id/componentes` | EMPLEADO o ADMINISTRADOR |
| Mantenimiento | POST `/componentes`, PUT y DELETE `/componentes/:id`, DELETE `/proveedores/:id` | ADMINISTRADOR |
| Panel operativo | GET `/admin/resumen` y `/admin/productos` | EMPLEADO o ADMINISTRADOR |
| Roles | GET `/admin/roles`, GET y POST `/admin/usuarios`, PATCH `/admin/usuarios/:id/estado`, PUT `/admin/usuarios/:id/roles` | ADMINISTRADOR |
| Consulta del MER | GET `/admin/tablas`, `/admin/tablas/:tabla/meta`, `/admin/tablas/:tabla` y `/admin/tablas/:tabla/:id` | ADMINISTRADOR |

La API devuelve `201` al crear un recurso, `204` en bajas sin cuerpo, `400` para entradas inválidas, `401` para sesiones ausentes o caducadas, `403` para permisos insuficientes, `404` para recursos inaccesibles y `409` cuando una regla de estado o integridad impide una operación.

## Verificar el backend

Aplica migraciones y seed a una base de pruebas separada. Define `TEST_DATABASE_URL` y la misma clave inicial de la cuenta administradora de esa base. Ejecuta `npm test`. La suite comprueba PostgreSQL, CORS, autenticación y roles, carrito, pedidos, comprobantes y stock.

También puedes usar `pruebas.http` en Visual Studio Code.

## Render

Conecta el repositorio del backend con la rama `main`. Los comandos del servicio son `npm ci && npm run db:generate` para compilar y `npm run db:deploy && npm run db:seed && npm start` para iniciar. `render.yaml` documenta el servicio y referencia la conexión privada a PostgreSQL.

El origen de Pages autorizado es `https://estebansimbana.github.io`. Render usa el esquema `violetta` de la instancia PostgreSQL disponible en el proyecto y comprueba `/api/v1/salud`. Usa la configuración privada de Render para las credenciales.
