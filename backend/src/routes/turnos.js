import { Router } from 'express';
import { NOCHE, nocheDe, query, tx } from '../db.js';
import { auth } from '../auth.js';
import { httpError, avisar } from '../errores.js';
import { baseQueSeQueda } from '../liquidacion.js';
import { leerConfiguracion } from './configuracion.js';

const router = Router();
const caja = auth(['admin', 'cajero']);
const METODOS = ['efectivo', 'tarjeta', 'nequi', 'daviplata', 'transferencia'];

const ACTUAL = `SELECT t.id, t.abierto_en, t.base_inicial, u.nombre AS cajero
                FROM turnos t LEFT JOIN usuarios u ON u.id = t.cajero_id
                WHERE t.cerrado_en IS NULL`;

// Ventas del turno por medio de pago. Esperado en caja: efectivo = base + lo cobrado en efectivo (con propinas).
async function resumen(db, turno) {
  const porMetodo = (
    await db.query(
      `SELECT p.metodo, SUM(p.monto) AS cobrado, SUM(p.propina) AS propinas, count(*) AS pagos
       FROM pagos p JOIN cuentas c ON c.id = p.cuenta_id
       WHERE c.turno_id = $1 GROUP BY p.metodo`,
      [turno.id],
    )
  ).rows;
  const cuentas = (
    await db.query(
      `SELECT count(*) FILTER (WHERE estado = 'pagada') AS pagadas,
              count(*) FILTER (WHERE estado IN ('abierta', 'por_cobrar')) AS abiertas
       FROM cuentas WHERE turno_id = $1`,
      [turno.id],
    )
  ).rows[0];
  const metodos = METODOS.map((metodo) => {
    const m = porMetodo.find((x) => x.metodo === metodo) ?? { cobrado: 0, propinas: 0, pagos: 0 };
    const esperado = m.cobrado + (metodo === 'efectivo' ? turno.base_inicial : 0);
    return { metodo, cobrado: m.cobrado, propinas: m.propinas, pagos: m.pagos, esperado };
  });
  const cobrado = metodos.reduce((s, m) => s + m.cobrado, 0);
  const propinas = metodos.reduce((s, m) => s + m.propinas, 0);
  return { ...turno, ...cuentas, metodos, cobrado, propinas, ventas: cobrado - propinas };
}

// GET /api/turnos/actual → turno abierto o null (cualquier usuario: la pantalla de mesas avisa si la caja está cerrada)
router.get('/actual', auth(), async (req, res) => {
  res.json((await query(ACTUAL)).rows[0] ?? null);
});

// GET /api/turnos/mis-propinas → lo que lleva de propina quien consulta: la noche del turno abierto, o la de hoy
router.get('/mis-propinas', auth(['admin', 'cajero', 'mesero']), async (req, res) => {
  const { rows } = await query(
    `SELECT c.id, COALESCE('Mesa ' || m.nombre, c.nombre_cliente) AS destino, c.cerrada_en,
            SUM(p.monto - p.propina) AS consumo, SUM(p.propina) AS propina
     FROM turnos t
     JOIN cuentas c ON c.turno_id = t.id
     JOIN pagos p ON p.cuenta_id = c.id
     LEFT JOIN mesas m ON m.id = c.mesa_id
     WHERE c.mesero_id = $1
       AND ${NOCHE} = COALESCE((SELECT ${NOCHE} FROM turnos t WHERE t.cerrado_en IS NULL), ${nocheDe('now()')})
     GROUP BY c.id, m.nombre ORDER BY c.cerrada_en DESC`,
    [req.user.id],
  );
  res.json({ total: rows.reduce((s, c) => s + c.propina, 0), cuentas: rows });
});

// POST /api/turnos/abrir  { base_inicial }
// Con base fija configurada, la cajera siempre abre con esa; el admin puede abrir con otra.
router.post('/abrir', caja, async (req, res) => {
  const { base_fija } = await leerConfiguracion();
  const valor = base_fija !== null && req.user.rol !== 'admin' ? base_fija : req.body?.base_inicial;
  const base = Number(valor ?? NaN);
  if (valor === '' || !Number.isFinite(base) || base < 0) {
    throw httpError(400, 'Escribe la base de caja (puede ser 0)');
  }
  await query('INSERT INTO turnos (cajero_id, base_inicial) VALUES ($1, $2)', [req.user.id, base]).catch((e) => {
    if (e.code === '23505') throw httpError(400, 'Ya hay un turno abierto');
    throw e;
  });
  avisar(req, 'turno:update', 'mesas:update');
  res.status(201).json((await query(ACTUAL)).rows[0]);
});

