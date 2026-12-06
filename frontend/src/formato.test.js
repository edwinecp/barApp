import test from 'node:test';
import assert from 'node:assert/strict';
import { buscarProductos, paginar } from './formato.js';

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

test('paginar: de a 10, y si la lista se achica cae en la última página', () => {
  const lista = Array.from({ length: 23 }, (_, i) => i);
  assert.deepEqual(paginar(lista, 0).items, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(paginar(lista, 2), { items: [20, 21, 22], pagina: 2, paginas: 3 });
  assert.equal(paginar(lista.slice(0, 5), 2).pagina, 0);
  assert.deepEqual(paginar([], 0), { items: [], pagina: 0, paginas: 1 });
});
