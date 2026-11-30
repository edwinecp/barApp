import { Router } from 'express';
import { query, ZONA } from '../db.js';
import { auth } from '../auth.js';
import { httpError } from '../errores.js';

const router = Router();

// La "noche" de un turno es el día en que empezó, contando hasta las 6 a. m.:
// un turno abierto a la 1 a. m. pertenece a la noche anterior.
const NOCHE = `((t.abierto_en AT TIME ZONE $3) - interval '6 hours')::date`;

// Turnos del período (el cajero solo ve los suyos) y lo vendido en ellos: ítems no anulados de cuentas pagadas
const BASE = `
  WITH t AS (
    SELECT t.*, ${NOCHE} AS noche FROM turnos t
    WHERE ${NOCHE} BETWEEN $1::date AND $2::date AND ($4::int IS NULL OR t.cajero_id = $4)
  ),
  v AS (
    SELECT pi.*, c.turno_id, c.salon_id, c.mesero_id
    FROM pedido_items pi JOIN cuentas c ON c.id = pi.cuenta_id JOIN t ON t.id = c.turno_id
    WHERE c.estado = 'pagada' AND pi.estado <> 'anulado'
  )`;

const CONSULTAS = {
  turnos: `
    SELECT t.id, t.noche, t.abierto_en, t.cerrado_en, u.nombre AS cajero, t.base_inicial,
      -- ventas netas: lo consumido menos los descuentos de cuenta (coincide con lo cobrado sin propinas)
      (SELECT COALESCE(SUM(v.cantidad * v.precio_unit), 0) FROM v WHERE v.turno_id = t.id)
        - (SELECT COALESCE(SUM(c.descuento_monto), 0) FROM cuentas c WHERE c.turno_id = t.id AND c.estado = 'pagada') AS ventas,
      (SELECT COALESCE(SUM(c.descuento_monto), 0) FROM cuentas c WHERE c.turno_id = t.id AND c.estado = 'pagada') AS descuentos,
      (SELECT count(*) FROM cuentas c WHERE c.turno_id = t.id AND c.estado = 'pagada') AS cuentas,
      (SELECT COALESCE(SUM(p.propina), 0) FROM pagos p JOIN cuentas c ON c.id = p.cuenta_id WHERE c.turno_id = t.id) AS propinas,
      (SELECT SUM(diferencia) FROM turno_cierres WHERE turno_id = t.id) AS dif_caja,
      (SELECT ROUND(SUM(diferencia * costo_unidad)) FROM conteos WHERE turno_id = t.id) AS dif_inventario
    FROM t LEFT JOIN usuarios u ON u.id = t.cajero_id
    ORDER BY t.abierto_en DESC`,

  por_hora: `
    SELECT extract(hour FROM v.creado_en AT TIME ZONE $3)::int AS hora, SUM(v.cantidad * v.precio_unit) AS ventas
    FROM v GROUP BY 1`,

  por_salon: `
    SELECT s.nombre, SUM(v.cantidad * v.precio_unit) AS ventas
    FROM v JOIN salones s ON s.id = v.salon_id GROUP BY s.id ORDER BY ventas DESC`,

  por_medio: `
    SELECT p.metodo, SUM(p.monto) AS cobrado, SUM(p.propina) AS propinas
    FROM pagos p JOIN cuentas c ON c.id = p.cuenta_id JOIN t ON t.id = c.turno_id
    GROUP BY p.metodo ORDER BY cobrado DESC`,

  // costo: con el costo congelado al vender; con_costo = todas sus ventas tenían costo conocido
  productos: `
    SELECT p.nombre, SUM(v.cantidad) AS cantidad, SUM(v.cantidad * v.precio_unit) AS valor,
           SUM(v.cantidad * v.costo_unit) AS costo, bool_and(COALESCE(v.costo_unit, 0) > 0) AS con_costo
    FROM v JOIN productos p ON p.id = v.producto_id GROUP BY p.id ORDER BY valor DESC`,

  meseros: `
    SELECT u.nombre, COALESCE(a.ventas, 0) AS ventas, COALESCE(a.cuentas, 0) AS cuentas, COALESCE(b.propinas, 0) AS propinas
    FROM usuarios u
    LEFT JOIN (SELECT mesero_id, SUM(cantidad * precio_unit) AS ventas, count(DISTINCT cuenta_id) AS cuentas
               FROM v GROUP BY mesero_id) a ON a.mesero_id = u.id
    LEFT JOIN (SELECT c.mesero_id, SUM(p.propina) AS propinas
               FROM pagos p JOIN cuentas c ON c.id = p.cuenta_id JOIN t ON t.id = c.turno_id GROUP BY c.mesero_id) b
           ON b.mesero_id = u.id
    WHERE a.mesero_id IS NOT NULL OR b.mesero_id IS NOT NULL
    ORDER BY ventas DESC`,

  caja: `
    SELECT tc.turno_id, t.noche, tc.metodo, tc.esperado, tc.contado, tc.diferencia
    FROM turno_cierres tc JOIN t ON t.id = tc.turno_id
    WHERE tc.diferencia <> 0 ORDER BY t.abierto_en DESC, tc.metodo`,

  inventario: `
    SELECT co.turno_id, t.noche, i.nombre, i.unidad, i.contenido, co.diferencia,
           ROUND(co.diferencia * co.costo_unidad) AS valor
    FROM conteos co JOIN t ON t.id = co.turno_id JOIN insumos i ON i.id = co.insumo_id
    WHERE co.diferencia <> 0 ORDER BY valor, i.nombre`,

  // Todo lo que se dejó de cobrar a propósito: descuentos de cuenta, cortesías y promos (precio especial o 2x1)
  descuentos: `
    SELECT 'descuento' AS tipo, c.turno_id, c.cerrada_en AS fecha, NULL AS producto, NULL::int AS cantidad,
           c.descuento_monto AS valor,
           CASE WHEN c.descuento_tipo = 'porcentaje' THEN c.descuento_valor || '% · ' ELSE '' END || c.descuento_motivo AS motivo,
           u.nombre AS por
    FROM cuentas c JOIN t ON t.id = c.turno_id LEFT JOIN usuarios u ON u.id = c.descuento_por
    WHERE c.estado = 'pagada' AND c.descuento_monto > 0
    UNION ALL
    SELECT 'cortesia', v.turno_id, v.cortesia_en, p.nombre, v.cantidad, v.cantidad * v.precio_lista, v.cortesia_motivo, u.nombre
    FROM v JOIN productos p ON p.id = v.producto_id LEFT JOIN usuarios u ON u.id = v.cortesia_por
    WHERE v.cortesia_motivo IS NOT NULL
    UNION ALL
    SELECT 'promo', v.turno_id, v.creado_en, p.nombre, v.cantidad, v.cantidad * (v.precio_lista - v.precio_unit), pr.nombre, NULL
    FROM v JOIN productos p ON p.id = v.producto_id JOIN promociones pr ON pr.id = v.promocion_id
    WHERE v.cortesia_motivo IS NULL AND v.precio_lista > v.precio_unit
    ORDER BY fecha DESC NULLS LAST`,

  anulaciones: `
    SELECT pi.id, c.turno_id, pi.anulado_en, p.nombre, pi.cantidad, pi.cantidad * pi.precio_unit AS valor,
           pi.motivo_anulacion AS motivo, ua.nombre AS anulado_por, um.nombre AS pedido_por
    FROM pedido_items pi
    JOIN cuentas c ON c.id = pi.cuenta_id JOIN t ON t.id = c.turno_id
    JOIN productos p ON p.id = pi.producto_id
    LEFT JOIN usuarios ua ON ua.id = pi.anulado_por
    LEFT JOIN usuarios um ON um.id = pi.creado_por
    WHERE pi.estado = 'anulado'
    ORDER BY pi.anulado_en DESC NULLS LAST, pi.id DESC`,
};

// GET /api/reportes?desde=YYYY-MM-DD&hasta=YYYY-MM-DD  (fechas de "noche", hasta incluida)
router.get('/', auth(['admin', 'cajero']), async (req, res) => {
  const { desde, hasta } = req.query;
  const fecha = /^\d{4}-\d{2}-\d{2}$/;
  if (!fecha.test(desde ?? '') || !fecha.test(hasta ?? '')) throw httpError(400, 'Elige el rango de fechas');
  if (desde > hasta) throw httpError(400, 'La fecha inicial es posterior a la final');

  const params = [desde, hasta, ZONA, req.user.rol === 'cajero' ? req.user.id : null];
  const nombres = Object.keys(CONSULTAS);
  const resultados = await Promise.all(nombres.map((n) => query(`${BASE} ${CONSULTAS[n]}`, params)));
  res.json(Object.fromEntries(nombres.map((n, i) => [n, resultados[i].rows])));
});

export default router;
