# BaresApp — Plan por fases

Estado: **Fase 4 en curso: 4.1 a 4.7 terminados** (Fase 4: happy hour y promociones, combos y 2x1, descuentos y cortesías, dividir cuenta, impresión, menú QR, reservas. Fase 3: conteo de botellas al cierre, alertas de stock, reportes con CSV y datos de demo. Fase 1: login con PIN, mesas, pedidos, barra en tiempo real, cobro, traslados. Fase 2: admin de salones, carta con fotos, usuarios, inventario por botella con productos directos y preparados, compras con costo promedio, mermas, ajustes, turnos y cuadre de caja).

Cada fase lista sus pasos en orden. Hacer un paso, probarlo y seguir.

---

## Fase 2 — Control (inventario de licor y caja)

Objetivo: que cada venta descuente el licor por ml según la receta, y que cada noche cierre con cuadre de caja.

### Paso 2.0 — Sistema de migraciones
- [x] Crear `backend/scripts/migrate.js` y el script `"db:migrate"` en `backend/package.json`.
- [x] Tabla `migraciones (nombre TEXT PRIMARY KEY, aplicada_en TIMESTAMPTZ DEFAULT now())`.
- [x] El script lee `db/migraciones/*.sql` en orden alfabético y aplica en una transacción las que falten.
- [x] `db:setup` debe marcar como aplicadas todas las migraciones existentes (porque `schema.sql` ya las incluye).

### Paso 2.1 — Admin de salones y mesas (pantalla)
El backend ya existe (`/api/salones`, rol admin). Falta la pantalla.
- [x] Página `Salones.jsx` (ruta `/admin/salones`, solo admin), como la pantalla 7 del mockup: lista de salones con estado (abierto / cerrado hoy), número de mesas y capacidad total.
- [x] Crear salón, renombrar, cambiar orden (botones subir/bajar), abrir/cerrar salón.
- [x] Dentro de cada salón: agregar mesa (nombre y capacidad), editar, desactivar.
- [x] Mostrar el error del backend si se intenta cerrar un salón o desactivar una mesa con cuentas abiertas.
- [x] Enlace "Admin" en la pantalla de Mesas visible solo para admin, con un menú hacia todas las pantallas de admin.

### Paso 2.2 — Admin de carta (categorías y productos)
- [x] Rutas `POST/PATCH /api/carta/categorias`, `POST/PATCH /api/carta/productos` (admin). Productos: nombre, categoría, precio, activo. Nunca borrar, solo desactivar.
- [x] Página `/admin/carta`: lista por categoría, editar precio en línea, activar/desactivar.

### Paso 2.3 — Admin de usuarios
- [x] Rutas `GET/POST/PATCH /api/usuarios` (admin): nombre, rol, activo y cambio de PIN (4 dígitos, guardado con bcrypt).
- [x] Validar que el PIN no lo tenga otro usuario activo (comparar con bcrypt contra los activos).
- [x] No permitir desactivar al último admin activo.
- [x] Página `/admin/usuarios`.

### Paso 2.4 — Insumos y recetas
Las tablas `insumos` y `recetas` ya existen.
- [x] Rutas `GET/POST/PATCH /api/insumos` (admin): nombre, unidad (`ml`, `unidad`, `g`), stock mínimo, costo por unidad. El stock **no** se edita directo: solo por movimientos.
- [x] Rutas `GET/PUT /api/carta/productos/:id/receta` (admin): lista de `{ insumo_id, cantidad }`.
- [x] Página `/admin/insumos` y, en la edición de producto, sección "Receta" (ej. Mojito = 60 ml ron blanco + 30 ml zumo de limón + 15 ml jarabe).
- [x] Mostrar en cada producto su **costo** (suma de cantidad × costo_unidad de la receta) y su **margen** (precio − costo, y %).
- [x] Seed de ejemplo: insumos (ron blanco, tequila, ginebra, aguardiente en ml; cerveza nacional en unidades…) y recetas para los productos de prueba.

