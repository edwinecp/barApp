import { Router } from 'express';
import { query } from '../db.js';
import { precioCon, promosVigentes } from '../promos.js';

// Rutas sin sesión para el menú QR de los clientes. Solo lectura y solo lo que ve un cliente:
// nada de costos, stock ni productos ocultos.
const router = Router();

// GET /api/publico/carta?mesa=ID → { categorias: [...con productos activos], mesa: { nombre, salon } | null }
router.get('/carta', async (req, res) => {
  const [categorias, productos, promos] = await Promise.all([
    query('SELECT id, nombre FROM categorias ORDER BY orden, nombre'),
    query(`SELECT id, categoria_id, nombre, precio, (extract(epoch FROM foto_actualizada) * 1000)::bigint AS foto_v
           FROM productos WHERE activo ORDER BY nombre`),
    promosVigentes({ query }),
  ]);
  for (const p of productos.rows) {
    const { precio, promo } = precioCon(p, promos);
    if (promo) p.promo = { nombre: promo.nombre, precio, dos_por_uno: Boolean(promo.dos_por_uno) };
  }
  const mesaId = Number(req.query.mesa);
  const mesa = Number.isInteger(mesaId) && mesaId > 0
    ? (await query('SELECT m.nombre, s.nombre AS salon FROM mesas m JOIN salones s ON s.id = m.salon_id WHERE m.id = $1 AND m.activa', [mesaId])).rows[0] ?? null
    : null;
  res.set('Cache-Control', 'no-store');
  res.json({
    mesa,
    categorias: categorias.rows
      .map((c) => ({ ...c, productos: productos.rows.filter((p) => p.categoria_id === c.id) }))
      .filter((c) => c.productos.length),
  });
});

export default router;
