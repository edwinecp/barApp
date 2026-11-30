# BaresApp — contexto para Claude

Sistema de gestión para el bar de Edwin (un solo bar, no multi-negocio). Se usa de noche, desde celulares de meseros, una tablet en la barra y el PC de caja. Todo el texto de la app y del código va en **español**.

El plan completo por fases está en `docs/FASES.md`. Antes de empezar una fase, léelo y sigue su orden de pasos.

## Stack

- **backend/**: Node.js (ESM, `"type": "module"`), Express 5, `pg`, Socket.io, JWT, bcryptjs. Puerto 4000.
- **frontend/**: React 19 + Vite + react-router-dom 7 + axios + socket.io-client. Puerto 5173 con proxy a `/api` y `/socket.io`.
- **db/**: PostgreSQL. `schema.sql` (tablas) y `seed.sql` (datos de prueba).

## Comandos

```bash
cd backend && npm run dev        # API
cd frontend && npm run dev       # app
cd backend && npm run db:setup   # BORRA y recrea la base (solo desarrollo)
cd backend && npm run db:migrate # aplica migraciones pendientes (ver abajo)
```

## Convenciones del backend

- Rutas en `backend/src/routes/<modulo>.js`, montadas en `src/index.js` bajo `/api/<modulo>`.
- Permisos con `auth([...roles])` de `src/auth.js`. Roles: `admin`, `cajero`, `mesero`, `bartender`. `auth()` sin roles = cualquier usuario con sesión.
- Errores para el usuario: `throw httpError(400, 'Mensaje en español')` (de `src/errores.js`). Express 5 captura los errores de funciones async.
- Cambios que afectan varias tablas van dentro de `tx(async (db) => { ... })` (de `src/db.js`), usando `db.query`.
- Después de cambiar datos que otras pantallas muestran, avisar en tiempo real: `avisar(req, 'mesas:update')`, `avisar(req, 'barra:update')`, etc.
- `NUMERIC` y `COUNT` ya llegan como números de JS (parsers en `src/db.js`).
- Nunca borrar ventas, pagos ni movimientos: se anulan con motivo y usuario.
- El precio se congela en `pedido_items.precio_unit` al vender.

## Convenciones del frontend

- Páginas en `frontend/src/pages/`, rutas en `src/App.jsx` con `<Protegida roles={[...]}>`.
- Llamadas con `api` de `src/api.js`; errores con `mensajeError(e)`.
- Tiempo real con `useEvento('evento', handlerEstable)` de `src/tiempoReal.js` (el handler con `useCallback`).
- Formato con `dinero()`, `minutosDesde()`, `tiempo()` de `src/formato.js`.
- Estilos en `src/styles.css` (tema oscuro, acento ámbar `#F2A93B`). Reusar clases existentes: `pantalla`, `encabezado`, `titulo`, `boton principal|borde|ancho`, `tarjeta`, `fila-precio`, `pestanas/pestana`, `campo`, `tenue`, `error`.
- Diseño pensado para celular primero; botones de al menos 44 px; elementos interactivos reales (`<button>`, `<input>` con `<label>`).

## Base de datos y migraciones

A partir de la Fase 2 el bar ya puede tener datos reales: **no usar `db:setup` para cambios de esquema**.
- Cada cambio de esquema va en un archivo nuevo `db/migraciones/NNN_descripcion.sql` (001, 002, …).
- `npm run db:migrate` aplica en orden las que no estén en la tabla `migraciones`.
- Actualizar también `db/schema.sql` para que una instalación nueva quede igual.

## Cómo trabajar

- Una fase a la vez, en el orden de pasos de `docs/FASES.md`. Al terminar cada paso, probarlo (curl o la app) antes de seguir.
- Cambios pequeños y revisables; no reescribir archivos que no hacen falta.
- Al terminar una fase, marcar sus casillas en `docs/FASES.md` y actualizar el `README.md` si cambian los pasos de instalación.
