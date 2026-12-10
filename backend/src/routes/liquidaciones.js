import { Router } from 'express';
import { NOCHE, nocheDe, query, tx } from '../db.js';
import { auth } from '../auth.js';
import { httpError } from '../errores.js';
import { pagoMesero } from '../liquidacion.js';
import { validarPago } from './configuracion.js';

const router = Router();
// El cajero liquida cada noche al cerrar; las anulaciones quedan con motivo y usuario
const liquidan = auth(['admin', 'cajero']);

function validarNoche(noche) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(noche ?? '')) throw httpError(400, 'Elige la noche');
  return noche;
}

// Estado de la noche y la nómina: meseros (sobre lo que vendió cada uno, más sus propinas), el cajero de esa noche
// (sobre toda la venta de la noche), y auxiliares de barra y personal por día (valor por día).
// Ventas = lo cobrado sin propinas (ya con descuentos).
async function cargarNoche(noche, db = { query }) {
  const turnos = (
    await db.query(`SELECT count(*) AS turnos, count(*) FILTER (WHERE t.cerrado_en IS NULL) AS abiertos FROM turnos t WHERE ${NOCHE} = $1`, [noche])
  ).rows[0];
  const meseros = (
    await db.query(
      `WITH c AS (
         SELECT c.mesero_id, p.monto - p.propina AS venta, p.propina, c.id AS cuenta_id
         FROM turnos t JOIN cuentas c ON c.turno_id = t.id JOIN pagos p ON p.cuenta_id = c.id
         WHERE ${NOCHE} = $1
       ),
       v AS (SELECT mesero_id, SUM(venta) AS ventas, SUM(propina) AS propinas, count(DISTINCT cuenta_id) AS cuentas FROM c GROUP BY mesero_id),
       cajeros AS (SELECT DISTINCT t.cajero_id FROM turnos t WHERE ${NOCHE} = $1)
       SELECT u.id, u.nombre, u.rol, u.cargo, u.pago_dia,
              CASE WHEN u.rol = 'cajero' THEN (SELECT COALESCE(SUM(venta), 0) FROM c) ELSE COALESCE(v.ventas, 0) END AS ventas,
              COALESCE(v.propinas, 0) AS propinas, COALESCE(v.cuentas, 0) AS cuentas, to_jsonb(l) AS liquidacion
       FROM usuarios u
       LEFT JOIN v ON v.mesero_id = u.id
       LEFT JOIN liquidaciones l ON l.usuario_id = u.id AND l.noche = $1 AND l.anulada_en IS NULL
       WHERE v.mesero_id IS NOT NULL OR l.id IS NOT NULL
          OR (u.activo AND u.rol IN ('mesero', 'bartender', 'personal'))
          OR (u.rol = 'cajero' AND u.id IN (SELECT cajero_id FROM cajeros))
       ORDER BY array_position(ARRAY['mesero', 'cajero', 'bartender', 'personal', 'admin'], u.rol), ventas DESC, u.nombre`,
      [noche],
    )
  ).rows;
  return { noche, ...turnos, meseros };
}

// GET /api/liquidaciones?noche=YYYY-MM-DD  (sin noche: la última en que se abrió la caja)
router.get('/', liquidan, async (req, res) => {
  const ultima = `SELECT COALESCE(max(${NOCHE}), ${nocheDe('now()')}) AS noche FROM turnos t`;
  res.json(await cargarNoche(req.query.noche ? validarNoche(req.query.noche) : (await query(ultima)).rows[0].noche));
});

// POST /api/liquidaciones  { noche, usuario_id, tipo: 'porcentaje'|'fijo', valor }
// Ventas y propinas las calcula el servidor y quedan congeladas.
router.post('/', liquidan, async (req, res) => {
  const { usuario_id, tipo } = req.body ?? {};
  const noche = validarNoche(req.body?.noche);
  const valor = validarPago(tipo, req.body?.valor);
  await tx(async (db) => {
    const n = await cargarNoche(noche, db);
    if (!n.turnos) throw httpError(400, 'Esa noche no se abrió la caja');
    if (n.abiertos) throw httpError(400, 'Cierra la caja antes de liquidar: todavía pueden entrar ventas');
    const m = n.meseros.find((x) => x.id === Number(usuario_id));
    if (!m) throw httpError(404, 'No está en la nómina de esa noche');
    await db.query(
      `INSERT INTO liquidaciones (noche, usuario_id, tipo, valor, ventas, propinas, pago, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [noche, m.id, tipo, valor, m.ventas, m.propinas, pagoMesero(tipo, valor, m.ventas), req.user.id],
    );
  }).catch((e) => {
    if (e.code === '23505') throw httpError(400, 'Ya está liquidado esa noche');
    throw e;
  });
  res.status(201).json(await cargarNoche(noche));
});

// POST /api/liquidaciones/:id/anular  { motivo } → se puede volver a liquidar
router.post('/:id/anular', liquidan, async (req, res) => {
  const motivo = req.body?.motivo?.trim();
  if (!motivo) throw httpError(400, 'Escribe el motivo');
  const { rows } = await query(
    `UPDATE liquidaciones SET anulada_en = now(), anulada_por = $2, anulada_motivo = $3
     WHERE id = $1 AND anulada_en IS NULL RETURNING noche`,
    [req.params.id, req.user.id, motivo],
  );
  if (!rows[0]) throw httpError(404, 'Esa liquidación no existe o ya está anulada');
  res.json(await cargarNoche(rows[0].noche));
});

export default router;
