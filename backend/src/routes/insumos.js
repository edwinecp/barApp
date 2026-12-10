import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../auth.js';
import { httpError } from '../errores.js';

const router = Router();
const soloAdmin = auth(['admin']);
const UNIDADES = ['ml', 'unidad', 'g'];

// Número >= 0, o undefined si no vino
function cifra(valor, mensaje) {
  if (valor === undefined) return undefined;
  const n = Number(valor);
  if (valor === '' || valor === null || !Number.isFinite(n) || n < 0) throw httpError(400, mensaje);
  return n;
}

const nombreRepetido = (e) => {
  if (e.code === '23505') throw httpError(400, 'Ya existe un insumo con ese nombre');
  throw e;
};

// Stock propio de un producto directo (se edita desde la Carta, no como insumo suelto)
export const DE_PRODUCTO = `EXISTS (SELECT 1 FROM recetas r JOIN productos p ON p.id = r.producto_id
                                   WHERE r.insumo_id = i.id AND p.tipo = 'directo' AND NOT r.acompanante)`;

// GET /api/insumos → todos, con en cuántas recetas se usa cada uno y si es el stock de un producto
router.get('/', soloAdmin, async (req, res) => {
  const { rows } = await query(
    `SELECT i.*, (SELECT count(*) FROM recetas r WHERE r.insumo_id = i.id) AS en_recetas,
            ${DE_PRODUCTO} AS de_producto
     FROM insumos i ORDER BY i.nombre`,
  );
  res.json(rows);
});

// POST /api/insumos  { nombre, unidad, stock_minimo?, costo_unidad? }
// El stock empieza en 0: solo cambia con movimientos (compras, ventas, mermas, ajustes).
router.post('/', soloAdmin, async (req, res) => {
  const nombre = req.body?.nombre?.trim();
  const { unidad } = req.body ?? {};
  if (!nombre) throw httpError(400, 'Escribe el nombre del insumo');
  if (!UNIDADES.includes(unidad)) throw httpError(400, 'Elige la unidad: ml, unidad o g');
  const minimo = cifra(req.body?.stock_minimo ?? 0, 'El stock mínimo no es válido');
  const costo = cifra(req.body?.costo_unidad ?? 0, 'El costo no es válido');
  const { rows } = await query(
    'INSERT INTO insumos (nombre, unidad, stock_minimo, costo_unidad) VALUES ($1, $2, $3, $4) RETURNING *',
    [nombre, unidad, minimo, costo],
  ).catch(nombreRepetido);
  res.status(201).json(rows[0]);
});

// PATCH /api/insumos/:id  { nombre?, unidad?, stock_minimo?, costo_unidad? }  (el stock no se edita aquí)
router.patch('/:id', soloAdmin, async (req, res) => {
  const { unidad } = req.body ?? {};
  const propio = await query(`SELECT ${DE_PRODUCTO} AS si FROM insumos i WHERE i.id = $1`, [req.params.id]);
  if (propio.rows[0]?.si) throw httpError(400, 'Este es el stock de un producto: se edita desde la Carta');
  if (unidad !== undefined) {
    if (!UNIDADES.includes(unidad)) throw httpError(400, 'Elige la unidad: ml, unidad o g');
    // Cambiar la unidad de un insumo en uso cambiaría el sentido de las recetas y del stock
    const { rows } = await query(
      `SELECT unidad, EXISTS (SELECT 1 FROM recetas WHERE insumo_id = $1)
              OR EXISTS (SELECT 1 FROM movimientos_inv WHERE insumo_id = $1) AS en_uso
       FROM insumos WHERE id = $1`,
      [req.params.id],
    );
    if (rows[0]?.en_uso && rows[0].unidad !== unidad) {
      throw httpError(400, 'No se puede cambiar la unidad de un insumo que ya tiene recetas o movimientos');
    }
  }
  const { rows } = await query(
    `UPDATE insumos SET
       nombre = COALESCE($2, nombre),
       unidad = COALESCE($3, unidad),
       stock_minimo = COALESCE($4, stock_minimo),
       costo_unidad = COALESCE($5, costo_unidad)
     WHERE id = $1 RETURNING *`,
    [
      req.params.id,
      req.body?.nombre?.trim() || null,
      unidad ?? null,
      cifra(req.body?.stock_minimo, 'El stock mínimo no es válido') ?? null,
      cifra(req.body?.costo_unidad, 'El costo no es válido') ?? null,
    ],
  ).catch(nombreRepetido);
  if (!rows[0]) throw httpError(404, 'Insumo no encontrado');
  res.json(rows[0]);
});

export default router;
