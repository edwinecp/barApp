// Pruebas de la lógica de promociones: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ahoraEnBar, vigente, precioCon } from './promos.js';

const viernes = 5, sabado = 6, domingo = 0;
const happy = { activa: true, dias: [viernes], hora_inicio: '18:00:00', hora_fin: '20:00:00' };
const nocturna = { activa: true, dias: [viernes], hora_inicio: '23:00:00', hora_fin: '01:30:00' };
const m = (h, min = 0) => h * 60 + min;

test('franja normal: vale dentro, no en el borde final ni otro día', () => {
  assert.equal(vigente(happy, { dia: viernes, minuto: m(18) }), true);
  assert.equal(vigente(happy, { dia: viernes, minuto: m(19, 59) }), true);
  assert.equal(vigente(happy, { dia: viernes, minuto: m(20) }), false);
  assert.equal(vigente(happy, { dia: sabado, minuto: m(19) }), false);
});

test('franja que cruza la medianoche: la madrugada cuenta como el día en que empezó', () => {
  assert.equal(vigente(nocturna, { dia: viernes, minuto: m(23, 30) }), true);
  assert.equal(vigente(nocturna, { dia: sabado, minuto: m(1) }), true); // sábado 1 a. m. = noche del viernes
  assert.equal(vigente(nocturna, { dia: sabado, minuto: m(1, 30) }), false);
  assert.equal(vigente(nocturna, { dia: viernes, minuto: m(1) }), false); // viernes 1 a. m. = noche del jueves
  assert.equal(vigente(nocturna, { dia: sabado, minuto: m(23, 30) }), false);
});

test('el domingo de madrugada mira al sábado (vuelta de la semana)', () => {
  const sabadoNoche = { ...nocturna, dias: [sabado] };
  assert.equal(vigente(sabadoNoche, { dia: domingo, minuto: m(0, 30) }), true);
});

test('promo desactivada no vale', () => {
  assert.equal(vigente({ ...happy, activa: false }, { dia: viernes, minuto: m(19) }), false);
});

test('precio: fijo, porcentaje por categoría y la mejor de varias', () => {
  const aguila = { id: 1, categoria_id: 10, precio: 6000 };
  const promos = [
    { producto_id: 1, categoria_id: null, precio_promo: 4500, porcentaje: null },
    { producto_id: null, categoria_id: 10, precio_promo: null, porcentaje: 30 }, // 4.200: gana
    { producto_id: 2, categoria_id: null, precio_promo: 100, porcentaje: null }, // otro producto
  ];
  assert.deepEqual(precioCon(aguila, promos), { precio: 4200, promo: promos[1] });
  assert.equal(precioCon(aguila, []).precio, 6000);
  // una "promo" que sube el precio nunca se aplica
  assert.equal(precioCon(aguila, [{ producto_id: 1, precio_promo: 9000 }]).promo, null);
});

test('ahoraEnBar usa la hora de Colombia', () => {
  // viernes 4 de diciembre de 2026, 01:30 UTC = jueves 3, 20:30 en Bogotá
  assert.deepEqual(ahoraEnBar(new Date('2026-12-04T01:30:00Z')), { dia: 4, minuto: m(20, 30) });
});
