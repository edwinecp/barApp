import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { auth, dispositivoDe, SALON_HOY, salonesHoy, tokenDispositivo, tokenSesion } from '../auth.js';
import { nocheDe, query, tx } from '../db.js';
import { httpError } from '../errores.js';
import { devolver, gastar, ipDe } from '../limite.js';
import { cifrarPin, huellaPin, marcaClave } from '../pin.js';

const router = Router();
const MINUTO = 60_000;

// Los PIN incorrectos que se permiten: [clave, máximo, ventana]. A los equipos desconocidos se les limita
// por dirección y, además, entre todos (por si prueban desde muchas direcciones a la vez).
const limites = (equipo, ip) =>
  equipo
    ? [[`equipo:${equipo}`, 10, 15 * MINUTO]]
    : [[`ip:${ip}`, 10, 15 * MINUTO], ['desconocidos', 30, 60 * MINUTO]];

// POST /api/auth/login  { pin, dispositivo?, pin_nuevo? }
// pin_nuevo: lo pide (cambiar_pin) cuando el administrador todavía entra con un PIN de 4 dígitos.
router.post('/login', async (req, res) => {
  const pin = String(req.body?.pin ?? '');
  if (!/^(\d{4}|\d{6})$/.test(pin)) throw httpError(400, 'El PIN debe tener 6 dígitos');

  const ip = ipDe(req);
  const equipo = dispositivoDe(req.body?.dispositivo);
  const cupos = limites(equipo, ip);
  if (!cupos.every((c) => gastar(...c))) throw httpError(429, 'Demasiados PIN incorrectos. Espera unos minutos y vuelve a intentar');

  const registrar = (usuarioId) =>
    query('INSERT INTO accesos (usuario_id, ip, navegador) VALUES ($1, $2, $3)', [usuarioId, ip, (req.get('user-agent') ?? '').slice(0, 200)]);

  // Primero por la huella (una sola comparación); si no, entre los que aún no tienen huella con esta clave
  const huella = huellaPin(pin);
  const buscar = async (donde, valor) => {
    const { rows } = await query(
      `SELECT id, nombre, rol, pin_hash, pin_version, ${SALON_HOY} AS salon_id FROM usuarios
       WHERE activo AND rol <> 'personal' AND (pin_version = 0) = $1 AND ${donde}`,
      [pin.length === 4, valor],
    );
    for (const r of rows) if (await bcrypt.compare(pin, r.pin_hash)) return r;
    return null;
  };
  let u = await buscar('pin_indice = $2', huella);
  if (!u) {
    u = await buscar("(pin_indice IS NULL OR pin_indice NOT LIKE $2 || ':%')", marcaClave());
    if (u) await query('UPDATE usuarios SET pin_indice = $2 WHERE id = $1', [u.id, huella]);
  }
  if (!u) {
    await registrar(null);
    throw httpError(401, 'PIN incorrecto');
  }
  for (const [clave] of cupos) devolver(clave);

  if (u.pin_version === 0) {
    if (u.rol !== 'admin') throw httpError(403, 'Los PIN ahora son de 6 dígitos: pídele uno nuevo al administrador');
    if (req.body?.pin_nuevo === undefined) {
      return res.status(403).json({ error: 'Crea tu PIN nuevo de 6 dígitos', cambiar_pin: true });
    }
    const hash = await cifrarPin(req.body.pin_nuevo, u.id);
    // pin_version = 0: si dos lo cambian al tiempo, solo vale el primero
    const { rowCount } = await query('UPDATE usuarios SET pin_hash = $2, pin_version = 1 WHERE id = $1 AND pin_version = 0', [u.id, hash]);
    if (!rowCount) throw httpError(401, 'PIN incorrecto');
    u.pin_version = 1;
  }

  await registrar(u.id);
  await query("DELETE FROM accesos WHERE creado_en < now() - interval '90 days'");
  res.json({
    token: tokenSesion(u),
    dispositivo: tokenDispositivo(equipo ?? randomUUID()),
    usuario: { id: u.id, nombre: u.nombre, rol: u.rol, salon_id: u.salon_id },
  });
});

// PUT /api/auth/salon  { salon_id } → el mesero elige dónde trabaja esta noche (solo el admin lo puede liberar)
router.put('/salon', auth(['mesero']), async (req, res) => {
  if (req.user.salon_id) throw httpError(400, 'Ya elegiste salón para esta noche: si te equivocaste, pídele al administrador que lo libere');
  const salon = await tx(async (db) => {
    const { rows } = await db.query('SELECT id, nombre FROM salones WHERE id = $1 AND activo AND NOT solo_caja', [req.body?.salon_id]);
    if (!rows[0]) throw httpError(400, 'Elige un salón');
    await db.query('SELECT pg_advisory_xact_lock(4242, $1)', [rows[0].id]); // dos meseros eligiendo el mismo salón a la vez
    // Un salón es de un solo mesero por noche
    const otro = (
      await db.query(`SELECT nombre FROM usuarios WHERE $1 = ANY(${salonesHoy()}) AND id <> $2 AND activo AND rol = 'mesero'`, [rows[0].id, req.user.id])
    ).rows[0];
    if (otro) throw httpError(400, `${rows[0].nombre} ya lo tiene ${otro.nombre} esta noche`);
    await db.query(`UPDATE usuarios SET salon_id = $2, salones_extra = '{}', salon_noche = ${nocheDe('now()')} WHERE id = $1`, [req.user.id, rows[0].id]);
    return rows[0];
  });
  res.json({ salon_id: salon.id, salon_nombre: salon.nombre });
});

export default router;
