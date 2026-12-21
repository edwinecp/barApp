import { Router } from 'express';
import { NOCHE, nocheDe, query, ZONA } from '../db.js';
import { auth } from '../auth.js';
import { httpError } from '../errores.js';

const router = Router();

// Turnos del período (el cajero solo ve los suyos) y lo vendido en ellos: ítems no anulados de cuentas pagadas
const BASE = `
  WITH t AS (
    SELECT t.*, ${NOCHE} AS noche FROM turnos t
    WHERE ${NOCHE} BETWEEN $1::date AND $2::date AND ($3::int IS NULL OR t.cajero_id = $3)
  ),
  v AS (
    SELECT pi.*, c.turno_id, c.salon_id, c.mesero_id
    FROM pedido_items pi JOIN cuentas c ON c.id = pi.cuenta_id JOIN t ON t.id = c.turno_id
    WHERE c.estado = 'pagada' AND pi.estado <> 'anulado'
  )`;

const CONSULTAS = {
  // Ganancia por noche (de todos los turnos, también para el cajero: es quien administra): lo cobrado, las propinas
  // (no son del bar), la venta, la nómina pagada sin propinas y el neto = venta − nómina
  neto: `
    SELECT noche, SUM(cobrado) AS cobrado, SUM(propinas) AS propinas, SUM(cobrado - propinas) AS ventas,
           SUM(nomina) AS nomina, SUM(cobrado - propinas - nomina) AS neto, SUM(datafono) AS datafono
    FROM (
      SELECT ${NOCHE} AS noche, p.monto AS cobrado, p.propina AS propinas, 0 AS nomina,
             CASE WHEN p.metodo = 'tarjeta' THEN p.monto ELSE 0 END AS datafono
      FROM turnos t JOIN cuentas c ON c.turno_id = t.id JOIN pagos p ON p.cuenta_id = c.id
      WHERE ${NOCHE} BETWEEN $1::date AND $2::date
      UNION ALL
      SELECT noche, 0, 0, pago, 0 FROM liquidaciones WHERE anulada_en IS NULL AND noche BETWEEN $1::date AND $2::date
    ) x
    GROUP BY noche ORDER BY noche`,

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
    SELECT extract(hour FROM v.creado_en AT TIME ZONE '${ZONA}')::int AS hora, SUM(v.cantidad * v.precio_unit) AS ventas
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

  // Ventas por producto y noche. Los combos de una sola bebida (cubetazos) se suman a la bebida suelta que llevan:
  // un Cubetazo 10 Coronita = 10 Coronitas y su valor. Cortesías aparte, a precio de carta. final = existencias al
  // cierre del período (solo productos de un insumo; en botellas o unidades de la venta suelta)
  ventas_producto: `
    SELECT x.*, (
      SELECT ROUND((i.stock_actual - COALESCE((SELECT SUM(m.cantidad) FROM movimientos_inv m
                     WHERE m.insumo_id = i.id AND ${nocheDe('m.creado_en')} > $2::date), 0)) / r.cantidad, 2)
      FROM recetas r JOIN insumos i ON i.id = r.insumo_id
      WHERE r.producto_id = x.id AND NOT r.acompanante
        AND (SELECT count(*) FROM recetas r2 WHERE r2.producto_id = x.id AND NOT r2.acompanante) = 1
    ) AS final
    FROM (
      SELECT t.noche, COALESCE(d.id, p.id) AS id, COALESCE(d.nombre, p.nombre) AS nombre, cat.nombre AS categoria,
             COALESCE(SUM(v.cantidad * COALESCE(r.cantidad / d.cantidad, 1)) FILTER (WHERE v.cortesia_motivo IS NULL), 0) AS cantidad,
             SUM(v.cantidad * v.precio_unit) AS valor,
             COALESCE(SUM(v.cantidad * COALESCE(r.cantidad / d.cantidad, 1)) FILTER (WHERE v.cortesia_motivo IS NOT NULL), 0) AS cortesia,
             COALESCE(SUM(v.cantidad * v.precio_lista) FILTER (WHERE v.cortesia_motivo IS NOT NULL), 0) AS valor_cortesia
      FROM v JOIN t ON t.id = v.turno_id JOIN productos p ON p.id = v.producto_id
      LEFT JOIN LATERAL (
        SELECT r.insumo_id, r.cantidad FROM recetas r
        WHERE r.producto_id = p.id AND p.tipo = 'preparado' AND NOT r.acompanante
          AND (SELECT count(*) FROM recetas r2 WHERE r2.producto_id = p.id AND NOT r2.acompanante) = 1
      ) r ON true
      LEFT JOIN LATERAL (
        SELECT pd.id, pd.nombre, pd.categoria_id, rd.cantidad FROM recetas rd JOIN productos pd ON pd.id = rd.producto_id
        WHERE rd.insumo_id = r.insumo_id AND NOT rd.acompanante AND pd.tipo = 'directo'
        ORDER BY pd.activo DESC, pd.id LIMIT 1
      ) d ON true
      LEFT JOIN categorias cat ON cat.id = COALESCE(d.categoria_id, p.categoria_id)
      GROUP BY 1, 2, 3, 4
    ) x
    ORDER BY x.noche, x.valor DESC`,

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

  // Kárdex del período por insumo: inicial + entradas − vendido − mermas ± ajustes = final.
  // Sale del stock actual y los movimientos (por noche del bar); no depende de turnos, así que no se filtra por cajero.
  movimiento: `
    SELECT i.id, i.nombre, i.unidad, i.contenido,
           i.stock_actual - COALESCE(SUM(m.cantidad) FILTER (WHERE m.noche >= $1::date), 0) AS inicial,
           COALESCE(SUM(m.cantidad) FILTER (WHERE m.noche BETWEEN $1::date AND $2::date AND m.tipo = 'compra'), 0) AS entradas,
           -COALESCE(SUM(m.cantidad) FILTER (WHERE m.noche BETWEEN $1::date AND $2::date AND m.tipo IN ('venta', 'anulacion')), 0) AS vendido,
           -COALESCE(SUM(m.cantidad) FILTER (WHERE m.noche BETWEEN $1::date AND $2::date AND m.tipo = 'merma'), 0) AS mermas,
           COALESCE(SUM(m.cantidad) FILTER (WHERE m.noche BETWEEN $1::date AND $2::date AND m.tipo = 'ajuste'), 0) AS ajustes,
           i.stock_actual - COALESCE(SUM(m.cantidad) FILTER (WHERE m.noche > $2::date), 0) AS final
    FROM insumos i
    LEFT JOIN (SELECT insumo_id, tipo, cantidad, ${nocheDe('creado_en')} AS noche FROM movimientos_inv) m ON m.insumo_id = i.id
    GROUP BY i.id
    ORDER BY i.nombre`,

  // Nómina del período: lo liquidado a cada persona (pago + propinas), sin las liquidaciones anuladas
  nomina: `
    -- Quien no tiene usuario (aseo, DJ…) se agrupa por el nombre que anotó el cajero
    SELECT l.clave AS id, COALESCE(u.nombre, min(l.nombre)) AS nombre, COALESCE(u.rol, 'personal') AS rol,
           COALESCE(u.cargo, 'Sin usuario') AS cargo,
           count(*) AS noches, SUM(l.pago) AS pago, SUM(l.propinas) AS propinas, SUM(l.total) AS total
    FROM (SELECT *, COALESCE(usuario_id::text, 'sin-' || lower(nombre)) AS clave FROM liquidaciones
          WHERE noche BETWEEN $1::date AND $2::date AND anulada_en IS NULL) l
    LEFT JOIN usuarios u ON u.id = l.usuario_id
    GROUP BY l.clave, u.id ORDER BY total DESC`,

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

  const params = [desde, hasta, ['cajero', 'bartender'].includes(req.user.rol) ? req.user.id : null];
  const nombres = Object.keys(CONSULTAS);
  const resultados = await Promise.all(nombres.map((n) => query(`${BASE} ${CONSULTAS[n]}`, params)));
  res.json(Object.fromEntries(nombres.map((n, i) => [n, resultados[i].rows])));
});

export default router;
