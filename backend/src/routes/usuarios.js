import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../auth.js';
import { httpError } from '../errores.js';
import { cifrarPin } from '../pin.js';

const router = Router();
const ROLES = ['admin', 'cajero', 'mesero', 'bartender'];
// pin_viejo: sigue con un PIN de 4 dígitos, que ya no sirve para entrar
const CAMPOS = 'id, nombre, rol, activo, pin_version = 0 AS pin_viejo';

// GET /api/usuarios
router.get('/', auth(['admin']), async (req, res) => {
  res.json((await query(`SELECT ${CAMPOS} FROM usuarios ORDER BY activo DESC, nombre`)).rows);
});

// GET /api/usuarios/accesos → los últimos ingresos y PIN incorrectos (usuario null)
router.get('/accesos', auth(['admin']), async (req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.creado_en, a.ip, a.navegador, u.nombre AS usuario
     FROM accesos a LEFT JOIN usuarios u ON u.id = a.usuario_id ORDER BY a.id DESC LIMIT 50`,
  );
  res.json(rows);
});

// POST /api/usuarios  { nombre, rol, pin }
router.post('/', auth(['admin']), async (req, res) => {
  const nombre = req.body?.nombre?.trim();
  const { rol, pin } = req.body ?? {};
  if (!nombre) throw httpError(400, 'Escribe el nombre');
  if (!ROLES.includes(rol)) throw httpError(400, 'Elige un rol válido');
  const hash = await cifrarPin(pin);
  const { rows } = await query(
    `INSERT INTO usuarios (nombre, rol, pin_hash, pin_version) VALUES ($1, $2, $3, 1) RETURNING ${CAMPOS}`,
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
  const hash = pin !== undefined ? await cifrarPin(pin, id) : null;

  const { rows } = await query(
    `UPDATE usuarios SET
       nombre = COALESCE($2, nombre),
       rol = COALESCE($3, rol),
       activo = COALESCE($4, activo),
       pin_hash = COALESCE($5, pin_hash),
       pin_version = pin_version + ($5::text IS NOT NULL)::int  -- cierra las sesiones abiertas con el PIN anterior
     WHERE id = $1 RETURNING ${CAMPOS}`,
    [id, req.body?.nombre?.trim() || null, rol ?? null, activo ?? null, hash],
  );
  res.json(rows[0]);
});

export default router;
