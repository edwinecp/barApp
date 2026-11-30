import jwt from 'jsonwebtoken';
import { query } from './db.js';

// Middleware: exige sesión válida y, opcionalmente, uno de los roles indicados
export function auth(roles) {
  return async (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'No has iniciado sesión' });
    let sesion;
    try {
      sesion = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ error: 'La sesión expiró, vuelve a ingresar' });
    }
    // Leer el usuario actual: si lo desactivaron o le cambiaron el rol, aplica de inmediato
    const { rows } = await query('SELECT id, nombre, rol FROM usuarios WHERE id = $1 AND activo', [sesion.id]);
    if (!rows[0]) return res.status(401).json({ error: 'Tu usuario está desactivado' });
    req.user = rows[0];
    if (roles && !roles.includes(req.user.rol)) {
      return res.status(403).json({ error: 'No tienes permiso para esta acción' });
    }
    next();
  };
}
