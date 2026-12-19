import { Router } from 'express';
import { query, ZONA } from '../db.js';
import { auth, salonesHoy } from '../auth.js';
import { httpError, avisar } from '../errores.js';

const router = Router();
const soloAdmin = auth(['admin']);

const TOTAL_CUENTA = `
  LEFT JOIN LATERAL (
    SELECT SUM(cantidad * precio_unit) AS total
    FROM pedido_items WHERE cuenta_id = c.id AND estado <> 'anulado'
  ) t ON true`;

// GET /api/salones → salones con sus mesas (y la cuenta abierta de cada una)
router.get('/', auth(), async (req, res) => {
  const salones = (
    await query(`SELECT s.id, s.nombre, s.orden, s.activo, s.solo_caja,
                   COALESCE((SELECT json_agg(json_build_object('id', u.id, 'nombre', u.nombre, 'extra', u.salon_id <> s.id) ORDER BY u.nombre)
                             FROM usuarios u
                             WHERE s.id = ANY(${salonesHoy('u.')}) AND u.activo AND u.rol = 'mesero'), '[]') AS meseros_hoy
            FROM salones s
            ORDER BY s.orden, s.nombre`)
  ).rows;

  const mesas = (
    await query(`
      SELECT m.id, m.salon_id, m.nombre, m.capacidad, m.activa,
             c.id AS cuenta_id, c.estado AS cuenta_estado, c.abierta_en, c.nombre_cliente, c.impresa_en, c.mesero_id,
             COALESCE(t.total, 0) AS total,
             (SELECT count(*) FROM cuentas h WHERE h.cuenta_padre_id = c.id AND h.estado IN ('abierta', 'por_cobrar')) AS clientes,
             r.nombre AS reserva_nombre, r.personas AS reserva_personas,
             to_char(r.fecha_hora AT TIME ZONE $1, 'HH24:MI') AS reserva_hora
      FROM mesas m
      LEFT JOIN cuentas c ON c.mesa_id = m.id AND c.estado IN ('abierta', 'por_cobrar')
      ${TOTAL_CUENTA}
      -- Reservada: desde 30 min antes hasta 1 hora después (por si llegan tarde)
      LEFT JOIN LATERAL (
        SELECT nombre, personas, fecha_hora FROM reservas
        WHERE mesa_id = m.id AND estado = 'pendiente'
          AND now() BETWEEN fecha_hora - interval '30 minutes' AND fecha_hora + interval '1 hour'
        ORDER BY fecha_hora LIMIT 1
      ) r ON true
      ORDER BY m.salon_id, length(m.nombre), m.nombre`, [ZONA])
  ).rows;

  const cuentasNombre = (
    await query(`
      SELECT c.id AS cuenta_id, c.salon_id, c.nombre_cliente, c.estado AS cuenta_estado, c.abierta_en, c.impresa_en, c.mesero_id,
             COALESCE(t.total, 0) AS total, pm.nombre AS mesa_padre
      FROM cuentas c
      LEFT JOIN cuentas pc ON pc.id = c.cuenta_padre_id
      LEFT JOIN mesas pm ON pm.id = pc.mesa_id
      ${TOTAL_CUENTA}
      WHERE c.mesa_id IS NULL AND c.estado IN ('abierta', 'por_cobrar')
      ORDER BY c.abierta_en`)
  ).rows;

  res.json(
    salones.map((s) => ({
      ...s,
      mesas: mesas.filter((m) => m.salon_id === s.id),
      cuentasNombre: cuentasNombre.filter((c) => c.salon_id === s.id),
    })),
  );
});

// POST /api/salones  { nombre }
router.post('/', soloAdmin, async (req, res) => {
  const nombre = req.body?.nombre?.trim();
  if (!nombre) throw httpError(400, 'Escribe el nombre del salón');
  try {
    const { rows } = await query(
      'INSERT INTO salones (nombre, orden) VALUES ($1, (SELECT COALESCE(MAX(orden), 0) + 1 FROM salones)) RETURNING *',
      [nombre],
    );
    avisar(req, 'mesas:update');
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === '23505') throw httpError(400, 'Ya existe un salón con ese nombre');
    throw e;
  }
});

// PATCH /api/salones/mesas/:mesaId  { nombre?, capacidad?, activa? }
router.patch('/mesas/:mesaId', soloAdmin, async (req, res) => {
  const { nombre, capacidad, activa } = req.body ?? {};
  if (activa === false) {
    const abiertas = await query(
      "SELECT 1 FROM cuentas WHERE mesa_id = $1 AND estado IN ('abierta','por_cobrar')",
      [req.params.mesaId],
    );
    if (abiertas.rowCount) throw httpError(400, 'La mesa tiene una cuenta abierta');
  }
  try {
    const { rows } = await query(
      `UPDATE mesas SET
         nombre = COALESCE($2, nombre),
         capacidad = COALESCE($3, capacidad),
         activa = COALESCE($4, activa)
       WHERE id = $1 RETURNING *`,
      [req.params.mesaId, nombre?.trim() || null, capacidad ?? null, activa ?? null],
    );
    if (!rows[0]) throw httpError(404, 'Mesa no encontrada');
    avisar(req, 'mesas:update');
    res.json(rows[0]);
  } catch (e) {
    if (e.code === '23505') throw httpError(400, 'Ya existe una mesa con ese nombre en el salón');
    throw e;
  }
});

// PATCH /api/salones/:id  { nombre?, orden?, activo? }
router.patch('/:id', soloAdmin, async (req, res) => {
  const { nombre, orden, activo } = req.body ?? {};
  if (activo === false) {
    const abiertas = await query(
      "SELECT 1 FROM cuentas WHERE salon_id = $1 AND estado IN ('abierta','por_cobrar')",
      [req.params.id],
    );
    if (abiertas.rowCount) throw httpError(400, 'El salón tiene cuentas abiertas');
  }
  try {
    const { rows } = await query(
      `UPDATE salones SET
         nombre = COALESCE($2, nombre),
         orden = COALESCE($3, orden),
         activo = COALESCE($4, activo)
       WHERE id = $1 RETURNING *`,
      [req.params.id, nombre?.trim() || null, orden ?? null, activo ?? null],
    );
    if (!rows[0]) throw httpError(404, 'Salón no encontrado');
    avisar(req, 'mesas:update');
    res.json(rows[0]);
  } catch (e) {
    if (e.code === '23505') throw httpError(400, 'Ya existe un salón con ese nombre');
    throw e;
  }
});

// POST /api/salones/:id/mesas  { nombre, capacidad? }
router.post('/:id/mesas', soloAdmin, async (req, res) => {
  const nombre = req.body?.nombre?.trim();
  if (!nombre) throw httpError(400, 'Escribe el nombre de la mesa');
  try {
    const { rows } = await query(
      'INSERT INTO mesas (salon_id, nombre, capacidad) VALUES ($1, $2, $3) RETURNING *',
      [req.params.id, nombre, req.body?.capacidad ?? 4],
    );
    avisar(req, 'mesas:update');
    res.status(201).json(rows[0]);
  } catch (e) {
    if (e.code === '23505') throw httpError(400, 'Ya existe una mesa con ese nombre en el salón');
    if (e.code === '23503') throw httpError(404, 'Salón no encontrado');
    throw e;
  }
});

export default router;
