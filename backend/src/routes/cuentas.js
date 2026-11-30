import { Router } from 'express';
import { query, tx } from '../db.js';
import { auth } from '../auth.js';
import { httpError, avisar } from '../errores.js';
import { cobrables, precioCon, promosVigentes } from '../promos.js';

const router = Router();
const ABIERTAS = ['abierta', 'por_cobrar'];
const METODOS = ['efectivo', 'tarjeta', 'nequi', 'daviplata', 'transferencia'];
const atienden = auth(['admin', 'cajero', 'mesero']);
const cobran = auth(['admin', 'cajero']);

// Trae una cuenta con sus ítems, pagos y total
async function cargarCuenta(id, db = { query }) {
  const { rows } = await db.query(
    `SELECT c.*, m.nombre AS mesa_nombre, s.nombre AS salon_nombre, u.nombre AS mesero_nombre
     FROM cuentas c
     JOIN salones s ON s.id = c.salon_id
     LEFT JOIN mesas m ON m.id = c.mesa_id
     LEFT JOIN usuarios u ON u.id = c.mesero_id
     WHERE c.id = $1`,
    [id],
  );
  const cuenta = rows[0];
  if (!cuenta) throw httpError(404, 'Cuenta no encontrada');

  cuenta.items = (
    await db.query(
      `SELECT pi.id, pi.producto_id, p.nombre, pi.cantidad, pi.precio_unit, pi.nota, pi.estado, pi.creado_en
       FROM pedido_items pi JOIN productos p ON p.id = pi.producto_id
       WHERE pi.cuenta_id = $1 ORDER BY pi.creado_en, pi.id`,
      [id],
    )
  ).rows;
  cuenta.pagos = (
    await db.query('SELECT metodo, monto, propina, creado_en FROM pagos WHERE cuenta_id = $1 ORDER BY id', [id])
  ).rows;
  cuenta.total = cuenta.items
    .filter((i) => i.estado !== 'anulado')
    .reduce((suma, i) => suma + i.cantidad * i.precio_unit, 0);
  return cuenta;
}

