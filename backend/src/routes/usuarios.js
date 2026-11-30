import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { auth } from '../auth.js';
import { httpError } from '../errores.js';

const router = Router();
const ROLES = ['admin', 'cajero', 'mesero', 'bartender'];

// El login busca el PIN entre los usuarios activos, así que no puede repetirse
async function validarPin(pin, exceptoId = null) {
  if (!/^\d{4}$/.test(String(pin ?? ''))) throw httpError(400, 'El PIN debe tener 4 dígitos');
  const { rows } = await query('SELECT id, pin_hash FROM usuarios WHERE activo AND id IS DISTINCT FROM $1', [exceptoId]);
  for (const u of rows) {
    if (await bcrypt.compare(String(pin), u.pin_hash)) throw httpError(400, 'Ese PIN ya lo usa otro usuario');
  }
  return bcrypt.hash(String(pin), 10);
}

// GET /api/usuarios
router.get('/', auth(['admin']), async (req, res) => {
  res.json((await query('SELECT id, nombre, rol, activo FROM usuarios ORDER BY activo DESC, nombre')).rows);
});

// POST /api/usuarios  { nombre, rol, pin }
router.post('/', auth(['admin']), async (req, res) => {
  const nombre = req.body?.nombre?.trim();
  const { rol, pin } = req.body ?? {};
  if (!nombre) throw httpError(400, 'Escribe el nombre');
  if (!ROLES.includes(rol)) throw httpError(400, 'Elige un rol válido');
  const hash = await validarPin(pin);
  const { rows } = await query(
    'INSERT INTO usuarios (nombre, rol, pin_hash) VALUES ($1, $2, $3) RETURNING id, nombre, rol, activo',
    [nombre, rol, hash],
  );
  res.status(201).json(rows[0]);
});

// PATCH /api/usuarios/:id  { nombre?, rol?, activo?, pin? }
router.patch('/:id', auth(['admin']), async (req, res) => {
  const { rol, activo, pin } = req.body ?? {};
  const id = Number(req.params.id);
  if (rol !== undefined && !ROLES.includes(rol)) throw httpError(400, 'Elige un rol válido');

  const actual = (await query('SELECT rol, activo FROM usuarios WHERE id = $1', [id])).rows[0];
  if (!actual) throw httpError(404, 'Usuario no encontrado');

  // No dejar el bar sin administrador: ni desactivándolo ni quitándole el rol
  const dejaDeSerAdmin = actual.rol === 'admin' && actual.activo && (activo === false || (rol && rol !== 'admin'));
  if (dejaDeSerAdmin) {
    const { rows } = await query("SELECT count(*) FROM usuarios WHERE rol = 'admin' AND activo AND id <> $1", [id]);
    if (!rows[0].count) throw httpError(400, 'Debe quedar al menos un administrador activo');
  }

  // Mientras estuvo inactivo, otro usuario pudo tomar su PIN, y dos PIN cifrados no se pueden comparar:
  // por eso al reactivar se exige un PIN nuevo (que sí se valida).
  if (activo === true && !actual.activo && pin === undefined) {
    throw httpError(400, 'Para reactivarlo, asígnale un PIN nuevo');
  }
  const hash = pin !== undefined ? await validarPin(pin, id) : null;

  const { rows } = await query(
    `UPDATE usuarios SET
       nombre = COALESCE($2, nombre),
       rol = COALESCE($3, rol),
       activo = COALESCE($4, activo),
       pin_hash = COALESCE($5, pin_hash)
     WHERE id = $1 RETURNING id, nombre, rol, activo`,
    [id, req.body?.nombre?.trim() || null, rol ?? null, activo ?? null, hash],
  );
  res.json(rows[0]);
});

export default router;