### Paso 2.5 — Descuento automático de inventario
- [x] Al **enviar** ítems (`POST /api/cuentas/:id/items`), dentro de la misma transacción: por cada ítem y cada insumo de su receta, insertar `movimientos_inv` tipo `venta` con cantidad negativa (receta × cantidad del ítem), `referencia_id` = id del pedido_item, y restar de `insumos.stock_actual`.
- [x] Al **anular** un ítem: movimiento tipo `anulacion` con la cantidad positiva y sumar al stock.
- [x] Un producto sin receta se vende igual (no descuenta nada).
- [x] El stock puede quedar negativo (no bloquear la venta), pero se marca en las alertas de la Fase 3.

### Paso 2.6 — Compras, mermas y ajustes
- [x] Ruta `POST /api/inventario/movimientos` (admin): tipo `compra` | `merma` | `ajuste`, insumo, cantidad, motivo (obligatorio en merma y ajuste), y en compras el costo total → actualizar `costo_unidad` con costo promedio ponderado.
- [x] Ruta `GET /api/inventario` (admin, cajero): insumos con stock actual, mínimo y valor.
- [x] Ruta `GET /api/inventario/movimientos?insumo_id=&desde=&hasta=` (admin).
- [x] Página `/admin/inventario`: tabla de stock con alerta visual si stock < mínimo; botones "Registrar compra" y "Merma / ajuste"; historial de movimientos por insumo.

### Paso 2.7 — Turnos y cuadre de caja
- [x] Rutas `/api/turnos` (admin, cajero):
  - `GET /actual` → turno abierto o `null`.
  - `POST /abrir { base_inicial }` → solo un turno abierto a la vez.
  - `GET /actual/resumen` → ventas por medio de pago, propinas, número de cuentas, cuentas abiertas.
  - `POST /actual/cerrar { efectivo_contado, contados: { tarjeta, nequi, daviplata, transferencia }, notas }`.
- [x] Toda cuenta nueva se asocia al turno abierto (`cuentas.turno_id`). Si no hay turno abierto, **no** se pueden abrir cuentas: mensaje "La caja no está abierta".
- [x] No se puede cerrar turno con cuentas abiertas o por cobrar.
- [x] Efectivo esperado = base inicial + pagos en efectivo del turno. Guardar lo contado y mostrar la diferencia.
- [x] Migración: tabla `turno_cierres (turno_id, metodo, esperado, contado)` para guardar el cuadre de cada medio.
- [x] Página `/turno`: si no hay turno → formulario de apertura con base; si hay → resumen en vivo y formulario de cierre como la pantalla 6 del mockup (esperado vs contado por medio, diferencia en rojo si falta).
- [x] Pestaña "Turno" en la navegación de Mesas para cajero y admin.

### Paso 2.8 — Cierre de la fase
- [x] Probar una noche completa: abrir turno → vender con recetas → anular un ítem → registrar compra → cerrar turno con diferencia.
- [x] Actualizar `README.md` y marcar esta fase como terminada.

---

## Fase 3 — Análisis (reportes y control de fugas)

Objetivo: ver cuánto se vende, qué deja margen y dónde se pierde licor.

### Paso 3.1 — Conteo físico al cierre
- [x] Al cerrar turno, paso extra opcional "Conteo de botellas": lista de insumos (en ml o unidades) para ingresar lo que hay físicamente. Para botellas abiertas, permitir ingresar "botellas cerradas + ml estimados de la abierta".
- [x] Guardar en `conteos` (teórico = stock del sistema en ese momento, físico = lo contado).
- [x] Generar automáticamente un movimiento `ajuste` por la diferencia para que el stock del sistema quede igual al físico.
- [x] Mostrar la diferencia en ml/unidades y en pesos (diferencia × costo_unidad), y traducirla a tragos aproximados (ej. 240 ml de ron ≈ 4 tragos de 60 ml).

### Paso 3.2 — Alertas
- [x] `GET /api/inventario/alertas`: insumos con stock < mínimo o negativo.
- [x] Aviso en la pantalla de Mesas para admin/cajero cuando haya alertas (número + enlace a inventario).

