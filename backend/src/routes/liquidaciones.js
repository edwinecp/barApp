import { Router } from 'express';
import { NOCHE, nocheDe, query, tx } from '../db.js';
import { auth } from '../auth.js';
import { httpError } from '../errores.js';
import { pagoMesero, partirPropina, turnoDeNoche } from '../liquidacion.js';
import { leerConfiguracion, validarPago } from './configuracion.js';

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
  const cfg = await leerConfiguracion(db);
  const meseros = (
    await db.query(
      `WITH c AS (
         SELECT c.mesero_id, p.monto - p.propina AS venta, CASE WHEN s.solo_caja THEN 0 ELSE p.propina END AS propina, c.id AS cuenta_id, s.solo_caja
         FROM turnos t JOIN cuentas c ON c.turno_id = t.id JOIN pagos p ON p.cuenta_id = c.id
         JOIN salones s ON s.id = c.salon_id  -- la propina de mostrador va al fondo, no a quien cobró
         WHERE ${NOCHE} = $1
       ),
       v AS (SELECT mesero_id, SUM(venta) AS ventas, SUM(propina) AS propinas, count(DISTINCT cuenta_id) AS cuentas FROM c GROUP BY mesero_id),
       cajeros AS (SELECT DISTINCT t.cajero_id FROM turnos t WHERE ${NOCHE} = $1)
       SELECT u.id, u.nombre, u.rol, u.cargo, u.pago_dia,
              CASE WHEN u.rol = 'cajero' THEN (SELECT COALESCE(SUM(venta), 0) FROM c) ELSE COALESCE(v.ventas, 0) END AS ventas,
              COALESCE(v.propinas, 0) AS propinas, COALESCE(v.cuentas, 0) AS cuentas, to_jsonb(l) AS liquidacion,
              -- venta de barra (Mostrador, sin mesero): su % es para quien diga la configuración
              CASE WHEN u.id = $2 THEN (SELECT COALESCE(SUM(venta), 0) FROM c WHERE solo_caja) ELSE 0 END AS barra_ventas,
              u.id IN (SELECT cajero_id FROM cajeros) AS abrio_caja
       FROM usuarios u
       LEFT JOIN v ON v.mesero_id = u.id
       LEFT JOIN liquidaciones l ON l.usuario_id = u.id AND l.noche = $1 AND l.anulada_en IS NULL
       WHERE v.mesero_id IS NOT NULL OR l.id IS NOT NULL
          OR (u.activo AND u.rol IN ('mesero', 'bartender', 'personal'))
          OR (u.rol = 'cajero' AND u.id IN (SELECT cajero_id FROM cajeros))
          OR (u.id = $2 AND EXISTS (SELECT 1 FROM c WHERE solo_caja))
       ORDER BY array_position(ARRAY['mesero', 'cajero', 'bartender', 'personal', 'admin'], u.rol), ventas DESC, u.nombre`,
      [noche, cfg.barra_usuario_id],
    )
  ).rows.map((m) => ({ ...m, barra_pago: pagoMesero('porcentaje', cfg.barra_pct, m.barra_ventas) }));
  // Pagos a quien no tiene usuario en la app (aseo, portería, DJ…): nombre y valor que anota el cajero
  const otros = (
    await db.query('SELECT * FROM liquidaciones WHERE noche = $1 AND usuario_id IS NULL AND anulada_en IS NULL ORDER BY id', [noche])
  ).rows;
  // Ventas de la noche (todos los turnos): lo cobrado, cuánto fue propina y por medio de pago
  const metodos = (
    await db.query(
      `SELECT p.metodo, SUM(p.monto) AS monto, SUM(p.propina) AS propina, count(DISTINCT p.cuenta_id) AS cuentas
       FROM turnos t JOIN cuentas c ON c.turno_id = t.id JOIN pagos p ON p.cuenta_id = c.id
       WHERE ${NOCHE} = $1 GROUP BY p.metodo ORDER BY monto DESC`,
      [noche],
    )
  ).rows;
  return { noche, ...turnos, meseros, otros, metodos, barra_pct: cfg.barra_pct, turno: turnoDeNoche(noche, cfg) };
}

