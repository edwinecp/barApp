import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarProductos } from './formato.js';

const carta = [
  { nombre: 'Whisky', productos: [{ nombre: "Buchanan's Master 750" }, { nombre: "Buchanan's Deluxe 750" }] },
  { nombre: 'Cubetazos y cajas', productos: [{ nombre: 'Cubetazo x6 Corona' }] },
  { nombre: 'Cervezas', productos: [{ nombre: 'Águila Light' }, { nombre: 'Corona' }] },
];
const nombres = (t) => buscarProductos(carta, t).map((p) => p.nombre);

test('busca sin tildes, mayúsculas ni signos', () => {
  assert.deepEqual(nombres('AGUILA'), ['Águila Light']);
  assert.deepEqual(nombres('buchanans'), ["Buchanan's Master 750", "Buchanan's Deluxe 750"]);
  assert.deepEqual(nombres('Buchanan’s mas'), ["Buchanan's Master 750"]);
});

test('palabras en cualquier orden, también de la categoría; primero lo que empieza igual', () => {
  assert.deepEqual(nombres('750 delu'), ["Buchanan's Deluxe 750"]);
  assert.deepEqual(nombres('corona'), ['Corona', 'Cubetazo x6 Corona']);
  assert.deepEqual(nombres('cervezas light '), ['Águila Light']);
  assert.deepEqual(nombres('tequila'), []);
});
