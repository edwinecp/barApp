import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseQueSeQueda, pagoMesero, partirPropina } from './liquidacion.js';

test('pago del mesero: porcentaje redondeado a pesos, o valor fijo sin importar las ventas', () => {
  assert.equal(pagoMesero('porcentaje', 5, 1230000), 61500);
  assert.equal(pagoMesero('porcentaje', 2.5, 33333), 833);
  assert.equal(pagoMesero('fijo', 60000, 0), 60000);
});

test('la base que se queda nunca pasa del efectivo contado', () => {
  assert.equal(baseQueSeQueda(500000, 200000), 200000);
  assert.equal(baseQueSeQueda(150000, 200000), 150000);
  assert.equal(baseQueSeQueda(500000, null), 0);
});

test('propinas: el % del fondo redondeado a pesos y el resto para el mesero, sin perder pesos', () => {
  assert.deepEqual(partirPropina(100000, 15), { mesero: 85000, fondo: 15000 });
  assert.deepEqual(partirPropina(33333, 15), { mesero: 28333, fondo: 5000 });
  assert.deepEqual(partirPropina(0, 15), { mesero: 0, fondo: 0 });
  assert.deepEqual(partirPropina(50000, 0), { mesero: 50000, fondo: 0 });
});
