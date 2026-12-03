import { Router } from 'express';
import { query, tx, ZONA } from '../db.js';
import { DE_PRODUCTO } from './insumos.js';
import { auth } from '../auth.js';
import { httpError } from '../errores.js';

const router = Router();

// GET /api/inventario → insumos con stock, mínimo y valor (stock positivo × costo)
router.get('/', auth(['admin', 'cajero']), async (req, res) => {
  const { rows } = await query(
    `SELECT id, nombre, unidad, contenido, stock_actual, stock_minimo, costo_unidad, ${DE_PRODUCTO} AS de_producto,
            ROUND(GREATEST(stock_actual, 0) * costo_unidad) AS valor,  -- en pesos enteros
            stock_actual < stock_minimo AS bajo
     FROM insumos i ORDER BY nombre`,
  );
  res.json(rows);
});

// GET /api/inventario/alertas → lo que está bajo el mínimo o en negativo (lo más grave primero)
router.get('/alertas', auth(['admin', 'cajero']), async (req, res) => {
  const { rows } = await query(
    `SELECT id, nombre, unidad, contenido, stock_actual, stock_minimo, stock_actual < 0 AS negativo
     FROM insumos WHERE stock_actual < stock_minimo
     ORDER BY stock_actual < 0 DESC, stock_actual / NULLIF(stock_minimo, 0), nombre`,
  );
  res.json(rows);
});

