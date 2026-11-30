import { Router } from 'express';
import { query } from '../db.js';
import { auth } from '../auth.js';
import { httpError, avisar } from '../errores.js';

const router = Router();
const soloAdmin = auth(['admin']);

// GET /api/carta → categorías con sus productos activos
// GET /api/carta?todos=1 (admin) → incluye los productos desactivados
router.get('/', auth(), async (req, res) => {
  const todos = req.query.todos === '1' && req.user.rol === 'admin';
  const categorias = (await query('SELECT id, nombre, orden FROM categorias ORDER BY orden, nombre')).rows;
  const productos = (
    await query(
      `SELECT id, categoria_id, nombre, precio, activo,
              (extract(epoch FROM foto_actualizada) * 1000)::bigint AS foto_v
       FROM productos ${todos ? '' : 'WHERE activo'} ORDER BY nombre`,
    )
  ).rows;
  res.json(
    categorias.map((c) => ({ ...c, productos: productos.filter((p) => p.categoria_id === c.id) })),
  );
});

const precioValido = (v) => v === undefined || (Number.isFinite(Number(v)) && Number(v) >= 0);
const duplicado = (e, mensaje) => {
  if (e.code === '23505') throw httpError(400, mensaje);
  if (e.code === '23503') throw httpError(400, 'La categoría no existe');
  throw e;
};

// POST /api/carta/categorias  { nombre }
router.post('/categorias', soloAdmin, async (req, res) => {
  const nombre = req.body?.nombre?.trim();
  if (!nombre) throw httpError(400, 'Escribe el nombre de la categoría');
  const { rows } = await query(
    'INSERT INTO categorias (nombre, orden) VALUES ($1, (SELECT COALESCE(MAX(orden), 0) + 1 FROM categorias)) RETURNING *',
    [nombre],
  ).catch((e) => duplicado(e, 'Ya existe una categoría con ese nombre'));
  avisar(req, 'carta:update');
  res.status(201).json(rows[0]);
});

// PATCH /api/carta/categorias/:id  { nombre?, orden? }
router.patch('/categorias/:id', soloAdmin, async (req, res) => {
  const { nombre, orden } = req.body ?? {};
  const { rows } = await query(
    'UPDATE categorias SET nombre = COALESCE($2, nombre), orden = COALESCE($3, orden) WHERE id = $1 RETURNING *',
    [req.params.id, nombre?.trim() || null, orden ?? null],
  ).catch((e) => duplicado(e, 'Ya existe una categoría con ese nombre'));
  if (!rows[0]) throw httpError(404, 'Categoría no encontrada');
  avisar(req, 'carta:update');
  res.json(rows[0]);
});

// POST /api/carta/productos  { nombre, categoria_id, precio }
router.post('/productos', soloAdmin, async (req, res) => {
  const { categoria_id, precio } = req.body ?? {};
  const nombre = req.body?.nombre?.trim();
  if (!nombre) throw httpError(400, 'Escribe el nombre del producto');
  if (!categoria_id) throw httpError(400, 'Elige la categoría');
  if (precio === undefined || precio === '' || !precioValido(precio)) throw httpError(400, 'El precio no es válido');
  const { rows } = await query(
    'INSERT INTO productos (categoria_id, nombre, precio) VALUES ($1, $2, $3) RETURNING *',
    [categoria_id, nombre, Number(precio)],
  ).catch((e) => duplicado(e, 'Ya existe ese producto'));
  avisar(req, 'carta:update');
  res.status(201).json(rows[0]);
});

// PATCH /api/carta/productos/:id  { nombre?, categoria_id?, precio?, activo? }
// Nunca se borran productos: se desactivan (las ventas pasadas los siguen usando).
router.patch('/productos/:id', soloAdmin, async (req, res) => {
  const { categoria_id, precio, activo } = req.body ?? {};
  if (!precioValido(precio) || precio === '') throw httpError(400, 'El precio no es válido');
  const { rows } = await query(
    `UPDATE productos SET
       nombre = COALESCE($2, nombre),
       categoria_id = COALESCE($3, categoria_id),
       precio = COALESCE($4, precio),
       activo = COALESCE($5, activo)
     WHERE id = $1 RETURNING *`,
    [req.params.id, req.body?.nombre?.trim() || null, categoria_id ?? null, precio ?? null, activo ?? null],
  ).catch((e) => duplicado(e, 'Ya existe ese producto'));
  if (!rows[0]) throw httpError(404, 'Producto no encontrado');
  avisar(req, 'carta:update');
  res.json(rows[0]);
});

// PUT /api/carta/productos/:id/foto  { imagen: 'data:image/jpeg;base64,...' }
// El navegador ya la recorta y comprime; aquí solo se valida tipo y tamaño.
router.put('/productos/:id/foto', soloAdmin, async (req, res) => {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(req.body?.imagen ?? '');
  if (!m) throw httpError(400, 'La foto debe ser una imagen JPEG');
  const bytes = Buffer.from(m[1], 'base64');
  if (bytes.length > 60_000) throw httpError(400, 'La foto es muy pesada');
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw httpError(400, 'La foto debe ser una imagen JPEG');
  const { rowCount } = await query('UPDATE productos SET foto = $2, foto_actualizada = now() WHERE id = $1', [
    req.params.id,
    bytes,
  ]);
  if (!rowCount) throw httpError(404, 'Producto no encontrado');
  avisar(req, 'carta:update');
  res.json({ ok: true });
});

// DELETE /api/carta/productos/:id/foto → quita la foto (el producto sigue igual)
router.delete('/productos/:id/foto', soloAdmin, async (req, res) => {
  await query('UPDATE productos SET foto = NULL, foto_actualizada = NULL WHERE id = $1', [req.params.id]);
  avisar(req, 'carta:update');
  res.json({ ok: true });
});

// GET /api/carta/productos/:id/foto?v=… → la imagen. Sin sesión: un <img> no envía el token,
// y la foto de un producto no es información privada. ?v cambia con cada foto nueva, así se cachea para siempre.
router.get('/productos/:id/foto', async (req, res) => {
  const { rows } = await query('SELECT foto FROM productos WHERE id = $1 AND foto IS NOT NULL', [req.params.id]);
  if (!rows[0]) throw httpError(404, 'Sin foto');
  res.set('Cache-Control', 'public, max-age=31536000, immutable').type('jpeg').send(rows[0].foto);
});

export default router;
