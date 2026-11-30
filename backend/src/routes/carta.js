import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../auth.js';

const router = Router();

// GET /api/carta → categorías con sus productos activos
router.get('/', auth(), async (req, res) => {
  const categorias = (await query('SELECT id, nombre FROM categorias ORDER BY orden, nombre')).rows;
  const productos = (
    await query('SELECT id, categoria_id, nombre, precio FROM productos WHERE activo ORDER BY nombre')
  ).rows;
  res.json(
    categorias.map((c) => ({ ...c, productos: productos.filter((p) => p.categoria_id === c.id) })),
  );
});

export default router;
