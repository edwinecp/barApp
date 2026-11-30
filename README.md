# Urumita · Boutique de licores — sistema del bar

Login con PIN, mesas por salón, pedidos a la barra en tiempo real, cobro con pago mixto,
carta con fotos, inventario por botella, cuadre de caja por turno, conteo de botellas y reportes.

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

Cámbialos en **Admin → Usuarios** antes de usar el sistema de verdad.

## Antes de la primera noche

1. **Admin → Inventario**: en cada producto, *Ajuste / conteo* con las botellas y unidades que hay.
2. **Admin → Carta**: revisa precios, sube las fotos (📷) y pon el costo por botella (o registra una compra).
3. **Admin → Salones y mesas**: deja los salones y mesas reales.

## Una noche

1. La cajera (2222) entra a **Caja** y abre el turno con la base de efectivo. Sin caja abierta no se abren mesas.
2. El mesero (3333) toca una mesa, agrega productos y **Enviar a barra**: se descuenta el inventario.
3. La barra (4444) ve el pedido al instante y lo marca **Listo**.
4. El mesero toca **Pedir cuenta**; la cajera cobra (efectivo, tarjeta, Nequi, Daviplata, transferencia, mixto).
5. Al final, **Caja → Cerrar caja**: cuenta el efectivo y lo recibido por cada medio; la app muestra
   la diferencia contra lo esperado y lo guarda.
6. Después, **Contar botellas**: botellas cerradas + ml de la abierta. La diferencia queda en botellas,
   en pesos y en tragos, y el inventario se corrige a lo contado.
7. **Admin → Reportes** (la cajera, desde Caja): ventas por noche, hora, salón y medio de pago; productos
   y márgenes; meseros y propinas; diferencias de caja e inventario; anulaciones. Cada sección baja a CSV.

## Cómo está armado el inventario

- **Productos directos** (botellas, cervezas, aguas, dulces, vapes): cada uno tiene su propio stock, en
  botellas o unidades. Por dentro las botellas se guardan en ml (750, 700, 375…) para poder vender tragos
  de una botella abierta.
- **Preparados** (Michelado, tragos): llevan receta con los insumos que gastan (pueden usar ml de una botella).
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
| PUT/DELETE | /api/carta/productos/:id/foto (GET sin sesión) | admin |
| GET/POST/PATCH | /api/usuarios | admin |
| GET/POST/PATCH | /api/insumos | admin |
| GET | /api/inventario, /api/inventario/alertas | admin, cajero |
| POST | /api/inventario/conteo | admin, cajero |
| GET | /api/inventario/movimientos | admin, cajero |
| POST | /api/inventario/movimientos | admin |
| GET | /api/reportes?desde=&hasta= (el cajero ve solo sus turnos) | admin, cajero |
| GET | /api/turnos/actual | todos |
| POST | /api/turnos/abrir, /api/turnos/actual/cerrar | admin, cajero |
| GET | /api/turnos/actual/resumen | admin, cajero |
| POST | /api/cuentas (requiere caja abierta) | admin, cajero, mesero |
| GET | /api/cuentas/:id | todos |
| POST | /api/cuentas/:id/items, /pedir-cuenta, /trasladar | admin, cajero, mesero |
| POST | /api/cuentas/:id/items/:itemId/anular, /api/cuentas/:id/pagar | admin, cajero |
| GET | /api/barra | todos |
| POST | /api/barra/listo, /api/barra/entregado | barra / todos |

Eventos en tiempo real (Socket.io): `mesas:update`, `barra:update`, `carta:update`, `turno:update`.

## Próximo (Fase 4)

Extras según lo que el bar necesite: happy hour, combos, descuentos y cortesías, dividir cuenta, impresión,
menú QR, reservas, factura electrónica y puesta en producción (ver docs/FASES.md).
