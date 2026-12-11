import test from 'node:test';
import assert from 'node:assert/strict';
import { devolver, gastar } from './limite.js';

process.env.DATABASE_URL ??= 'postgresql://x@localhost/x'; // pin.js importa la base, pero aquí no se conecta
process.env.JWT_SECRET ??= 'clave-de-prueba';
const { pinFacil, huellaPin, marcaClave } = await import('./pin.js');

test('el límite bloquea al llegar al máximo y se libera al pasar la ventana', () => {
  for (let i = 0; i < 3; i++) assert.equal(gastar('a', 3, 1000, 0), true);
  assert.equal(gastar('a', 3, 1000, 999), false);
  assert.equal(gastar('b', 3, 1000, 999), true); // otro no se afecta
  assert.equal(gastar('a', 3, 1000, 1000), true);
});

test('entrar bien devuelve solo ese intento: los fallidos siguen contando', () => {
  gastar('c', 2, 1000, 0);
  gastar('c', 2, 1000, 0);
  devolver('c');
  assert.equal(gastar('c', 2, 1000, 0), true);
  assert.equal(gastar('c', 2, 1000, 0), false);
});

test('rechaza los PIN fáciles y acepta los demás', () => {
  for (const p of ['111111', '123456', '654321', '890123', '121212', '123123']) assert.equal(pinFacil(p), true, p);
  for (const p of ['482913', '135790', '112233', '246802']) assert.equal(pinFacil(p), false, p);
});

test('huella del PIN: igual para el mismo PIN, distinta para otro, marcada con la clave', () => {
  assert.equal(huellaPin('482913'), huellaPin('482913'));
  assert.notEqual(huellaPin('482913'), huellaPin('482914'));
  assert.ok(huellaPin('482913').startsWith(`${marcaClave()}:`));
  assert.ok(!huellaPin('482913').includes('482913'));
});
