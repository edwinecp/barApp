import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../auth.js';
import { httpError, avisar } from '../errores.js';
import { promosVigentes } from '../promos.js';

const router = Router();
const soloAdmin = auth(['admin']);
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

// Valida y normaliza el cuerpo de una promoción (en PATCH, solo lo que venga)
function leer(body, parcial) {
  const p = {};
  if (!parcial || body.nombre !== undefined) {
    p.nombre = body.nombre?.trim();
    if (!p.nombre) throw httpError(400, 'Escribe el nombre de la promoción');
  }
  if (!parcial || body.producto_id !== undefined || body.categoria_id !== undefined) {
    p.producto_id = body.producto_id || null;
    p.categoria_id = body.categoria_id || null;
    if (!p.producto_id === !p.categoria_id) throw httpError(400, 'Elige un producto o una categoría');
  }
  if (!parcial || body.precio_promo !== undefined || body.porcentaje !== undefined || body.dos_por_uno !== undefined) {
    const precio = body.precio_promo === '' || body.precio_promo == null ? null : Number(body.precio_promo);
    const pct = body.porcentaje === '' || body.porcentaje == null ? null : Number(body.porcentaje);
    const dos = body.dos_por_uno === true;
    if ((precio !== null) + (pct !== null) + dos !== 1) throw httpError(400, 'Elige un tipo: precio especial, % de descuento o 2x1');
    if (precio !== null && !(precio >= 0)) throw httpError(400, 'El precio especial no es válido');
    if (pct !== null && !(pct > 0 && pct <= 100)) throw httpError(400, 'El porcentaje debe estar entre 1 y 100');
    p.precio_promo = precio;
    p.porcentaje = pct;
    p.dos_por_uno = dos;
  }
  if (!parcial || body.dias !== undefined) {
    const dias = Array.isArray(body.dias) ? [...new Set(body.dias.map(Number))] : [];
    if (!dias.length || dias.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw httpError(400, 'Elige al menos un día');
    p.dias = dias.sort();
  }
  for (const k of ['hora_inicio', 'hora_fin']) {
    if (!parcial || body[k] !== undefined) {
      if (!HORA.test(body[k] ?? '')) throw httpError(400, 'Escribe las horas como 18:00');
      p[k] = body[k];
    }
  }
  if (p.hora_inicio && p.hora_inicio === p.hora_fin) throw httpError(400, 'La hora de inicio y la de fin son iguales');
  if (body.activa !== undefined) p.activa = Boolean(body.activa);
  return p;
}

const sinObjetivo = (e) => {
  if (e.code === '23503') throw httpError(400, 'El producto o la categoría no existe');
  if (e.code === '23514') throw httpError(400, 'Elige un producto o una categoría, y un precio o un porcentaje');
  throw e;
};

// GET /api/promociones → todas, con su objetivo y si valen ahora mismo
router.get('/', soloAdmin, async (req, res) => {
  const { rows } = await query(
    `SELECT pr.*, to_char(pr.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(pr.hora_fin, 'HH24:MI') AS hora_fin,
            p.nombre AS producto, c.nombre AS categoria
     FROM promociones pr LEFT JOIN productos p ON p.id = pr.producto_id LEFT JOIN categorias c ON c.id = pr.categoria_id
     ORDER BY pr.activa DESC, pr.nombre`,
  );
  const ahora = new Set((await promosVigentes({ query })).map((p) => p.id));
  res.json(rows.map((r) => ({ ...r, vigente: ahora.has(r.id) })));
});

// POST /api/promociones
router.post('/', soloAdmin, async (req, res) => {
  const p = leer(req.body ?? {}, false);
  const { rows } = await query(
    `INSERT INTO promociones (nombre, producto_id, categoria_id, precio_promo, porcentaje, dos_por_uno, dias, hora_inicio, hora_fin)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [p.nombre, p.producto_id, p.categoria_id, p.precio_promo, p.porcentaje, p.dos_por_uno, p.dias, p.hora_inicio, p.hora_fin],
  ).catch(sinObjetivo);
  avisar(req, 'carta:update');
  res.status(201).json(rows[0]);
});

// PATCH /api/promociones/:id  (las promos no se borran: se desactivan)
router.patch('/:id', soloAdmin, async (req, res) => {
  const p = leer(req.body ?? {}, true);
  const campos = Object.keys(p);
  if (!campos.length) throw httpError(400, 'No hay cambios');
  const { rowCount } = await query(
    `UPDATE promociones SET ${campos.map((c, i) => `${c} = $${i + 2}`).join(', ')} WHERE id = $1`,
    [req.params.id, ...campos.map((c) => p[c])],
  ).catch(sinObjetivo);
  if (!rowCount) throw httpError(404, 'Promoción no encontrada');
  avisar(req, 'carta:update');
  res.json({ ok: true });
});

export default router;
