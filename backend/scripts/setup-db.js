// Crea las tablas y carga los datos de prueba.
// ATENCIÓN: borra la información que haya en la base de datos.
import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool } from '../src/db.js';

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

try {
  await client.query(await fs.readFile(path.join(carpetaDb, 'schema.sql'), 'utf8'));
  await client.query(await fs.readFile(path.join(carpetaDb, 'seed.sql'), 'utf8'));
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