// GET /api/turnos/actual/cobradas → cuentas pagadas en la caja abierta (para hacer una devolución)
router.get('/actual/cobradas', caja, async (req, res) => {
  const { rows } = await query(
    `SELECT c.id, COALESCE(m.nombre, pm.nombre) AS mesa, c.nombre_cliente, c.cerrada_en, u.nombre AS mesero,
            (SELECT COALESCE(SUM(p.monto - p.propina), 0) FROM pagos p WHERE p.cuenta_id = c.id) AS total,
            EXISTS (SELECT 1 FROM pagos p WHERE p.cuenta_id = c.id AND p.monto < 0) AS con_devolucion
     FROM cuentas c JOIN turnos t ON t.id = c.turno_id AND t.cerrado_en IS NULL
     LEFT JOIN mesas m ON m.id = c.mesa_id
     LEFT JOIN cuentas pc ON pc.id = c.cuenta_padre_id LEFT JOIN mesas pm ON pm.id = pc.mesa_id
     LEFT JOIN usuarios u ON u.id = c.mesero_id
     WHERE c.estado = 'pagada' ORDER BY c.cerrada_en DESC`,
  );
  res.json(rows);
});

// GET /api/turnos/actual/resumen
router.get('/actual/resumen', caja, async (req, res) => {
  const turno = (await query(ACTUAL)).rows[0];
  if (!turno) throw httpError(404, 'La caja no está abierta');
  res.json(await resumen({ query }, turno));
});

// POST /api/turnos/actual/cerrar  { efectivo_contado, contados: { tarjeta, nequi, daviplata, transferencia }, notas, dejar_base }
// dejar_base: la base fija se queda en la caja para la próxima noche; si no, se entrega todo el efectivo.
router.post('/actual/cerrar', caja, async (req, res) => {
  const contados = { ...(req.body?.contados ?? {}), efectivo: req.body?.efectivo_contado };
  for (const m of METODOS) {
    const v = contados[m];
    if (v === undefined || v === null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0) {
      throw httpError(400, m === 'efectivo' ? 'Escribe el efectivo contado en caja' : `Escribe lo recibido por ${m}`);
    }
  }

  const cierre = await tx(async (db) => {
    // FOR UPDATE: mientras se cierra, nadie puede abrir cuentas en este turno (ver POST /api/cuentas)
    const turno = (await db.query(`${ACTUAL} FOR UPDATE OF t`)).rows[0];
    if (!turno) throw httpError(400, 'La caja no está abierta');
    const r = await resumen(db, turno);
    if (r.abiertas > 0) {
      throw httpError(400, `Hay ${r.abiertas} ${r.abiertas === 1 ? 'cuenta abierta' : 'cuentas abiertas'}: cóbralas antes de cerrar`);
    }
    for (const m of r.metodos) {
      await db.query('INSERT INTO turno_cierres (turno_id, metodo, esperado, contado) VALUES ($1, $2, $3, $4)', [
        turno.id,
        m.metodo,
        m.esperado,
        Number(contados[m.metodo]),
      ]);
      m.contado = Number(contados[m.metodo]);
      m.diferencia = m.contado - m.esperado;
    }
    const { base_fija } = await leerConfiguracion(db);
    const baseDejada = req.body?.dejar_base === true ? baseQueSeQueda(Number(contados.efectivo), base_fija) : 0;
    await db.query(
      `UPDATE turnos SET cerrado_en = now(), cerrado_por = $2, efectivo_contado = $3, notas = $4, base_dejada = $5
       WHERE id = $1`,
      [turno.id, req.user.id, Number(contados.efectivo), req.body?.notas?.trim() || null, baseDejada],
    );
    const suma = (campo) => r.metodos.reduce((s, m) => s + m[campo], 0);
    return { ...r, esperado: suma('esperado'), contado: suma('contado'), diferencia: suma('diferencia'), base_dejada: baseDejada };
  });
  avisar(req, 'turno:update', 'mesas:update');
  res.json(cierre);
});

export default router;
