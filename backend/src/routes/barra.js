import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../auth.js';
import { httpError, avisar } from '../errores.js';

const router = Router();

// Agrupa los ítems por cuenta para mostrarlos como tarjetas
function agrupar(filas) {
  const grupos = new Map();
  for (const f of filas) {
    if (!grupos.has(f.cuenta_id)) {
      grupos.set(f.cuenta_id, {
        cuenta_id: f.cuenta_id,
        destino: f.destino,
        salon: f.salon,
        mesero: f.mesero,
        desde: f.creado_en,
        items: [],
      });
    }
    grupos.get(f.cuenta_id).items.push({ id: f.id, producto: f.producto, cantidad: f.cantidad, nota: f.nota, pedido_por: f.creado_por });
  }
  return [...grupos.values()];
}

function idsValidos(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => !Number.isInteger(id))) {
    throw httpError(400, 'Lista de productos inválida');
  }
  return ids;
}

// GET /api/barra → pedidos pendientes y listos por entregar
router.get('/', auth(), async (req, res) => {
  const { rows } = await query(`
    SELECT pi.id, pi.cuenta_id, pi.creado_por, pi.cantidad, pi.nota, pi.estado, pi.creado_en,
           p.nombre AS producto,
           COALESCE(m.nombre, c.nombre_cliente) AS destino,
           s.nombre AS salon,
           u.nombre AS mesero
    FROM pedido_items pi
    JOIN productos p ON p.id = pi.producto_id
    JOIN cuentas c ON c.id = pi.cuenta_id
    JOIN salones s ON s.id = c.salon_id
    LEFT JOIN mesas m ON m.id = c.mesa_id
    LEFT JOIN usuarios u ON u.id = pi.creado_por
    WHERE pi.estado = 'pendiente'
       OR (pi.estado = 'listo' AND pi.creado_en > now() - interval '6 hours')
    ORDER BY pi.creado_en, pi.id`);

  // Caja también atiende la barra: ve aquí las mesas que pidieron la cuenta, sin que el mesero venga a avisar
  const cuentas = ['admin', 'cajero'].includes(req.user.rol)
    ? (
        await query(`
          SELECT c.id, COALESCE(m.nombre, pm.nombre) AS mesa, c.nombre_cliente, s.nombre AS salon,
                 u.nombre AS mesero, c.pedida_en
          FROM cuentas c
          JOIN salones s ON s.id = c.salon_id
          LEFT JOIN cuentas pc ON pc.id = c.cuenta_padre_id
          LEFT JOIN mesas m ON m.id = c.mesa_id
          LEFT JOIN mesas pm ON pm.id = pc.mesa_id
          LEFT JOIN usuarios u ON u.id = c.mesero_id
          WHERE c.estado = 'por_cobrar'
          ORDER BY COALESCE(c.pedida_en, c.abierta_en)`)
      ).rows
    : [];

  res.json({
    pendientes: agrupar(rows.filter((r) => r.estado === 'pendiente')),
    listos: agrupar(rows.filter((r) => r.estado === 'listo')),
    cuentas,
  });
});

// POST /api/barra/listo  { ids: [1, 2, 3] }
router.post('/listo', auth(['admin', 'cajero', 'bartender']), async (req, res) => {
  const ids = idsValidos(req.body?.ids);
  await query("UPDATE pedido_items SET estado = 'listo' WHERE id = ANY($1::int[]) AND estado = 'pendiente'", [ids]);
  avisar(req, 'barra:update');
  res.json({ ok: true });
});

// POST /api/barra/entregado  { ids: [1, 2, 3] }
router.post('/entregado', auth(), async (req, res) => {
  const ids = idsValidos(req.body?.ids);
  await query("UPDATE pedido_items SET estado = 'entregado' WHERE id = ANY($1::int[]) AND estado = 'listo'", [ids]);
  avisar(req, 'barra:update');
  res.json({ ok: true });
});

export default router;
