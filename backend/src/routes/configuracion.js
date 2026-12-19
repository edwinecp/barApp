import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../auth.js';
import { httpError, avisar } from '../errores.js';

const router = Router();
export const TIPOS_LIQUIDACION = ['porcentaje', 'fijo'];

export const leerConfiguracion = async (db = { query }) =>
  (await db.query('SELECT base_fija, liquidacion_tipo, liquidacion_valor, cajero_tipo, cajero_valor, fondo_pct, barra_usuario_id, barra_pct, turno_finde, turno_semana FROM configuracion')).rows[0];

// Forma de pago válida: % entre 0 y 100, o pesos ≥ 0. Devuelve el valor como número.
export function validarPago(tipo, valor) {
  const n = Number(valor ?? NaN);
  if (!TIPOS_LIQUIDACION.includes(tipo)) throw httpError(400, 'Elige porcentaje de ventas o valor fijo');
  if (valor === '' || !Number.isFinite(n) || n < 0 || (tipo === 'porcentaje' && n > 100)) {
    throw httpError(400, tipo === 'porcentaje' ? 'El porcentaje debe estar entre 0 y 100' : 'Escribe el valor fijo');
  }
  return n;
}

// GET /api/configuracion
router.get('/', auth(['admin', 'cajero']), async (req, res) => {
  res.json(await leerConfiguracion());
});

// PUT /api/configuracion  { base_fija: número o null, liquidacion_tipo, liquidacion_valor, cajero_tipo?, cajero_valor? }
router.put('/', auth(['admin']), async (req, res) => {
  const { base_fija, liquidacion_tipo, liquidacion_valor, cajero_tipo, cajero_valor, fondo_pct } = req.body ?? {};
  const base = base_fija === null || base_fija === '' || base_fija === undefined ? null : Number(base_fija);
  if (base !== null && !(Number.isFinite(base) && base > 0)) throw httpError(400, 'La base fija debe ser mayor que 0 (o déjala vacía)');
  // El pago del cajero es opcional en la llamada: si no viene, queda como estaba
  const cajero = cajero_tipo === undefined ? [null, null] : [cajero_tipo, validarPago(cajero_tipo, cajero_valor)];
  const fondo = fondo_pct === undefined ? null : validarPago('porcentaje', fondo_pct);
  await query(
    'UPDATE configuracion SET base_fija = $1, liquidacion_tipo = $2, liquidacion_valor = $3, cajero_tipo = COALESCE($4, cajero_tipo), cajero_valor = COALESCE($5, cajero_valor), fondo_pct = COALESCE($6, fondo_pct)',
    [base, liquidacion_tipo, validarPago(liquidacion_tipo, liquidacion_valor), ...cajero, fondo],
  );
  avisar(req, 'turno:update');
  res.json(await leerConfiguracion());
});

export default router;
