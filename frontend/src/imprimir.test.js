// Pruebas de los tickets: npm test (en frontend)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comanda, comprobante, esc, precuenta, prueba } from './imprimir.js';

const cuenta = {
  mesa_nombre: 'M1', salon_nombre: 'VIP', mesero_nombre: 'Carlos', subtotal: 290000, descuento: 29000,
  descuento_tipo: 'porcentaje', descuento_valor: 10, total: 261000,
  items: [
    { cantidad: 1, nombre: 'Black Label', precio_unit: 270000, estado: 'entregado' },
    { cantidad: 2, nombre: 'Águila <b>', precio_unit: 6000, estado: 'entregado' },
    { cantidad: 1, nombre: 'Águila <b>', precio_unit: 0, nota: '2x1', estado: 'entregado' },
    { cantidad: 1, nombre: 'Maní', precio_unit: 0, cortesia_motivo: 'Casa', estado: 'entregado' },
    { cantidad: 1, nombre: 'Anulado', precio_unit: 9999, estado: 'anulado' },
  ],
};

test('escapa HTML en nombres y notas', () => {
  assert.equal(esc('<script>"x"&\'y\''), '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;');
  assert.ok(precuenta(cuenta).includes('Águila &lt;b&gt;') && !precuenta(cuenta).includes('Águila <b>'));
  assert.ok(comanda({ destino: 'M1', salon: 'VIP', desde: new Date().toISOString(), items: [{ cantidad: 1, producto: 'x', nota: '<img>' }] }).includes('&lt;img&gt;'));
});

test('precuenta: totales, descuento, propina 10 % redondeada, sin anulados', () => {
  const t = precuenta(cuenta);
  assert.ok(t.includes('Mesa M1 · VIP'));
  assert.ok(t.includes('Descuento 10%') && t.includes('-$29.000'));
  assert.ok(t.includes('$26.100')); // 10 % de 261.000
  assert.ok(t.includes('$287.100')); // 261.000 + 26.100
  assert.match(t, /Sub Total<\/span><span>\$261\.000/);
  assert.match(t, /Propina voluntaria 10%<\/span><span>\$26\.100/);
  assert.match(t, /TOTAL<\/span><span>\$287\.100/); // con la propina voluntaria
  assert.ok(!t.includes('SÍ ( )') && !t.includes('Otro valor') && t.includes('Superintendencia de Industria y Comercio'));
  assert.ok(t.includes('(2x1)') && t.includes('(cortesía)'));
  assert.ok(!t.includes('Anulado'));
  assert.ok(t.includes('no es una factura'));
  assert.ok(t.includes('>CONSUMO<') && t.includes('class="ig"') && t.includes('class="legal"'));
  assert.ok(t.includes('<b>Und</b><b>Descripción</b><b>Valor</b>'));
  assert.ok(t.includes('<span>1</span><span>Black Label</span><span>$270.000</span>'));
});

test('precuenta sin propina', () => {
  const t = precuenta(cuenta, 0);
  assert.ok(t.includes('$261.000</span></div>'));
  assert.match(t, /TOTAL<\/span><span>\$261\.000/);
  assert.ok(!t.includes('Propina') && !t.includes('Sub Total'));
});

test('ticket de prueba: no es venta, trae el recuadro de ancho y tildes', () => {
  const t = prueba();
  assert.ok(t.includes('PRUEBA DE IMPRESIÓN') && t.includes('class="regla"') && t.includes('Ñ á é'));
});

test('comprobante: propina, total pagado y cada forma de pago', () => {
  const t = comprobante({ ...cuenta, pagos: [{ metodo: 'efectivo', monto: 200000, propina: 26100 }, { metodo: 'tarjeta', monto: 87100, propina: 0 }] }, 'Laura');
  assert.ok(t.includes('COMPROBANTE DE PAGO'));
  assert.match(t, /Propina<\/span><span>\$26\.100/);
  assert.match(t, /TOTAL PAGADO<\/span><span>\$287\.100/);
  assert.match(t, /Tarjeta \(datáfono\)<\/span><span>\$87\.100/);
  assert.ok(t.includes('Cobró: Laura'));
});