// Bloquea la cuenta para modificarla y verifica que siga abierta
async function cuentaAbierta(db, id) {
  const { rows } = await db.query('SELECT id, estado FROM cuentas WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) throw httpError(404, 'Cuenta no encontrada');
  if (!ABIERTAS.includes(rows[0].estado)) throw httpError(400, 'La cuenta ya está cerrada');
  return rows[0];
}

// POST /api/cuentas  { mesa_id }  o  { salon_id, nombre_cliente }
router.post('/', atienden, async (req, res) => {
  const { mesa_id, salon_id, nombre_cliente } = req.body ?? {};
  let salonId = salon_id;

  if (mesa_id) {
    const { rows } = await query(
      `SELECT m.salon_id FROM mesas m JOIN salones s ON s.id = m.salon_id
       WHERE m.id = $1 AND m.activa AND s.activo`,
      [mesa_id],
    );
    if (!rows[0]) throw httpError(400, 'La mesa no está disponible');
    salonId = rows[0].salon_id;
  } else if (!nombre_cliente?.trim() || !salon_id) {
    throw httpError(400, 'Indica el nombre del cliente');
  }

  try {
    // La cuenta queda en el turno abierto. FOR SHARE: si en este instante están cerrando la caja,
    // espera; y si la cerraron, no encuentra turno y no abre la cuenta.
    const { rows } = await query(
      `INSERT INTO cuentas (salon_id, mesa_id, nombre_cliente, mesero_id, turno_id)
       SELECT $1, $2, $3, $4, t.id FROM turnos t WHERE t.cerrado_en IS NULL FOR SHARE
       RETURNING id`,
      [salonId, mesa_id || null, nombre_cliente?.trim() || null, req.user.id],
    );
    if (!rows[0]) throw httpError(400, 'La caja no está abierta');
    avisar(req, 'mesas:update');
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    // Otro mesero abrió la mesa al mismo tiempo: devolvemos la cuenta existente
    if (e.code === '23505') {
      const { rows } = await query(
        "SELECT id FROM cuentas WHERE mesa_id = $1 AND estado IN ('abierta','por_cobrar')",
        [mesa_id],
      );
      return res.json({ id: rows[0].id });
    }
    throw e;
  }
});

// GET /api/cuentas/:id
router.get('/:id', auth(), async (req, res) => {
  res.json(await cargarCuenta(req.params.id));
});

// Registra una línea vendida y descuenta su inventario según la receta
// (sin receta no descuenta; el stock puede quedar negativo)
async function venderLinea(db, { cuenta, producto, cantidad, precio, promoId, nota, usuario }) {
  const item = await db.query(
    // costo_unit: el costo de la receta queda congelado al vender, igual que el precio
    `INSERT INTO pedido_items (cuenta_id, producto_id, cantidad, precio_unit, nota, creado_por, costo_unit,
                               precio_lista, promocion_id)
     VALUES ($1, $2, $3, $4, $5, $6,
             (SELECT ROUND(SUM(r.cantidad * i.costo_unidad), 2) FROM recetas r
              JOIN insumos i ON i.id = r.insumo_id WHERE r.producto_id = $2),
             $7, $8)
     RETURNING id`,
    [cuenta, producto.id, cantidad, precio, nota, usuario, producto.precio, promoId],
  );
  await db.query(
    `WITH r AS (SELECT insumo_id, cantidad * $2 AS total FROM recetas WHERE producto_id = $1),
          m AS (INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, referencia_id, usuario_id)
                SELECT insumo_id, 'venta', -total, $3, $4 FROM r)
     UPDATE insumos i SET stock_actual = i.stock_actual - r.total FROM r WHERE i.id = r.insumo_id`,
    [producto.id, cantidad, item.rows[0].id, usuario],
  );
}

// POST /api/cuentas/:id/items  { items: [{ producto_id, cantidad, nota }] }
router.post('/:id/items', atienden, async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) throw httpError(400, 'No hay productos para enviar');

  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id);
    const promos = await promosVigentes(db); // el precio lo decide el servidor, con la hora del bar
    for (const it of items) {
      const cantidad = parseInt(it.cantidad, 10);
      if (!(cantidad > 0)) throw httpError(400, 'Cantidad inválida');
      const p = await db.query('SELECT id, categoria_id, precio FROM productos WHERE id = $1 AND activo', [it.producto_id]);
      if (!p.rows[0]) throw httpError(400, 'Uno de los productos ya no está disponible');
      const { precio, promo, dosPorUno } = precioCon(p.rows[0], promos);
      const linea = { cuenta: req.params.id, producto: p.rows[0], nota: it.nota?.trim() || null, usuario: req.user.id };
      // 2x1: se cobran las impares (3 → 2) y el resto queda en una línea a $0 con la promo, para el reporte
      const pagan = dosPorUno ? cobrables(cantidad) : cantidad;
      await venderLinea(db, { ...linea, cantidad: pagan, precio, promoId: dosPorUno ? null : (promo?.id ?? null) });
      if (pagan < cantidad) {
        const nota = [linea.nota, '2x1'].filter(Boolean).join(' · ');
        await venderLinea(db, { ...linea, nota, cantidad: cantidad - pagan, precio: 0, promoId: promo.id });
      }
    }
    // Si habían pedido la cuenta y piden otra ronda, vuelve a quedar abierta
    await db.query("UPDATE cuentas SET estado = 'abierta' WHERE id = $1", [req.params.id]);
  });

  avisar(req, 'mesas:update', 'barra:update');
  res.status(201).json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/pedir-cuenta
router.post('/:id/pedir-cuenta', atienden, async (req, res) => {
  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id);
    await db.query("UPDATE cuentas SET estado = 'por_cobrar' WHERE id = $1", [req.params.id]);
  });
  avisar(req, 'mesas:update');
  res.json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/items/:itemId/anular  { motivo }
