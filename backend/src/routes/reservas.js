import { Router } from 'express';
import { query, ZONA } from '../db.js';
import { auth } from '../auth.js';
import { httpError, avisar } from '../errores.js';

const router = Router();
const gestionan = auth(['admin', 'cajero']);
const ESTADOS = ['pendiente', 'llego', 'no_vino', 'cancelada'];
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

// Fecha y hora vienen en hora de Colombia; fecha/hora de vuelta también, para mostrarlas igual en cualquier equipo
const CAMPOS = `r.*, to_char(r.fecha_hora AT TIME ZONE $1, 'YYYY-MM-DD') AS fecha, to_char(r.fecha_hora AT TIME ZONE $1, 'HH24:MI') AS hora,
                s.nombre AS salon, m.nombre AS mesa`;

function leer(body, parcial) {
  const r = {};
  if (!parcial || body.nombre !== undefined) {
    r.nombre = body.nombre?.trim();
    if (!r.nombre) throw httpError(400, 'Escribe el nombre de quien reserva');
  }
  if (body.telefono !== undefined) r.telefono = body.telefono?.trim() || null;
  if (body.notas !== undefined) r.notas = body.notas?.trim() || null;
  if (!parcial || body.personas !== undefined) {
    r.personas = Number(body.personas);
    if (!Number.isInteger(r.personas) || r.personas < 1) throw httpError(400, 'El número de personas no es válido');
  }
  if (!parcial || body.fecha !== undefined || body.hora !== undefined) {
    if (!FECHA.test(body.fecha ?? '') || !HORA.test(body.hora ?? '')) throw httpError(400, 'Escribe la fecha y la hora');
    r.fecha = body.fecha;
    r.hora = body.hora;
  }
  if (!parcial || body.salon_id !== undefined) {
    r.salon_id = Number(body.salon_id);
    if (!r.salon_id) throw httpError(400, 'Elige el salón');
  }
  if (body.mesa_id !== undefined) r.mesa_id = body.mesa_id ? Number(body.mesa_id) : null;
  if (body.estado !== undefined) {
    if (!ESTADOS.includes(body.estado)) throw httpError(400, 'Estado inválido');
    r.estado = body.estado;
  }
  return r;
}

// La mesa debe ser del salón y no tener otra reserva pendiente a menos de 2 horas
async function validarMesa({ id, mesa_id, salon_id, fecha, hora }) {
  if (!mesa_id) return;
  const m = (await query('SELECT salon_id FROM mesas WHERE id = $1 AND activa', [mesa_id])).rows[0];
  if (!m) throw httpError(400, 'La mesa no existe');
  if (m.salon_id !== salon_id) throw httpError(400, 'La mesa no es de ese salón');
  const choque = await query(
    `SELECT 1 FROM reservas WHERE mesa_id = $1 AND estado = 'pendiente' AND id IS DISTINCT FROM $2
       AND abs(extract(epoch FROM fecha_hora - (($3::date + $4::time) AT TIME ZONE $5))) < 2 * 3600`,
    [mesa_id, id ?? null, fecha, hora, ZONA],
  );
  if (choque.rowCount) throw httpError(400, 'Esa mesa ya está reservada cerca de esa hora');
}

// GET /api/reservas?desde=YYYY-MM-DD&hasta=YYYY-MM-DD  (por defecto, hoy). Trae teléfonos de clientes: solo quien gestiona reservas
router.get('/', gestionan, async (req, res) => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: ZONA });
  const desde = FECHA.test(req.query.desde ?? '') ? req.query.desde : hoy;
  const hasta = FECHA.test(req.query.hasta ?? '') ? req.query.hasta : desde;
  const { rows } = await query(
    `SELECT ${CAMPOS} FROM reservas r JOIN salones s ON s.id = r.salon_id LEFT JOIN mesas m ON m.id = r.mesa_id
     WHERE (r.fecha_hora AT TIME ZONE $1)::date BETWEEN $2::date AND $3::date
     ORDER BY r.fecha_hora`,
    [ZONA, desde, hasta],
  );
  res.json(rows);
});

// POST /api/reservas
router.post('/', gestionan, async (req, res) => {
  const r = leer(req.body ?? {}, false);
  r.mesa_id = r.mesa_id ?? null;
  await validarMesa(r);
  const { rows } = await query(
    `INSERT INTO reservas (nombre, telefono, personas, fecha_hora, salon_id, mesa_id, notas, creado_por)
     VALUES ($1, $2, $3, ($4::date + $5::time) AT TIME ZONE $6, $7, $8, $9, $10) RETURNING id`,
    [r.nombre, r.telefono ?? null, r.personas, r.fecha, r.hora, ZONA, r.salon_id, r.mesa_id, r.notas ?? null, req.user.id],
  ).catch((e) => {
    if (e.code === '23503') throw httpError(400, 'El salón no existe');
    throw e;
  });
  avisar(req, 'mesas:update', 'reservas:update');
  res.status(201).json(rows[0]);
});

// PATCH /api/reservas/:id  (datos o estado: llego, no_vino, cancelada). No se borran: se cancelan.
router.patch('/:id', gestionan, async (req, res) => {
  const cambios = leer(req.body ?? {}, true);
  const actual = (
    await query(`SELECT ${CAMPOS} FROM reservas r JOIN salones s ON s.id = r.salon_id LEFT JOIN mesas m ON m.id = r.mesa_id WHERE r.id = $2`, [ZONA, req.params.id])
  ).rows[0];
  if (!actual) throw httpError(404, 'Reserva no encontrada');
  const final = { id: actual.id, mesa_id: actual.mesa_id, salon_id: actual.salon_id, fecha: actual.fecha, hora: actual.hora, ...cambios };
  if (['mesa_id', 'salon_id', 'fecha', 'hora'].some((k) => k in cambios) && (final.estado ?? actual.estado) === 'pendiente') {
    await validarMesa(final);
  }
  await query(
    `UPDATE reservas SET nombre = $2, telefono = $3, personas = $4, fecha_hora = ($5::date + $6::time) AT TIME ZONE $7,
       salon_id = $8, mesa_id = $9, notas = $10, estado = $11
     WHERE id = $1`,
    [
      actual.id,
      final.nombre ?? actual.nombre,
      'telefono' in cambios ? cambios.telefono : actual.telefono,
      final.personas ?? actual.personas,
      final.fecha,
      final.hora,
      ZONA,
      final.salon_id,
      final.mesa_id,
      'notas' in cambios ? cambios.notas : actual.notas,
      final.estado ?? actual.estado,
    ],
  );
  avisar(req, 'mesas:update', 'reservas:update');
  res.json({ ok: true });
});

export default router;
