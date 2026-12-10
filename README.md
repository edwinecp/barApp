# Urumita · Boutique de licores — sistema del bar

Login con PIN, mesas por salón, pedidos a la barra en tiempo real, cobro con pago mixto,
carta con fotos, inventario por botella, cuadre de caja por turno, conteo de botellas, reportes,
happy hour y 2x1, descuentos y cortesías, dividir cuenta, impresión de tickets, menú QR y reservas.

- **backend/**: Node.js + Express + Socket.io (API en el puerto 4000)
- **frontend/**: React + Vite (app en el puerto 5173)
- **db/**: `schema.sql` (tablas), `seed.sql` (carta de Urumita y datos iniciales) y `migraciones/`

## Requisitos

- Node.js 20 o superior
- Una base PostgreSQL. Hoy usamos Supabase (el mismo proyecto de Futarix), en el esquema **`bar_app`**:
  la app solo toca ese esquema, nunca `public`.

## 1. Backend

```bash
cd backend
copy .env.example .env      # en Windows (en Mac/Linux: cp .env.example .env)
```

Abre `backend/.env` y pon la contraseña de la base en `DATABASE_URL` (usa el *session pooler* de Supabase,
puerto 5432) y cambia `JWT_SECRET` por un texto largo.

```bash
npm install
npm run db:setup            # SOLO la primera vez: crea las tablas y la carta (BORRA lo que haya en bar_app)
npm run db:migrate          # al actualizar el código: aplica los cambios de base pendientes sin borrar datos
npm run dev                 # deja esta terminal abierta
```

Para probar los reportes con datos inventados (solo en una base de prueba, nunca con datos reales):

```bash
npm run db:setup && npm run db:demo   # 14 noches de demo; el demo se niega a correr si ya hay ventas
```

## 2. Frontend (en otra terminal)

```bash
cd frontend
npm install
npm run dev
```

Abre http://localhost:5173

Para probar desde el celular (en la misma red Wi-Fi), abre `http://IP-DE-TU-PC:5173`.
La IP aparece en la terminal de Vite como "Network".

## PINs de prueba

| PIN  | Usuario       | Rol       | Entra a                        |
|------|---------------|-----------|--------------------------------|
| 1111 | Administrador | admin     | Mesas, Caja y Admin            |
| 2222 | Laura         | cajero    | Mesas, cobro y Caja            |
| 3333 | Carlos        | mesero    | Mesas y pedidos                |
| 4444 | Andrés        | bartender | Pantalla de barra              |

Solo sirven para estrenar una instalación: el administrador escribe 1111 y ✓, y la app le exige crear un PIN de 6 dígitos.
Los demás no pueden entrar hasta que él les asigne uno en **Admin → Usuarios**.

## Seguridad

- **PIN de 6 dígitos**, sin repetidos ni fáciles (123456, 111111…). Cambiarlo cierra al instante las sesiones de ese usuario:
  es lo que hay que hacer si se pierde un celular o alguien se va.
- **Intentos**: 10 PIN incorrectos por equipo cada 15 min. Los equipos donde nunca ha entrado nadie comparten además un tope de
  30 por hora, así un extraño probando claves no bloquea a los equipos del bar.
- **Admin → Usuarios → Últimos ingresos**: quién entró, cuándo y desde dónde, y los PIN incorrectos (se guardan 90 días).
- Si se pierde el PIN del administrador, desde el PC con el `.env` de producción: `cd backend && npm run pin -- Administrador 482913`.
- `frontend/vercel.json` solo deja a la app hablar con el backend de Render: si cambia esa dirección, cámbiala también ahí.
- `backend/certs` es el certificado público de Supabase (no es secreto); vence en abril de 2031.

## Publicar (Vercel + Render + Supabase)

- **Frontend → Vercel**: Add New → Project → este repositorio. *Root Directory*: `frontend` (Vercel detecta Vite).
  Variable de entorno: `VITE_API_URL` = la dirección del backend en Render (sin `/` al final).
  `frontend/vercel.json` ya hace que las rutas como `/menu` o `/mesas` abran al recargar.
- **Backend → Render**: New → Blueprint → este repositorio (usa `render.yaml`). Pide `DATABASE_URL`
  (la misma de `backend/.env`) y `FRONTEND_URL` (la dirección de Vercel). `JWT_SECRET` se genera solo.
  Plan gratis: se duerme tras 15 min sin uso. Para que esté despierto en la noche, en https://cron-job.org
  programa una llamada a `https://TU-BACKEND.onrender.com/api/salud` cada 10 min en el horario del bar.
  El backend no puede ir en Vercel: es un servidor siempre encendido con tiempo real (Socket.io).
- **Base → Supabase**, esquema `bar_app`. Para probar en tu PC sin tocar los datos reales, en
  `backend/.env` pon `DB_SCHEMA=bar_app_dev` y corre `npm run db:setup`.
- `npm run db:setup` se niega a correr si el esquema ya tiene ventas (para no borrarlas por error).
  Solo con `npm run db:setup -- --borrar-todo`.
- Al actualizar el código con cambios de base: `npm run db:migrate` (desde tu PC, con el `.env` de producción).
  **Con varios bares, una vez por bar**: `DB_SCHEMA=bar_app npm run db:migrate`, `DB_SCHEMA=bar_otro npm run db:migrate`…

## Montar un bar nuevo

Mismo código para todos; cada bar tiene su propio esquema en Supabase, su backend en Render y su app en Vercel.
Los datos de un bar nunca se cruzan con los de otro, y al subir un cambio a `main` se actualizan todos.
Ejemplo para un bar llamado `labodega`:

1. **Carpeta del bar**: copia `frontend/bares/urumita` a `frontend/bares/labodega` y cambia:
   `bar.json` (nombre, lema, dirección, Instagram sin @, teléfono), `logo.png` (para fondo oscuro),
   `logo-ticket.png` (negro puro sobre transparente, para la térmica), los íconos (`icon-192.png`, `icon-512.png`,
   `apple-touch-icon.png`) y el nombre en `manifest.webmanifest`. Sube el cambio a `main`.
2. **Base**: en `backend/`, `DB_SCHEMA=bar_labodega npm run db:setup -- --bar-nuevo`.
   Crea las tablas vacías y solo el administrador con PIN `1111`, que al entrar obliga a crear uno de 6 dígitos.
3. **Backend en Render**: New → Web Service → este repositorio, *Root Directory* `backend`, build `npm ci`,
   start `npm start`, región Virginia. Variables como en `render.yaml`, con `DB_SCHEMA=bar_labodega`,
   un `JWT_SECRET` propio (texto largo al azar) y `FRONTEND_URL` del paso 4. Agrégalo también al cron de cron-job.org.
4. **App en Vercel**: Add New → Project → este repositorio, *Root Directory* `frontend`. Variables:
   `VITE_BAR=labodega` y `VITE_API_URL` = la dirección del backend del paso 3.
5. Entra con `1111`, crea tu PIN y arma salones, mesas, carta, usuarios y la base de caja en **Admin**.

## Pruebas automáticas

```bash
cd backend && npm test     # lógica de promociones (horarios que cruzan la medianoche, 2x1)
cd frontend && npm test    # tickets de impresión
```

## Antes de la primera noche

1. **Admin → Inventario**: en cada producto, *Ajuste / conteo* con las botellas y unidades que hay.
2. **Admin → Carta**: revisa precios, sube las fotos (📷) y pon el costo por botella (o registra una compra).
3. **Admin → Salones y mesas**: deja los salones y mesas reales.
4. **Admin → Códigos QR**: pon la dirección con la que los celulares abren la app e imprime un QR por mesa.
5. **Admin → Promociones**: crea el happy hour (precio especial, % o 2x1, por días y horas).

## Impresora y cajón (PC de caja)

- Impresora térmica DIG-E2001 (driver *GP-80 Series*), papel de 80 mm. Al imprimir: márgenes **Ninguno**, escala 100.
- El cajón monedero va con RJ11 al puerto **DK** de la impresora. Se abre solo al cobrar con efectivo y con **Caja → Abrir cajón**.
- Para eso, en el PC de caja: doble clic en `caja-pc/instalar.bat` (una sola vez; queda arrancando con Windows). Para validar: abrir http://localhost:9555/abrir en ese PC debe dar 404, no "conexión rechazada".
  La primera vez Chrome pide permiso para acceder a la red local: **Permitir**.

## Una noche

1. La cajera (2222) entra a **Caja** y abre el turno. Si hay base fija (**Admin → Ajustes**) abre siempre con esa; si no,
   la escribe. Sin caja abierta no se abren mesas.
2. El mesero (3333) toca una mesa, agrega productos (por categoría o con el buscador) y **Enviar a barra**: se descuenta el inventario. La mesa queda ocupada solo desde el primer envío.
3. La barra (4444) ve el pedido al instante y lo marca **Listo**.
4. El mesero toca **Pedir cuenta** (🖨 imprime la cuenta); la cajera cobra: efectivo, tarjeta, Nequi,
   Daviplata, transferencia o mixto. Antes de cerrar la mesa debe escribir **cuánto dieron de propina** (10 %, otro valor
   o sin propina); el mesero la ve al instante en **Mis propinas**. Puede dar **cortesías** (🎁) y **descuentos** con motivo, y **dividir**
   la cuenta en partes iguales o pasar productos a una cuenta aparte. La barra imprime comandas (🖨).
5. Al final, **Caja → Cerrar caja**: cuenta el efectivo y lo recibido por cada medio; la app muestra
   la diferencia contra lo esperado, el total y cuánto se entrega según se deje o no la base fija en la caja.
6. Después, el admin **cuenta las botellas** (Caja → Contar botellas; la cajera ve el inventario pero no lo cambia): botellas cerradas + ml de la abierta. La diferencia queda en botellas,
   en pesos y en tragos, y el inventario se corrige a lo contado.
7. **Admin → Reportes** (la cajera, desde Caja): ventas por noche, hora, salón y medio de pago; productos
   y márgenes; meseros y propinas; diferencias de caja e inventario; anulaciones. Cada sección baja a CSV.

8. **Admin → Liquidar meseros**, con la caja ya cerrada: a cada uno un % de sus ventas o un valor fijo, más sus propinas.
   La forma de pago de siempre se pone en **Admin → Ajustes** y se puede cambiar por mesero. Si hubo un error se anula con
   motivo y se vuelve a liquidar. Las ventas son las de las cuentas que abrió el mesero, con descuentos y sin propinas.

## Reservas

En **Reservas** (admin y cajera): nombre, teléfono, personas, fecha, hora, salón y mesa. La mesa aparece
"Reservada" en el mapa desde 30 min antes; al abrirla, la reserva queda como "Llegó".

## Cómo está armado el inventario

- **Productos directos** (botellas, cervezas, aguas, dulces, vapes): cada uno tiene su propio stock, en
  botellas o unidades. Por dentro las botellas se guardan en ml (750, 700, 375…) para poder vender tragos
  de una botella abierta.
- **Preparados** (Michelado, tragos): llevan receta con los insumos que gastan (pueden usar ml de una botella).
- **Cubetazos y cajas**: en **Admin → Carta**, *+ Cubetazo o caja* en la cerveza (o botella): cuántas trae y el precio. Se
  vende como un producto y descuenta esas unidades del mismo stock de la cerveza. Quedan en su propia categoría, así las
  promos de "Cervezas" no les aplican. Para mezclar marcas, se edita y se agregan a la receta.
- Las cervezas se compran por cajas: cajas × unidades por caja (Inventario → Registrar compra).
- El stock solo cambia con movimientos: venta, anulación, compra (actualiza el costo promedio), merma y
  ajuste. Nada se borra; todo queda en el historial con usuario, fecha y motivo.

## API

| Método | Ruta | Quién |
|---|---|---|
| POST | /api/auth/login | todos |
| GET | /api/salones | todos |
| POST/PATCH | /api/salones, /api/salones/:id, /api/salones/:id/mesas, /api/salones/mesas/:id | admin |
| GET | /api/carta (`?todos=1` admin: con inactivos, stock y costos) | todos |
| POST/PATCH | /api/carta/categorias, /api/carta/productos | admin |
| GET/PUT | /api/carta/productos/:id/receta (solo preparados) | admin |
| POST | /api/carta/productos/:id/paquete (cubetazo o caja) | admin |
| PUT/DELETE | /api/carta/productos/:id/foto (GET sin sesión) | admin |
| GET/POST/PATCH | /api/usuarios | admin |
| GET/POST/PATCH | /api/insumos | admin |
| GET | /api/inventario, /api/inventario/alertas | admin, cajero |
| POST | /api/inventario/conteo | admin |
| GET | /api/inventario/movimientos | admin, cajero |
| POST | /api/inventario/movimientos | admin |
| GET | /api/reportes?desde=&hasta= (el cajero ve solo sus turnos) | admin, cajero |
| GET/POST/PATCH | /api/promociones | admin |
| GET | /api/publico/carta?mesa= (menú QR, sin sesión) | todos |
| GET | /api/reservas?desde=&hasta= | todos |
| POST/PATCH | /api/reservas | admin, cajero |
| GET/PUT | /api/configuracion (PUT solo admin) | admin, cajero |
| GET/POST | /api/liquidaciones?noche=, /api/liquidaciones/:id/anular | admin |
| GET | /api/turnos/mis-propinas | admin, cajero, mesero |
| GET | /api/turnos/actual | todos |
| POST | /api/turnos/abrir, /api/turnos/actual/cerrar | admin, cajero |
| GET | /api/turnos/actual/resumen | admin, cajero |
| POST | /api/cuentas (requiere caja abierta) | admin, cajero, mesero |
| GET | /api/cuentas/:id | todos |
| POST | /api/cuentas/:id/items, /pedir-cuenta, /trasladar | admin, cajero, mesero |
| POST | /api/cuentas/:id/items/:itemId/anular, /cortesia, /api/cuentas/:id/pagar | admin, cajero |
| PUT/DELETE | /api/cuentas/:id/descuento | admin, cajero |
| POST | /api/cuentas/:id/dividir | admin, cajero, mesero |
| GET | /api/barra | todos |
| POST | /api/barra/listo, /api/barra/entregado | barra / todos |

Eventos en tiempo real (Socket.io): `mesas:update`, `barra:update`, `carta:update`, `turno:update`, `reservas:update`.

## Pendiente

- Pedir desde el menú QR (opcional de 4.6).
- Factura electrónica DIAN (4.8, aplazada).
- Copias de seguridad diarias de la base y app instalable en celulares (4.9).