router.post('/:id/items/:itemId/anular', cobran, async (req, res) => {
  const motivo = req.body?.motivo?.trim();
  if (!motivo) throw httpError(400, 'Escribe el motivo de la anulación');
  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id);
    const { rowCount } = await db.query(
      `UPDATE pedido_items SET estado = 'anulado', motivo_anulacion = $1, anulado_por = $4, anulado_en = now()
       WHERE id = $2 AND cuenta_id = $3 AND estado <> 'anulado'`,
      [motivo, req.params.itemId, req.params.id, req.user.id],
    );
    if (!rowCount) throw httpError(404, 'Producto no encontrado en la cuenta');
    // Devolver al stock exactamente lo que descontó la venta (aunque la receta haya cambiado después)
    await db.query(
      `WITH v AS (SELECT insumo_id, -SUM(cantidad) AS total FROM movimientos_inv
                  WHERE tipo = 'venta' AND referencia_id = $1 GROUP BY insumo_id),
            m AS (INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, referencia_id, usuario_id, motivo)
                  SELECT insumo_id, 'anulacion', total, $1, $2, $3 FROM v)
       UPDATE insumos i SET stock_actual = i.stock_actual + v.total FROM v WHERE i.id = v.insumo_id`,
      [req.params.itemId, req.user.id, motivo],
    );
  });
  avisar(req, 'mesas:update', 'barra:update');
  res.json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/trasladar  { mesa_id }
router.post('/:id/trasladar', atienden, async (req, res) => {
  const mesaId = req.body?.mesa_id;
  try {
    await tx(async (db) => {
      await cuentaAbierta(db, req.params.id);
      const { rows } = await db.query(
        `SELECT m.salon_id FROM mesas m JOIN salones s ON s.id = m.salon_id
         WHERE m.id = $1 AND m.activa AND s.activo`,
        [mesaId],
      );
      if (!rows[0]) throw httpError(400, 'La mesa de destino no está disponible');
      await db.query('UPDATE cuentas SET mesa_id = $1, salon_id = $2 WHERE id = $3', [
        mesaId,
        rows[0].salon_id,
        req.params.id,
      ]);
    });
  } catch (e) {
    if (e.code === '23505') throw httpError(400, 'La mesa de destino ya tiene una cuenta abierta');
    throw e;
  }
  avisar(req, 'mesas:update', 'barra:update');
  res.json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/pagar  { pagos: [{ metodo, monto }], propina }
// La suma de los pagos debe ser igual al total de la cuenta + la propina
router.post('/:id/pagar', cobran, async (req, res) => {
  const pagos = Array.isArray(req.body?.pagos) ? req.body.pagos : [];
  const propina = Math.max(0, Math.round(Number(req.body?.propina) || 0));
  if (!pagos.length) throw httpError(400, 'Agrega al menos un medio de pago');
  if (pagos.some((p) => !METODOS.includes(p.metodo) || !(Number(p.monto) > 0))) {
    throw httpError(400, 'Revisa los medios de pago y los valores');
  }

  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id);
    const { rows } = await db.query(
      "SELECT COALESCE(SUM(cantidad * precio_unit), 0) AS total FROM pedido_items WHERE cuenta_id = $1 AND estado <> 'anulado'",
      [req.params.id],
    );
    const total = rows[0].total;
    if (total <= 0) throw httpError(400, 'La cuenta no tiene consumos');

    const suma = pagos.reduce((s, p) => s + Number(p.monto), 0);
    if (Math.round(suma) !== Math.round(total + propina)) {
      throw httpError(400, `Los pagos suman ${Math.round(suma)} y deben sumar ${Math.round(total + propina)}`);
    }

    for (const [i, p] of pagos.entries()) {
      await db.query(
        'INSERT INTO pagos (cuenta_id, metodo, monto, propina, cobrado_por) VALUES ($1, $2, $3, $4, $5)',
        [req.params.id, p.metodo, Number(p.monto), i === 0 ? propina : 0, req.user.id],
      );
    }
    await db.query("UPDATE cuentas SET estado = 'pagada', cerrada_en = now() WHERE id = $1", [req.params.id]);
  });

  avisar(req, 'mesas:update', 'barra:update');
  res.json(await cargarCuenta(req.params.id));
});

export default router;
