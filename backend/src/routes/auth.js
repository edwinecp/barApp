import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../db.js';
import { httpError } from '../errores.js';

const router = Router();

// POST /api/auth/login  { pin: "1234" }
router.post('/login', async (req, res) => {
  const pin = String(req.body?.pin ?? '');
  if (!/^\d{4}$/.test(pin)) throw httpError(400, 'El PIN debe tener 4 dígitos');

  const { rows } = await query('SELECT id, nombre, rol, pin_hash FROM usuarios WHERE activo');
  for (const u of rows) {
    if (await bcrypt.compare(pin, u.pin_hash)) {
      const usuario = { id: u.id, nombre: u.nombre, rol: u.rol };
      const token = jwt.sign(usuario, process.env.JWT_SECRET, { expiresIn: '14h' });
      return res.json({ token, usuario });
    }
  }
  throw httpError(401, 'PIN incorrecto');
});

export default router;
