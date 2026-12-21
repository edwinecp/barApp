import { Router } from 'express';
import { query, tx } from '../db.js';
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
    grupos.get(f.cuenta_id).items.push({ id: f.id, producto: f.producto, cantidad: f.cantidad, nota: f.nota, pedido_por: f.creado_por, acompanantes: f.acompanantes ?? [] });
  }
  return [...grupos.values()];
}

function idsValidos(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.some((id) => !Number.isInteger(id))) {
    throw httpError(400, 'Lista de productos inválida');
  }
  return ids;
}

// Categorías en que un insumo se vende tal cual (Gatorade → Sin alcohol): el acompañante se cambia por otro de ellas
const categoriasDe = (insumo) => `(SELECT p.categoria_id FROM recetas r JOIN productos p ON p.id = r.producto_id
  WHERE r.insumo_id = ${insumo} AND NOT r.acompanante AND p.tipo = 'directo')`;

// GET /api/barra → pedidos pendientes y listos por entregar
router.get('/', auth(), async (req, res) => {
  const { rows } = await query(`
    SELECT pi.id, pi.cuenta_id, pi.creado_por, pi.cantidad, pi.nota, pi.estado, pi.creado_en,
           p.nombre AS producto,
           COALESCE(m.nombre, c.nombre_cliente) AS destino,
           s.nombre AS salon,
           u.nombre AS mesero,
           -- Lo que de verdad salió con la botella (ya con los cambios): lo vendido que no es la base de la receta
           (SELECT json_agg(json_build_object('insumo_id', a.insumo_id, 'nombre', i.nombre, 'cantidad', a.total,
                                        'categorias', (SELECT json_agg(x.categoria_id) FROM ${categoriasDe('a.insumo_id')} x)) ORDER BY i.nombre)
              FROM (SELECT insumo_id, -SUM(cantidad) AS total FROM movimientos_inv
                     WHERE tipo = 'venta' AND referencia_id = pi.id GROUP BY insumo_id) a
              JOIN insumos i ON i.id = a.insumo_id
             WHERE a.total > 0 AND pi.estado = 'pendiente'
               AND NOT EXISTS (SELECT 1 FROM recetas r WHERE r.producto_id = pi.producto_id
                                AND r.insumo_id = a.insumo_id AND NOT r.acompanante)) AS acompanantes
    FROM pedido_items pi
    JOIN productos p ON p.id = pi.producto_id
    JOIN cuentas c ON c.id = pi.cuenta_id
    JOIN salones s ON s.id = c.salon_id
    LEFT JOIN mesas m ON m.id = c.mesa_id
    LEFT JOIN usuarios u ON u.id = pi.creado_por
    WHERE pi.estado = 'pendiente'
       OR (pi.estado = 'listo' AND pi.creado_en > now() - interval '6 hours')
    ORDER BY pi.creado_en, pi.id`);

  // Caja y el auxiliar de barra ven aquí las mesas que pidieron la cuenta, sin que el mesero venga a avisar
  const cuentas = ['admin', 'cajero', 'bartender'].includes(req.user.rol)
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
    // Por qué se puede cambiar un acompañante: lo que se vende por unidad, con su categoría
    opciones: (
      await query(`SELECT DISTINCT i.id, i.nombre, p.categoria_id FROM insumos i
                   JOIN recetas r ON r.insumo_id = i.id AND NOT r.acompanante
                   JOIN productos p ON p.id = r.producto_id AND p.tipo = 'directo'
                   WHERE i.unidad = 'unidad' ORDER BY i.nombre`)
    ).rows,
  });
});

// POST /api/barra/listo  { ids: [1, 2, 3] }
router.post('/listo', auth(['admin', 'cajero', 'bartender']), async (req, res) => {
  const ids = idsValidos(req.body?.ids);
  await query("UPDATE pedido_items SET estado = 'listo' WHERE id = ANY($1::int[]) AND estado = 'pendiente'", [ids]);
  avisar(req, 'barra:update');
  res.json({ ok: true });
});

// POST /api/barra/items/:id/acompanante  { de, a }
// Cambia el acompañante de esta botella (ej. Gatorade → Agua) sin tocar la configuración del producto.
// Se registra como venta ligada al ítem, así una anulación posterior devuelve lo que de verdad salió.
router.post('/items/:id/acompanante', auth(['admin', 'cajero', 'bartender']), async (req, res) => {
  const de = Number(req.body?.de);
  const a = Number(req.body?.a);
  if (!Number.isInteger(de) || !Number.isInteger(a) || de === a) throw httpError(400, 'Elige por cuál acompañante cambiarlo');
  await tx(async (db) => {
    const item = await db.query("SELECT id, producto_id, estado FROM pedido_items WHERE id = $1 FOR UPDATE", [req.params.id]);
    if (!item.rows[0]) throw httpError(404, 'Ese pedido no existe');
    if (item.rows[0].estado !== 'pendiente') throw httpError(400, 'Ese pedido ya salió de la barra');
    const base = await db.query('SELECT 1 FROM recetas WHERE producto_id = $1 AND insumo_id = ANY($2::int[]) AND NOT acompanante', [
      item.rows[0].producto_id,
      [de, a],
    ]);
    if (base.rows.length) throw httpError(400, 'Solo se pueden cambiar los acompañantes, no la botella');
    const op = await db.query(
      `SELECT 1 FROM insumos WHERE id = $1 AND unidad = 'unidad' AND EXISTS (${categoriasDe('$1')} INTERSECT ${categoriasDe('$2')})`,
      [a, de],
    );
    if (!op.rows[0]) throw httpError(400, 'Solo se puede cambiar por algo del mismo tipo (ej. Gatorade por Agua)');
    const { rows } = await db.query(
      "SELECT -COALESCE(SUM(cantidad), 0) AS total FROM movimientos_inv WHERE tipo = 'venta' AND referencia_id = $1 AND insumo_id = $2",
      [item.rows[0].id, de],
    );
    const total = rows[0].total;
    if (!(total > 0)) throw httpError(400, 'Esa botella no lleva ese acompañante');
    const motivo = 'Cambio de acompañante en barra';
    for (const [insumo, cant] of [[de, total], [a, -total]]) {
      await db.query(
        `INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, referencia_id, usuario_id, motivo) VALUES ($1, 'venta', $2, $3, $4, $5)`,
        [insumo, cant, item.rows[0].id, req.user.id, motivo],
      );
      await db.query('UPDATE insumos SET stock_actual = stock_actual + $2 WHERE id = $1', [insumo, cant]);
    }
  });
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
