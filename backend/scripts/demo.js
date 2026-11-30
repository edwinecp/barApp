// Genera 14 noches de datos de demostración para probar los reportes.
// ATENCIÓN: solo para una base de prueba. Se niega a correr si ya hay ventas (para no mezclar con datos reales).
// Para volver a empezar: npm run db:setup && npm run db:demo
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from '../src/db.js';

const NOCHES = 14;

// Aleatorio con semilla: los mismos datos en cada corrida
let semilla = 42;
const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
const conPeso = (pares) => {
  let r = azar() * pares.reduce((s, [, p]) => s + p, 0);
  for (const [v, p] of pares) if ((r -= p) <= 0) return v;
  return pares[0][0];
};
// Hora de Colombia (UTC−5, sin horario de verano)
const hora = (fecha, minutosDesde19) => new Date(new Date(`${fecha}T19:00:00-05:00`).getTime() + minutosDesde19 * 60000);

const db = await pool.connect();
try {
  if ((await db.query('SELECT count(*) FROM cuentas')).rows[0].count) {
    throw new Error('La base ya tiene ventas. El demo solo corre sobre una base recién creada (npm run db:setup).');
  }
  await db.query('BEGIN');

  // Costos de ejemplo: botellas al 60 % del precio, cervezas al 45 %, lo demás al 40 %
  await db.query(`
    UPDATE insumos i SET costo_unidad = p.precio *
      (CASE WHEN i.contenido IS NOT NULL THEN 0.6 WHEN c.nombre = 'Cervezas' THEN 0.45 ELSE 0.4 END) / r.cantidad
    FROM recetas r JOIN productos p ON p.id = r.producto_id JOIN categorias c ON c.id = p.categoria_id
    WHERE r.insumo_id = i.id AND p.tipo = 'directo'`);
  // Inventario inicial amplio
  await db.query(`UPDATE insumos SET stock_actual = CASE WHEN contenido IS NOT NULL THEN contenido * 40 ELSE 400 END`);
  await db.query(`INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, motivo) SELECT id, 'ajuste', stock_actual, 'Inventario inicial (demo)' FROM insumos`);

  // Dos meseros más para que el reporte por mesero tenga con qué comparar
  for (const [nombre, pin] of [['Diana', '5555'], ['Jorge', '6666']]) {
    await db.query("INSERT INTO usuarios (nombre, rol, pin_hash) VALUES ($1, 'mesero', $2)", [nombre, await bcrypt.hash(pin, 10)]);
  }
  const meseros = (await db.query("SELECT id FROM usuarios WHERE rol = 'mesero'")).rows.map((r) => r.id);
  const cajera = (await db.query("SELECT id FROM usuarios WHERE rol = 'cajero' LIMIT 1")).rows[0].id;
  const mesas = (await db.query('SELECT id, salon_id FROM mesas')).rows;
  const productos = (await db.query(`
    SELECT p.id, p.precio, c.nombre AS categoria FROM productos p JOIN categorias c ON c.id = p.categoria_id WHERE p.activo`)).rows;
  const deCategoria = (cat) => productos.filter((p) => p.categoria === cat);
  const motivos = ['Se equivocó el mesero', 'Cliente cambió de opinión', 'Producto agotado', 'Doble digitación'];

  const hoy = new Date(Date.now() - 6 * 3600000).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
  for (let n = NOCHES; n >= 1; n--) {
    const fecha = new Date(new Date(`${hoy}T12:00:00-05:00`).getTime() - n * 86400000).toISOString().slice(0, 10);
    const dia = new Date(`${fecha}T12:00:00-05:00`).getDay(); // 5 = viernes, 6 = sábado
    const fuerte = dia === 5 || dia === 6;
    const base = 200000;
    const turno = (await db.query('INSERT INTO turnos (cajero_id, base_inicial, abierto_en) VALUES ($1, $2, $3) RETURNING id', [cajera, base, hora(fecha, 0)])).rows[0].id;

    const cobrado = { efectivo: 0, tarjeta: 0, nequi: 0, daviplata: 0, transferencia: 0 };
    const cuentasNoche = fuerte ? entre(22, 32) : entre(8, 15);
    for (let k = 0; k < cuentasNoche; k++) {
      const mesa = elegir(mesas);
      // Llegadas con pico entre las 11 p. m. y la 1 a. m.
      const llegada = conPeso([[60, 1], [120, 2], [180, 4], [240, 5], [300, 4], [360, 2], [420, 1]]) + entre(0, 50);
      const cuenta = (await db.query(
        `INSERT INTO cuentas (salon_id, mesa_id, mesero_id, turno_id, estado, abierta_en, cerrada_en)
         VALUES ($1, $2, $3, $4, 'pagada', $5, $6) RETURNING id`,
        [mesa.salon_id, mesa.id, elegir(meseros), turno, hora(fecha, llegada), hora(fecha, llegada + entre(60, 150))],
      )).rows[0].id;

      let total = 0;
      const rondas = entre(1, 4);
      for (let r = 0; r < rondas; r++) {
        const cat = conPeso([['Cervezas', 6], ['Aguardiente', 3], ['Whisky', 2], ['Tequila', 1.5], ['Ron', 1], ['Sin alcohol', 2], ['Adicionales', 1.5]]);
        const prod = elegir(deCategoria(cat));
        const cantidad = cat === 'Cervezas' ? entre(2, 8) : cat === 'Sin alcohol' || cat === 'Adicionales' ? entre(1, 3) : 1;
        const anulado = azar() < 0.04;
        const momento = hora(fecha, llegada + r * entre(15, 35));
        const item = (await db.query(
          `INSERT INTO pedido_items (cuenta_id, producto_id, cantidad, precio_unit, costo_unit, estado, creado_por, creado_en,
                                     motivo_anulacion, anulado_por, anulado_en)
           VALUES ($1, $2, $3, $4,
                   (SELECT ROUND(SUM(r.cantidad * i.costo_unidad), 2) FROM recetas r JOIN insumos i ON i.id = r.insumo_id WHERE r.producto_id = $2),
                   $5, $6, $7, $8, $9, $10) RETURNING id`,
          [cuenta, prod.id, cantidad, prod.precio, anulado ? 'anulado' : 'entregado', elegir(meseros), momento,
           anulado ? elegir(motivos) : null, anulado ? cajera : null, anulado ? new Date(momento.getTime() + 300000) : null],
        )).rows[0].id;
        if (anulado) continue; // se anuló enseguida: no llegó a descontar
        total += cantidad * prod.precio;
        // Mismo descuento de inventario que hace la app al vender
        await db.query(
          `WITH r AS (SELECT insumo_id, cantidad * $2 AS total FROM recetas WHERE producto_id = $1),
                m AS (INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, referencia_id, usuario_id, creado_en)
                      SELECT insumo_id, 'venta', -total, $3, $4, $5 FROM r)
           UPDATE insumos i SET stock_actual = i.stock_actual - r.total FROM r WHERE i.id = r.insumo_id`,
          [prod.id, cantidad, item, cajera, momento],
        );
      }
      if (!total) { await db.query("UPDATE cuentas SET estado = 'anulada' WHERE id = $1", [cuenta]); continue; }

      const metodo = conPeso([['efectivo', 5], ['tarjeta', 3], ['nequi', 2.5], ['daviplata', 1], ['transferencia', 0.5]]);
      const propina = azar() < 0.35 ? Math.round((total * 0.1) / 1000) * 1000 : 0;
      await db.query('INSERT INTO pagos (cuenta_id, metodo, monto, propina, cobrado_por, creado_en) VALUES ($1, $2, $3, $4, $5, $6)',
        [cuenta, metodo, total + propina, propina, cajera, hora(fecha, llegada + 150)]);
      cobrado[metodo] += total + propina;
    }

    // Cierre: casi siempre cuadra; a veces falta (o sobra) algo de efectivo
    const desfase = azar() < 0.35 ? -entre(1, 15) * 1000 : azar() < 0.1 ? entre(1, 5) * 1000 : 0;
    for (const [metodo, valor] of Object.entries(cobrado)) {
      const esperado = valor + (metodo === 'efectivo' ? base : 0);
      await db.query('INSERT INTO turno_cierres (turno_id, metodo, esperado, contado) VALUES ($1, $2, $3, $4)',
        [turno, metodo, esperado, esperado + (metodo === 'efectivo' ? desfase : 0)]);
    }
    await db.query('UPDATE turnos SET cerrado_en = $2, cerrado_por = $3, efectivo_contado = $4 WHERE id = $1',
      [turno, hora(fecha, 8 * 60), cajera, cobrado.efectivo + base + desfase]);

    // Conteo de 4 botellas al azar: algunas con faltante (tragos servidos de más, botellas que desaparecen)
    const botellas = (await db.query('SELECT id, stock_actual, costo_unidad FROM insumos WHERE contenido IS NOT NULL ORDER BY random() LIMIT 4')).rows;
    for (const b of botellas) {
      const fisico = b.stock_actual - (azar() < 0.5 ? entre(0, 4) * 30 : 0);
      const conteo = (await db.query(
        'INSERT INTO conteos (turno_id, insumo_id, teorico, fisico, costo_unidad, usuario_id, creado_en) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, diferencia',
        [turno, b.id, b.stock_actual, fisico, b.costo_unidad, cajera, hora(fecha, 8 * 60)],
      )).rows[0];
      if (conteo.diferencia) {
        await db.query('UPDATE insumos SET stock_actual = $2 WHERE id = $1', [b.id, fisico]);
        await db.query(`INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, referencia_id, usuario_id, motivo, creado_en)
                        VALUES ($1, 'ajuste', $2, $3, $4, $5, $6)`, [b.id, conteo.diferencia, conteo.id, cajera, `Conteo físico (turno ${turno})`, hora(fecha, 8 * 60)]);
      }
    }
  }
  await db.query('COMMIT');
  const r = (await db.query(`SELECT count(*) FILTER (WHERE true) AS turnos FROM turnos`)).rows[0];
  console.log(`✔ Demo lista: ${r.turnos} noches. Meseros extra: Diana (5555) y Jorge (6666).`);
} catch (err) {
  await db.query('ROLLBACK').catch(() => {});
  console.error('✖', err.message);
  process.exitCode = 1;
} finally {
  db.release();
  await pool.end();
}
