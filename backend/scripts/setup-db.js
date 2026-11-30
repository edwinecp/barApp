// Crea las tablas y carga los datos de prueba.
// ATENCIÓN: borra la información que haya en la base de datos.
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { esquema, pool } from '../src/db.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const carpetaDb = path.resolve(aqui, '../../db');

const usuarios = [
  // nombre, rol, PIN
  ['Administrador', 'admin', '1111'],
  ['Laura', 'cajero', '2222'],
  ['Carlos', 'mesero', '3333'],
  ['Andrés', 'bartender', '4444'],
];

const client = await pool.connect();
// Los .sql traen "SET search_path TO bar_app" para que correrlos a mano nunca toque public;
// aquí se cambia por el esquema configurado (DB_SCHEMA), así una base de pruebas no pisa la real.
const leer = async (archivo) =>
  (await fs.readFile(path.join(carpetaDb, archivo), 'utf8')).replace(/SET search_path TO bar_app;/g, `SET search_path TO "${esquema}";`);

try {
  // Con el bar funcionando esto borraría ventas reales: solo con --borrar-todo
  const hay = await client.query(`SELECT to_regclass('"${esquema}".cuentas') IS NOT NULL AS existe`);
  if (hay.rows[0].existe && !process.argv.includes('--borrar-todo')) {
    const { rows } = await client.query(`SELECT count(*) FROM "${esquema}".cuentas`);
    if (rows[0].count > 0) {
      throw new Error(
        `el esquema "${esquema}" tiene ${rows[0].count} cuentas registradas y esto las BORRARÍA. ` +
          'Si de verdad quieres empezar de cero: npm run db:setup -- --borrar-todo',
      );
    }
  }
  await client.query(`CREATE SCHEMA IF NOT EXISTS "${esquema}"`);
  await client.query(await leer('schema.sql'));
  await client.query(await leer('seed.sql'));
  for (const [nombre, rol, pin] of usuarios) {
    await client.query('INSERT INTO usuarios (nombre, rol, pin_hash) VALUES ($1, $2, $3)', [
      nombre,
      rol,
      await bcrypt.hash(pin, 10),
    ]);
  }
  // schema.sql ya trae todos los cambios: marcar las migraciones existentes como aplicadas
  const migraciones = (await fs.readdir(path.join(carpetaDb, 'migraciones'))).filter((f) => f.endsWith('.sql'));
  for (const nombre of migraciones) await client.query('INSERT INTO migraciones (nombre) VALUES ($1)', [nombre]);

  console.log('✔ Base de datos lista. PINs de prueba:');
  for (const [nombre, rol, pin] of usuarios) console.log(`   ${pin}  ${nombre} (${rol})`);
} catch (err) {
  console.error('✖ No se pudo preparar la base de datos:', err.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
