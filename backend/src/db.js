import pg from 'pg';

// Devolver NUMERIC y COUNT como números de JavaScript (no como texto)
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

const esquema = process.env.DB_SCHEMA || 'bar_app';

export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase exige SSL; su certificado no está en el almacén de Node
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

// Todas las tablas viven en su propio esquema (la base es compartida con Futarix).
// Sin "public" en la ruta: así un DROP nunca puede tocar tablas de otro proyecto.
pool.on('connect', (client) => client.query(`SET search_path TO "${esquema}"`));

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