### Paso 3.3 — Reportes
Rutas `GET /api/reportes/...?desde=&hasta=` (admin; el cajero solo ve su turno). Página `/admin/reportes` con filtros de fecha (hoy, ayer, esta semana, este mes, rango).
- [x] Ventas por noche/turno, por hora del día, por salón y por medio de pago.
- [x] Top productos (cantidad y valor) y productos con mayor y menor margen.
- [x] Ventas por mesero y propinas por mesero.
- [x] Diferencias de caja por turno.
- [x] Diferencias de inventario por turno e insumo (de `conteos`), en pesos.
- [x] Anulaciones y descuentos por usuario con su motivo.
- [x] Gráficos simples (barras/líneas) sin librerías pesadas, o con una liviana; tablas exportables a CSV.

### Paso 3.4 — Cierre de la fase
- [x] Probar con datos de varias noches (crear un script de datos de demo si hace falta).
- [x] Actualizar `README.md`.

---

## Fase 4 — Extras

Cada punto es independiente; se pueden hacer en el orden que el bar necesite.

### 4.1 — Happy hour y promociones
- [x] Usar la tabla `promociones`: precio especial por producto o categoría, días de la semana y franja horaria.
- [x] Al agregar un ítem, si hay promo vigente (hora del servidor), usar `precio_promo` como `precio_unit`.
- [x] Mostrar el precio tachado y el precio promo en la toma de pedido, y la etiqueta "HAPPY HOUR" en el encabezado.
- [x] Página `/admin/promociones`.

### 4.2 — Combos y 2x1
- [x] Producto tipo combo con sus componentes (para descontar inventario de cada uno).
- [x] Regla 2x1 por producto en una franja horaria.

### 4.3 — Descuentos y cortesías en el cobro
- [x] Descuento por porcentaje o valor, y cortesía de un ítem (precio 0), solo cajero/admin y con motivo obligatorio. Aparecen en el reporte de anulaciones y descuentos.

### 4.4 — Dividir cuenta
- [x] Dividir por ítems (crear cuenta hija con los ítems elegidos) o en partes iguales (varios pagos).

### 4.5 — Impresión
- [x] Impresión de precuenta y comanda en impresora térmica de 80 mm (vía el navegador con hoja de estilo de impresión, o con un pequeño servicio local ESC/POS).

### 4.6 — Menú QR
- [x] Página pública de solo lectura con la carta (sin login), con un QR por mesa.
- [ ] Opcional: que el cliente pida desde el QR y el pedido quede "por confirmar" para el mesero.

### 4.7 — Reservas
- [x] Reservas por fecha, hora, número de personas y salón; la mesa aparece "reservada" en el mapa desde 30 min antes.

### 4.7b — Propinas, base fija y liquidación de meseros
- [x] Al cobrar es obligatorio indicar cuánto dieron de propina; el mesero ve las suyas de la noche en "Mis propinas".
- [x] Base fija definida por el admin; al cerrar se elige si se deja en la caja. Totales en el cierre.
- [x] Liquidación por noche: % de ventas o valor fijo, más propinas. Se anula con motivo.
- [x] La cajera ve el inventario pero no lo modifica (tampoco el conteo de botellas).

### 4.8 — Factura electrónica DIAN (aplazada: Edwin la deja para más adelante)
- [ ] Integrarse con un proveedor autorizado (API de facturación electrónica / documento equivalente POS). No construir la firma electrónica a mano.
- [ ] Datos del cliente opcionales al cobrar (NIT/cédula, nombre, correo) y envío automático.

### 4.9 — Puesta en producción
- [ ] Decidir hosting: PC/mini-PC en el bar (red local, funciona sin internet) o nube.
- [ ] `npm run build` del frontend servido por el backend (Express sirve `frontend/dist`).
- [ ] Copias de seguridad automáticas diarias de PostgreSQL.
- [ ] Instalar como PWA en los celulares de los meseros.
