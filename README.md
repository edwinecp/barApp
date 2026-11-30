# BaresApp — Fase 1 (MVP)

Sistema para el bar: login con PIN, mesas por salón, pedidos a la barra en tiempo real y cobro.

- **backend/**: Node.js + Express + Socket.io (API en el puerto 4000)
- **frontend/**: React + Vite (app en el puerto 5173)
- **db/**: `schema.sql` (tablas) y `seed.sql` (datos de prueba)

## Requisitos

- Node.js 20 o superior
- PostgreSQL 15 o superior

## 1. Crear la base de datos

En pgAdmin o en `psql`:

```sql
CREATE DATABASE baresapp;
```

## 2. Backend

```bash
cd backend
copy .env.example .env      # en Windows (en Mac/Linux: cp .env.example .env)
```

Abre `backend/.env` y pon tu usuario y contraseña de PostgreSQL en `DATABASE_URL`, y cambia `JWT_SECRET`.

```bash
npm install
npm run db:setup            # SOLO la primera vez: crea las tablas y los datos de prueba (BORRA lo que haya)
npm run db:migrate          # al actualizar el código: aplica los cambios de base pendientes sin borrar datos
npm run dev                 # deja esta terminal abierta
```

## 3. Frontend (en otra terminal)

```bash
cd frontend
npm install
npm run dev
```

Abre http://localhost:5173

Para probar desde el celular (en la misma red Wi-Fi), abre `http://IP-DE-TU-PC:5173`.
La IP aparece en la terminal de Vite como "Network".

## PINs de prueba

| PIN  | Usuario       | Rol       | Entra a          |
|------|---------------|-----------|------------------|
| 1111 | Administrador | admin     | Mesas            |
| 2222 | Laura         | cajero    | Mesas y cobro    |
| 3333 | Carlos        | mesero    | Mesas y pedidos  |
| 4444 | Andrés        | bartender | Pantalla de barra|

## Cómo probar el flujo completo

1. Abre una ventana con el PIN **4444** (barra) y otra con el **3333** (mesero).
2. El mesero toca una mesa libre, agrega productos y toca **Enviar a barra**.
3. El pedido aparece al instante en la barra. Toca **Listo**.
4. El mesero toca **Pedir cuenta**: la mesa queda en rojo.
5. Entra con **2222** (cajera), toca la mesa roja, cobra y la mesa vuelve a quedar libre.

## API

| Método | Ruta | Quién |
|---|---|---|
| POST | /api/auth/login | todos |
| GET | /api/salones | todos |
| POST/PATCH | /api/salones, /api/salones/:id, /api/salones/:id/mesas, /api/salones/mesas/:id | admin |
| GET | /api/carta | todos |
| POST | /api/cuentas | admin, cajero, mesero |
| GET | /api/cuentas/:id | todos |
| POST | /api/cuentas/:id/items | admin, cajero, mesero |
| POST | /api/cuentas/:id/pedir-cuenta | admin, cajero, mesero |
| POST | /api/cuentas/:id/trasladar | admin, cajero, mesero |
| POST | /api/cuentas/:id/items/:itemId/anular | admin, cajero |
| POST | /api/cuentas/:id/pagar | admin, cajero |
| GET | /api/barra | todos |
| POST | /api/barra/listo, /api/barra/entregado | barra / todos |

Eventos en tiempo real (Socket.io): `mesas:update` y `barra:update`.

## Próximo (Fase 2)

Recetas e inventario de licor por ml, turnos con cuadre de caja, pantalla de admin de salones y mesas.
