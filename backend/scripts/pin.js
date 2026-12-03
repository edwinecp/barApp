// Si se pierde el PIN del administrador:  npm run pin -- Administrador 482913
import 'dotenv/config';
import { pool, query } from '../src/db.js';
import { cifrarPin } from '../src/pin.js';

const [nombre, pin] = process.argv.slice(2);
try {
  const { rows } = await query('SELECT id FROM usuarios WHERE lower(nombre) = lower($1) AND activo', [nombre ?? '']);
  if (rows.length !== 1) throw new Error('Uso: npm run pin -- "Nombre del usuario" PIN (el nombre debe ser de un solo usuario activo)');
  await query('UPDATE usuarios SET pin_hash = $2, pin_version = pin_version + 1 WHERE id = $1', [rows[0].id, await cifrarPin(pin, rows[0].id)]);
  console.log(`✔ PIN de ${nombre} cambiado; sus sesiones abiertas se cerraron`);
} catch (err) {
  console.error('✖', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
