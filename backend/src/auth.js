import jwt from 'jsonwebtoken';
import { nocheDe, query } from './db.js';
import { httpError } from './errores.js';

const firmar = (datos, expiresIn) => jwt.sign(datos, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn });
const leer = (token) => jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });

export const tokenSesion = (u) => firmar({ id: u.id, v: u.pin_version }, '14h');

// Marca un celular o PC donde ya entró alguien del bar: tiene su propio límite de PIN incorrectos,
// así un extraño probando claves no bloquea a los equipos del bar.
export const tokenDispositivo = (id) => firmar({ dispositivo: id }, '180d');
export function dispositivoDe(token) {
  try {
    return leer(token).dispositivo ?? null;
  } catch {
    return null;
  }
}

// El usuario de una sesión, leído de la base: si lo desactivaron, le cambiaron el rol o el PIN, aplica de inmediato
// El salón del mesero vale solo la noche en que lo eligió
export const SALON_HOY = `CASE WHEN salon_noche = ${nocheDe('now()')} THEN salon_id END`;
// Todos los salones del mesero esta noche: el suyo y los que caja le sumó. u = alias de la tabla ('u.')
export const salonesHoy = (u = '') =>
  `CASE WHEN ${u}salon_noche = ${nocheDe('now()')} THEN array_prepend(${u}salon_id, ${u}salones_extra) ELSE '{}'::int[] END`;

export async function usuarioDe(token) {
  if (!token) throw httpError(401, 'No has iniciado sesión');
  let sesion;
  try {
    sesion = leer(token);
  } catch {
    throw httpError(401, 'La sesión expiró, vuelve a ingresar');
  }
  const { rows } = await query(`SELECT id, nombre, rol, ${SALON_HOY} AS salon_id, ${salonesHoy()} AS salones FROM usuarios WHERE id = $1 AND pin_version = $2 AND activo AND rol <> 'personal'`, [
    sesion.id ?? null,
    sesion.v ?? null,
  ]);
  if (!rows[0]) throw httpError(401, 'Tu sesión se cerró, vuelve a ingresar');
  return rows[0];
}

// El auxiliar de barra puede todo lo del cajero (menos anular productos: lo bloquea esa ruta)
export const tieneRol = (rol, roles) => roles.includes(rol) || (rol === 'bartender' && roles.includes('cajero'));

// Middleware: exige sesión válida y, opcionalmente, uno de los roles indicados
export function auth(roles) {
  return async (req, res, next) => {
    const header = req.headers.authorization || '';
    req.user = await usuarioDe(header.startsWith('Bearer ') ? header.slice(7) : null);
    if (roles && !tieneRol(req.user.rol, roles)) throw httpError(403, 'No tienes permiso para esta acción');
    next();
  };
}