// Nombre escrito a mano (personas sin usuario): sin espacios de más y no vacío
function leerNombre(nombre) {
  const n = String(nombre ?? '').trim().replace(/\s+/g, ' ');
  if (!n) throw httpError(400, 'Escribe el nombre');
  if (n.length > 60) throw httpError(400, 'El nombre es muy largo');
  return n;
}

// GET /api/liquidaciones?noche=YYYY-MM-DD  (sin noche: la última en que se abrió la caja)
router.get('/', liquidan, async (req, res) => {
  const ultima = `SELECT COALESCE(max(${NOCHE}), ${nocheDe('now()')}) AS noche FROM turnos t`;
  res.json(await cargarNoche(req.query.noche ? validarNoche(req.query.noche) : (await query(ultima)).rows[0].noche));
});

// POST /api/liquidaciones  { noche, usuario_id, tipo: 'porcentaje'|'fijo', valor, turno? }  turno: solo meseros, se suma al pago
// Ventas y propinas las calcula el servidor y quedan congeladas.
router.post('/', liquidan, async (req, res) => {
  const { usuario_id, tipo } = req.body ?? {};
  const noche = validarNoche(req.body?.noche);
  const valor = validarPago(tipo, req.body?.valor);
  const turno = req.body?.turno === undefined || req.body.turno === '' ? 0 : validarPago('fijo', req.body.turno);
  await tx(async (db) => {
    const n = await cargarNoche(noche, db);
    if (!n.turnos) throw httpError(400, 'Esa noche no se abrió la caja');
    if (n.abiertos) throw httpError(400, 'Cierra la caja antes de liquidar: todavía pueden entrar ventas');
    const m = n.meseros.find((x) => x.id === Number(usuario_id));
    if (!m) throw httpError(404, 'No está en la nómina de esa noche');
    if (turno && m.rol !== 'mesero') throw httpError(400, 'El turno es solo para meseros');
    const propina = partirPropina(m.propinas, (await leerConfiguracion(db)).fondo_pct);
    await db.query(
      `INSERT INTO liquidaciones (noche, usuario_id, tipo, valor, ventas, propinas, fondo, pago, barra_ventas, barra_pago, turno, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [noche, m.id, tipo, valor, m.ventas, propina.mesero, propina.fondo, pagoMesero(tipo, valor, m.ventas) + m.barra_pago + turno,
        m.barra_ventas, m.barra_pago, turno, req.user.id],
    );
  }).catch((e) => {
    if (e.code === '23505') throw httpError(400, 'Ya está liquidado esa noche');
    throw e;
  });
  res.status(201).json(await cargarNoche(noche));
});

// POST /api/liquidaciones/otro  { noche, nombre, valor } → pago de la noche a alguien sin usuario en la app
router.post('/otro', liquidan, async (req, res) => {
  const noche = validarNoche(req.body?.noche);
  const nombre = leerNombre(req.body?.nombre);
  const valor = validarPago('fijo', req.body?.valor);
  if (!(valor > 0)) throw httpError(400, 'Escribe cuánto se le paga');
  await tx(async (db) => {
    const n = await cargarNoche(noche, db);
    if (!n.turnos) throw httpError(400, 'Esa noche no se abrió la caja');
    if (n.abiertos) throw httpError(400, 'Cierra la caja antes de liquidar: todavía pueden entrar ventas');
    await db.query(
      `INSERT INTO liquidaciones (noche, nombre, tipo, valor, ventas, propinas, fondo, pago, creado_por)
       VALUES ($1, $2, 'fijo', $3, 0, 0, 0, $3, $4)`,
      [noche, nombre, valor, req.user.id],
    );
  });
  res.status(201).json(await cargarNoche(noche));
});

// Gastos del negocio: plata que sale en cualquier momento (préstamos, 4x1000, compras…), aunque la caja esté abierta
// o ese día no se haya abierto. Va a la noche de la fecha del gasto, así entra en su neto. creado_en = fecha y hora del registro.
const GASTOS = `SELECT l.id, l.noche, l.nombre, l.motivo, l.pago, l.creado_en, u.nombre AS registro
                FROM liquidaciones l LEFT JOIN usuarios u ON u.id = l.creado_por
                WHERE l.motivo IS NOT NULL AND l.anulada_en IS NULL ORDER BY l.creado_en DESC LIMIT 30`;

// GET /api/liquidaciones/gastos → los últimos 30
router.get('/gastos', liquidan, async (req, res) => {
  res.json((await query(GASTOS)).rows);
});

// POST /api/liquidaciones/gasto  { fecha: YYYY-MM-DD, nombre: a quién, motivo, valor }
router.post('/gasto', liquidan, async (req, res) => {
  const fecha = validarNoche(req.body?.fecha);
  const nombre = leerNombre(req.body?.nombre);
  const motivo = String(req.body?.motivo ?? '').trim();
  if (!motivo) throw httpError(400, 'Escribe el motivo del gasto');
  if (motivo.length > 200) throw httpError(400, 'El motivo es muy largo');
  const valor = validarPago('fijo', req.body?.valor);
  if (!(valor > 0)) throw httpError(400, 'Escribe el valor del gasto');
  const { hoy } = (await query(`SELECT ${nocheDe('now()')}::text AS hoy`)).rows[0];
  if (fecha > hoy) throw httpError(400, 'La fecha del gasto no puede ser futura');
  await query(
    `INSERT INTO liquidaciones (noche, nombre, motivo, tipo, valor, ventas, propinas, fondo, pago, creado_por)
     VALUES ($1, $2, $3, 'fijo', $4, 0, 0, 0, $4, $5)`,
    [fecha, nombre, motivo, valor, req.user.id],
  );
  res.status(201).json((await query(GASTOS)).rows);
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

// Fondo de propinas del personal: entra lo retenido en cada liquidación vigente y sale lo repartido
// La propina de mostrador entra completa al fondo apenas se cobra
const MOSTRADOR = `(SELECT COALESCE(SUM(p.propina), 0) FROM pagos p JOIN cuentas c ON c.id = p.cuenta_id JOIN salones s ON s.id = c.salon_id WHERE s.solo_caja)`;
const ENTRADO = `(SELECT COALESCE(SUM(fondo), 0) FROM liquidaciones WHERE anulada_en IS NULL) + ${MOSTRADOR}`;
const SALDO = `SELECT ${ENTRADO}
                    - (SELECT COALESCE(SUM(monto), 0) FROM fondo_repartos WHERE anulado_en IS NULL) AS saldo`;

async function cargarFondo(db = { query }) {
  const { saldo } = (await db.query(SALDO)).rows[0];
  const entrado = (await db.query(`SELECT ${ENTRADO} AS total`)).rows[0].total;
  const repartos = (
    await db.query(
      `SELECT f.id, f.monto, f.nota, f.creado_en, f.anulado_en, f.anulado_motivo, COALESCE(u.nombre, f.nombre) AS nombre, u.cargo, u.rol
       FROM fondo_repartos f LEFT JOIN usuarios u ON u.id = f.usuario_id
       ORDER BY f.id DESC LIMIT 30`,
    )
  ).rows;
  // Lo que entró al fondo cada noche (las últimas), para saber de qué noche es la plata
  const noches = (
    await db.query(
      `SELECT noche, SUM(fondo) AS fondo FROM (
         SELECT noche, fondo FROM liquidaciones WHERE anulada_en IS NULL AND fondo > 0
         UNION ALL
         SELECT ${nocheDe('p.creado_en')}, p.propina FROM pagos p JOIN cuentas c ON c.id = p.cuenta_id
           JOIN salones s ON s.id = c.salon_id WHERE s.solo_caja AND p.propina > 0
       ) x GROUP BY noche ORDER BY noche DESC LIMIT 7`,
    )
  ).rows;
  return { saldo, entrado, repartos, noches };
}

// GET /api/liquidaciones/fondo → saldo del fondo y últimos repartos
router.get('/fondo', liquidan, async (req, res) => {
  res.json(await cargarFondo());
});

// POST /api/liquidaciones/fondo  { usuario_id, monto, nota } → saca plata del fondo para una persona
router.post('/fondo', liquidan, async (req, res) => {
  const monto = Math.round(Number(req.body?.monto ?? NaN));
  if (!(monto > 0)) throw httpError(400, 'Escribe cuánto se le da');
  await tx(async (db) => {
    await db.query('LOCK TABLE fondo_repartos IN EXCLUSIVE MODE'); // dos repartos a la vez no pueden pasarse del saldo
    const u = (await db.query('SELECT id FROM usuarios WHERE id = $1 AND activo', [req.body?.usuario_id])).rows[0];
    if (!u) throw httpError(400, 'Elige a quién se le da');
    const { saldo } = (await db.query(SALDO)).rows[0];
    if (monto > saldo) throw httpError(400, `En el fondo solo hay ${Math.round(saldo)}`);
    await db.query('INSERT INTO fondo_repartos (usuario_id, monto, nota, creado_por) VALUES ($1, $2, $3, $4)', [
      u.id,
      monto,
      req.body?.nota?.trim() || null,
      req.user.id,
    ]);
  });
  res.status(201).json(await cargarFondo());
});

// POST /api/liquidaciones/fondo/repartir  { nombres: ['Ana', 'Luis'], monto } → el monto en partes iguales
// (en pesos enteros; los pesos que no alcanzan a repartirse quedan en el fondo)
router.post('/fondo/repartir', liquidan, async (req, res) => {
  const nombres = Array.isArray(req.body?.nombres) ? req.body.nombres.map(leerNombre) : [];
  if (!nombres.length) throw httpError(400, 'Escribe a quiénes se les reparte');
  if (nombres.length > 30) throw httpError(400, 'Son demasiadas personas');
  const monto = Math.round(Number(req.body?.monto ?? NaN));
  const cada = Math.floor(monto / nombres.length);
  if (!(cada > 0)) throw httpError(400, 'Escribe cuánto se reparte');
  await tx(async (db) => {
    await db.query('LOCK TABLE fondo_repartos IN EXCLUSIVE MODE');
    const { saldo } = (await db.query(SALDO)).rows[0];
    if (cada * nombres.length > saldo) throw httpError(400, `En el fondo solo hay ${Math.round(saldo)}`);
    const nota = `Partes iguales entre ${nombres.length}`;
    for (const nombre of nombres) {
      await db.query('INSERT INTO fondo_repartos (nombre, monto, nota, creado_por) VALUES ($1, $2, $3, $4)', [nombre, cada, nota, req.user.id]);
    }
  });
  res.status(201).json(await cargarFondo());
});

// POST /api/liquidaciones/fondo/:id/anular  { motivo } → la plata vuelve al fondo
router.post('/fondo/:id/anular', liquidan, async (req, res) => {
  const motivo = req.body?.motivo?.trim();
  if (!motivo) throw httpError(400, 'Escribe el motivo');
  const { rowCount } = await query(
    'UPDATE fondo_repartos SET anulado_en = now(), anulado_por = $2, anulado_motivo = $3 WHERE id = $1 AND anulado_en IS NULL',
    [req.params.id, req.user.id, motivo],
  );
  if (!rowCount) throw httpError(404, 'Ese reparto no existe o ya está anulado');
  res.json(await cargarFondo());
});

export default router;
