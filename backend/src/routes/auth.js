import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { dispositivoDe, tokenDispositivo, tokenSesion } from '../auth.js';
import { query } from '../db.js';
import { httpError } from '../errores.js';
import { devolver, gastar, ipDe } from '../limite.js';
import { cifrarPin } from '../pin.js';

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

  const { rows } = await query("SELECT id, nombre, rol, pin_hash, pin_version FROM usuarios WHERE activo AND rol <> 'personal' AND (pin_version = 0) = $1", [
    pin.length === 4,
  ]);
  let u;
  for (const r of rows) {
    if (await bcrypt.compare(pin, r.pin_hash)) {
      u = r;
      break;
    }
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
    usuario: { id: u.id, nombre: u.nombre, rol: u.rol },
  });
});

export default router;