// POST /api/inventario/movimientos
//   compra: { tipo, insumo_id, cantidad > 0, costo_total >= 0 } → suma stock y recalcula el costo promedio
//   merma:  { tipo, insumo_id, cantidad > 0, motivo }          → resta stock
//   ajuste: { tipo, insumo_id, stock_real >= 0, motivo }       → deja el stock en lo contado
router.post('/movimientos', auth(['admin']), async (req, res) => {
  const { tipo, insumo_id } = req.body ?? {};
  const motivo = req.body?.motivo?.trim() || null;
  const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));
  if (!['compra', 'merma', 'ajuste'].includes(tipo)) throw httpError(400, 'Tipo de movimiento inválido');
  if (tipo !== 'compra' && !motivo) throw httpError(400, 'Escribe el motivo');

  const movimiento = await tx(async (db) => {
    // FOR UPDATE: dos registros al tiempo sobre el mismo insumo no se pisan
    const ins = (await db.query('SELECT * FROM insumos WHERE id = $1 FOR UPDATE', [insumo_id])).rows[0];
    if (!ins) throw httpError(404, 'Insumo no encontrado');

    let cantidad;
    let costoTotal = null;
    if (tipo === 'compra') {
      cantidad = num(req.body.cantidad);
      costoTotal = num(req.body.costo_total);
      if (!(cantidad > 0)) throw httpError(400, 'La cantidad comprada debe ser mayor que 0');
      if (!(costoTotal >= 0)) throw httpError(400, 'Escribe cuánto costó la compra');
      // Costo promedio ponderado; un stock negativo no aporta costo
      const previo = Math.max(ins.stock_actual, 0);
      const nuevoCosto = (previo * ins.costo_unidad + costoTotal) / (previo + cantidad);
      await db.query('UPDATE insumos SET costo_unidad = $2 WHERE id = $1', [ins.id, nuevoCosto]);
    } else if (tipo === 'merma') {
      cantidad = -num(req.body.cantidad);
      if (!(cantidad < 0)) throw httpError(400, 'La cantidad perdida debe ser mayor que 0');
    } else {
      const real = num(req.body.stock_real);
      if (!(real >= 0)) throw httpError(400, 'Escribe el stock real contado');
      cantidad = real - ins.stock_actual;
      if (cantidad === 0) throw httpError(400, 'El stock ya está en ese valor');
    }

    await db.query('UPDATE insumos SET stock_actual = stock_actual + $2 WHERE id = $1', [ins.id, cantidad]);
    const { rows } = await db.query(
      `INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, usuario_id, motivo, costo_total)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [ins.id, tipo, cantidad, req.user.id, motivo, costoTotal],
    );
    return rows[0];
  });
  res.status(201).json(movimiento);
});

// POST /api/inventario/conteo  { turno_id?, items: [{ insumo_id, fisico }] }
// Solo admin, porque corrige el stock. Sin turno_id queda en el último turno (lo pudo cerrar la cajera).
// Conteo físico (al cierre): guarda teórico vs físico y ajusta el stock a lo contado.
// Si hay faltante, eso es licor que salió sin venderse: queda en pesos para los reportes.
router.post('/conteo', auth(['admin']), async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [];
  if (!items.length) throw httpError(400, 'Cuenta al menos un producto');
  if (items.some((it) => !(Number(it.fisico) >= 0) || it.fisico === '' || it.fisico === null)) {
    throw httpError(400, 'Las cantidades contadas no pueden ser negativas');
  }
  if (new Set(items.map((it) => Number(it.insumo_id))).size !== items.length) {
    throw httpError(400, 'Un producto está repetido en el conteo');
  }

  const resultado = await tx(async (db) => {
    const turno = (
      await db.query('SELECT id FROM turnos WHERE $1::int IS NULL OR id = $1 ORDER BY abierto_en DESC LIMIT 1', [req.body?.turno_id ?? null])
    ).rows[0];
    if (!turno) throw httpError(400, 'Turno no encontrado');
    const filas = [];
    for (const it of items) {
      const ins = (await db.query('SELECT * FROM insumos WHERE id = $1 FOR UPDATE', [it.insumo_id])).rows[0];
      if (!ins) throw httpError(400, 'Uno de los productos no existe');
      const fisico = Number(it.fisico);
      const conteo = (
        await db.query(
          `INSERT INTO conteos (turno_id, insumo_id, teorico, fisico, costo_unidad, usuario_id)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, diferencia`,
          [turno.id, ins.id, ins.stock_actual, fisico, ins.costo_unidad, req.user.id],
        )
      ).rows[0];
      if (conteo.diferencia !== 0) {
        await db.query('UPDATE insumos SET stock_actual = $2 WHERE id = $1', [ins.id, fisico]);
        await db.query(
          `INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, referencia_id, usuario_id, motivo)
           VALUES ($1, 'ajuste', $2, $3, $4, $5)`,
          [ins.id, conteo.diferencia, conteo.id, req.user.id, `Conteo físico (turno ${turno.id})`],
        );
      }
      filas.push({
        insumo_id: ins.id,
        nombre: ins.nombre,
        unidad: ins.unidad,
        contenido: ins.contenido,
        teorico: ins.stock_actual,
        fisico,
        diferencia: conteo.diferencia,
        valor: Math.round(conteo.diferencia * ins.costo_unidad),
      });
    }
    return filas;
  });
  res.status(201).json({ items: resultado, valor: resultado.reduce((s, f) => s + f.valor, 0) });
});

// GET /api/inventario/movimientos?insumo_id=&desde=&hasta=  (fechas YYYY-MM-DD, hasta incluido)
router.get('/movimientos', auth(['admin', 'cajero']), async (req, res) => {
  const { insumo_id, desde, hasta } = req.query;
  const fecha = (f) => (f && /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : null);
  const { rows } = await query(
    `SELECT m.id, m.insumo_id, i.nombre AS insumo, i.unidad, m.tipo, m.cantidad, m.costo_total,
            m.motivo, m.referencia_id, m.creado_en, u.nombre AS usuario
     FROM movimientos_inv m
     JOIN insumos i ON i.id = m.insumo_id
     LEFT JOIN usuarios u ON u.id = m.usuario_id
     WHERE ($1::int IS NULL OR m.insumo_id = $1)
       AND ($2::date IS NULL OR (m.creado_en AT TIME ZONE $4)::date >= $2::date)
       AND ($3::date IS NULL OR (m.creado_en AT TIME ZONE $4)::date <= $3::date)
     ORDER BY m.creado_en DESC, m.id DESC
     LIMIT 300`,
    [insumo_id ? Number(insumo_id) : null, fecha(desde), fecha(hasta), ZONA],
  );
  res.json(rows);
});

export default router;
