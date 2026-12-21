import { Router } from 'express';
import { nocheDe, query, tx } from '../db.js';
import { auth, SALON_HOY, salonesHoy } from '../auth.js';
import { httpError, avisar } from '../errores.js';
import { cifrarPin } from '../pin.js';

const router = Router();
const ROLES = ['admin', 'cajero', 'mesero', 'bartender', 'personal'];
// pin_viejo: sigue con un PIN de 4 dígitos, que ya no sirve para entrar
const CAMPOS = `id, nombre, rol, cargo, pago_dia, activo, pin_version = 0 AND rol <> 'personal' AS pin_viejo,
  (SELECT string_agg(s.nombre, ', ') FROM salones s WHERE s.id = ANY(${salonesHoy()})) AS salon_hoy`;

// Valor por noche trabajada: vacío = sin valor fijo; si viene, pesos ≥ 0
function leerPagoDia(v) {
  if (v === undefined) return undefined;
  if (v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw httpError(400, 'El valor por día no es válido');
  return n;
}

// GET /api/usuarios
router.get('/', auth(['admin']), async (req, res) => {
  res.json((await query(`SELECT ${CAMPOS} FROM usuarios ORDER BY activo DESC, nombre`)).rows);
});

// GET /api/usuarios/meseros → los meseros activos, para que caja les asigne salón
router.get('/meseros', auth(['admin', 'cajero', 'bartender']), async (req, res) => {
  res.json((await query(`SELECT id, nombre FROM usuarios WHERE activo AND rol = 'mesero' ORDER BY nombre`)).rows);
});

// PUT /api/usuarios/:id/salon  { salon_id } → caja le suma un salón al mesero esta noche (si se llenó el suyo).
// Si aún no tenía salón, ese queda como el suyo. Un salón puede quedar con varios meseros.
router.put('/:id/salon', auth(['admin', 'cajero', 'bartender']), async (req, res) => {
  await tx(async (db) => {
    const salon = (await db.query('SELECT id FROM salones WHERE id = $1 AND activo AND NOT solo_caja', [req.body?.salon_id])).rows[0];
    if (!salon) throw httpError(400, 'Elige un salón');
    const { rowCount } = await db.query(
      `UPDATE usuarios SET
         salon_id = CASE WHEN ${SALON_HOY} IS NULL THEN $2 ELSE salon_id END,
         salones_extra = CASE WHEN ${SALON_HOY} IS NULL THEN '{}'
                              WHEN $2 = ANY(${salonesHoy()}) THEN salones_extra
                              ELSE array_append(salones_extra, $2) END,
         salon_noche = ${nocheDe('now()')}
       WHERE id = $1 AND activo AND rol = 'mesero'`,
      [req.params.id, salon.id],
    );
    if (!rowCount) throw httpError(400, 'Ese usuario no es un mesero activo');
  });
  avisar(req, 'mesas:update');
  res.json({ ok: true });
});

// DELETE /api/usuarios/:id/salon[?salon=ID] → con ?salon de los que caja le sumó, solo le quita ese.
// Si no, lo libera del todo y vuelve a elegir salón esta noche (si se equivocó). Admin o cajero.
router.delete('/:id/salon', auth(['admin', 'cajero', 'bartender']), async (req, res) => {
  const extra = Number(req.query.salon) || null;
  const quitado = extra && (await query(
    `UPDATE usuarios SET salones_extra = array_remove(salones_extra, $2)
     WHERE id = $1 AND salon_noche = ${nocheDe('now()')} AND $2 = ANY(salones_extra)`,
    [req.params.id, extra],
  )).rowCount;
  if (!quitado) await query(`UPDATE usuarios SET salon_id = NULL, salones_extra = '{}', salon_noche = NULL WHERE id = $1 AND rol = 'mesero'`, [req.params.id]);
  avisar(req, 'mesas:update');
  res.json({ ok: true });
});

// GET /api/usuarios/accesos → los últimos ingresos y PIN incorrectos (usuario null)
router.get('/accesos', auth(['admin']), async (req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.creado_en, a.ip, a.navegador, u.nombre AS usuario
     FROM accesos a LEFT JOIN usuarios u ON u.id = a.usuario_id ORDER BY a.id DESC LIMIT 50`,
  );
  res.json(rows);
});

// POST /api/usuarios  { nombre, rol, pin, cargo?, pago_dia? }  — el personal por día no lleva PIN: no entra a la app
router.post('/', auth(['admin']), async (req, res) => {
  const nombre = req.body?.nombre?.trim();
  const { rol, pin } = req.body ?? {};
  if (!nombre) throw httpError(400, 'Escribe el nombre');
  if (!ROLES.includes(rol)) throw httpError(400, 'Elige un rol válido');
  const hash = rol === 'personal' ? '' : await cifrarPin(pin);
  const { rows } = await query(
    `INSERT INTO usuarios (nombre, rol, pin_hash, pin_version, cargo, pago_dia) VALUES ($1, $2, $3, 1, $4, $5) RETURNING ${CAMPOS}`,
    [nombre, rol, hash, req.body?.cargo?.trim() || null, leerPagoDia(req.body?.pago_dia) ?? null],
  );
  res.status(201).json(rows[0]);
});

// PATCH /api/usuarios/:id  { nombre?, rol?, activo?, pin?, cargo?, pago_dia? }
router.patch('/:id', auth(['admin']), async (req, res) => {
  const { rol, activo, pin } = req.body ?? {};
  const id = Number(req.params.id);
  if (rol !== undefined && !ROLES.includes(rol)) throw httpError(400, 'Elige un rol válido');

  const actual = (await query('SELECT rol, activo FROM usuarios WHERE id = $1', [id])).rows[0];
  if (!actual) throw httpError(404, 'Usuario no encontrado');
  const pasaAPersonal = rol === 'personal' && actual.rol !== 'personal';
  const sigueSinPin = (rol ?? actual.rol) === 'personal';
  // De personal (sin PIN) a un rol que entra a la app: necesita su PIN
  if (actual.rol === 'personal' && !sigueSinPin && pin === undefined) throw httpError(400, 'Asígnale un PIN para que pueda entrar a la app');

  // No dejar el bar sin administrador: ni desactivándolo ni quitándole el rol
  const dejaDeSerAdmin = actual.rol === 'admin' && actual.activo && (activo === false || (rol && rol !== 'admin'));
  if (dejaDeSerAdmin) {
    const { rows } = await query("SELECT count(*) FROM usuarios WHERE rol = 'admin' AND activo AND id <> $1", [id]);
    if (!rows[0].count) throw httpError(400, 'Debe quedar al menos un administrador activo');
  }

  // Mientras estuvo inactivo, otro usuario pudo tomar su PIN, y dos PIN cifrados no se pueden comparar:
  // por eso al reactivar se exige un PIN nuevo (que sí se valida).
  if (activo === true && !actual.activo && pin === undefined && !sigueSinPin) {
    throw httpError(400, 'Para reactivarlo, asígnale un PIN nuevo');
  }
  // Al pasar a personal se borra el PIN (y pin_version sube: cierra sus sesiones)
  const hash = pasaAPersonal ? '' : pin !== undefined && !sigueSinPin ? await cifrarPin(pin, id) : null;
  const pagoDia = leerPagoDia(req.body?.pago_dia);

  const { rows } = await query(
    `UPDATE usuarios SET
       nombre = COALESCE($2, nombre),
       rol = COALESCE($3, rol),
       activo = COALESCE($4, activo),
       pin_hash = COALESCE($5, pin_hash),
       pin_version = pin_version + ($5::text IS NOT NULL)::int,  -- cierra las sesiones abiertas con el PIN anterior
       cargo = CASE WHEN $6 THEN $7 ELSE cargo END,
       pago_dia = CASE WHEN $8 THEN $9::numeric ELSE pago_dia END
     WHERE id = $1 RETURNING ${CAMPOS}`,
    [id, req.body?.nombre?.trim() || null, rol ?? null, activo ?? null, hash,
     req.body?.cargo !== undefined, req.body?.cargo?.trim() || null, pagoDia !== undefined, pagoDia ?? null],
  );
  res.json(rows[0]);
});

export default router;
