// Aplica en orden las migraciones de db/migraciones/*.sql que aún no estén en la tabla "migraciones".
// Cada migración corre en su propia transacción: si falla, no queda a medias y se detiene ahí.
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, query, tx } from '../src/db.js';

const carpeta = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migraciones');

try {
  await query(`CREATE TABLE IF NOT EXISTS migraciones (
    nombre TEXT PRIMARY KEY,
    aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const aplicadas = new Set((await query('SELECT nombre FROM migraciones')).rows.map((r) => r.nombre));
  const pendientes = (await fs.readdir(carpeta)).filter((f) => f.endsWith('.sql') && !aplicadas.has(f)).sort();

  for (const nombre of pendientes) {
    const sql = await fs.readFile(path.join(carpeta, nombre), 'utf8');
    await tx(async (db) => {
      await db.query(sql);
      await db.query('INSERT INTO migraciones (nombre) VALUES ($1)', [nombre]);
    });
    console.log(`✔ ${nombre}`);
  }
  console.log(pendientes.length ? `✔ ${pendientes.length} migración(es) aplicada(s)` : '✔ No hay migraciones pendientes');
} catch (err) {
  console.error('✖ Falló la migración:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
