import fs from 'node:fs';
import pg from 'pg';

// Devolver NUMERIC y COUNT como números de JavaScript (no como texto)
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));
// DATE como texto "2026-11-29": convertirla a Date la corre de día por la zona horaria
pg.types.setTypeParser(1082, (v) => v);

export const esquema = process.env.DB_SCHEMA || 'bar_app';

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase firma con su propia autoridad (vence en abril de 2031): con ella se comprueba que de verdad es su servidor
  ssl: process.env.DB_SSL === 'true' ? { ca: fs.readFileSync(new URL('../certs/supabase-ca-2021.crt', import.meta.url), 'utf8') } : undefined,
  // Todas las tablas viven en su propio esquema (la base es compartida con Futarix).
  // Sin "public" en la ruta: así un DROP nunca puede tocar tablas de otro proyecto.
  options: `-c search_path=${esquema}`,
});

// Si se corta una conexión en reposo, el pool la reemplaza; sin este aviso, Node tumbaría todo el servidor
pool.on('error', (e) => console.error('Conexión con la base perdida:', e.message));

export const query = (text, params) => pool.query(text, params);

// Ejecuta varias consultas dentro de una transacción
export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Zona horaria del bar. El pooler de Supabase no deja fijarla en la sesión (queda en UTC),
// así que las consultas por fecha convierten: (creado_en AT TIME ZONE ZONA)::date
export const ZONA = 'America/Bogota';

// La "noche" de un momento es el día en que empezó, contando hasta las 6 a. m.:
// un turno abierto a la 1 a. m. pertenece a la noche anterior.
export const nocheDe = (fecha) => `((${fecha} AT TIME ZONE '${ZONA}') - interval '6 hours')::date`;
export const NOCHE = nocheDe('t.abierto_en'); // la de un turno (alias t)
