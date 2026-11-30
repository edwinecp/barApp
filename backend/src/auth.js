import jwt from 'jsonwebtoken';

// Middleware: exige sesión válida y, opcionalmente, uno de los roles indicados
export function auth(roles) {
  return (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'No has iniciado sesión' });
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET);
    } catch {
      return res.status(401).json({ error: 'La sesión expiró, vuelve a ingresar' });
    }
    if (roles && !roles.includes(req.user.rol)) {
      return res.status(403).json({ error: 'No tienes permiso para esta acción' });
    }
    next();
  };
}
