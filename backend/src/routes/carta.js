import { Router } from 'express';
import { query, tx } from '../db.js';
import { auth } from '../auth.js';
import { httpError, avisar } from '../errores.js';
import { precioCon, promosVigentes } from '../promos.js';
import { DE_PRODUCTO } from './insumos.js';

const router = Router();
const soloAdmin = auth(['admin']);

// Costo de un producto según su receta (solo lo ve el admin), en pesos enteros: el costo se guarda por ml
// ($160.000 / 750 = 213,3333) y al multiplicar de vuelta sobran centavos. costo = NULL si no tiene receta.
const COSTO = `,
  (SELECT ROUND(SUM(r.cantidad * i.costo_unidad)) FROM recetas r JOIN insumos i ON i.id = r.insumo_id
   WHERE r.producto_id = p.id) AS costo`;

// Stock propio de un producto directo (su insumo 1 a 1). Solo para el admin.
const STOCK = `
  LEFT JOIN LATERAL (
    SELECT i.id AS insumo_id, i.stock_actual, i.stock_minimo, i.contenido, i.unidad, i.costo_unidad
    FROM recetas r JOIN insumos i ON i.id = r.insumo_id
    WHERE r.producto_id = p.id AND p.tipo = 'directo' AND NOT r.acompanante LIMIT 1
  ) s ON true`;

// Cubetazos, cajas y combos: preparados hechos solo de botellas o unidades enteras de otros productos.
// contiene = "6 × Heineken"; alcanza = cuántos se pueden vender con el stock de hoy. NULL si lleva otros insumos.
const PAQUETE = `
  LEFT JOIN LATERAL (
    SELECT string_agg(ROUND(r.cantidad / COALESCE(i.contenido, 1)) || ' × ' || i.nombre, ' + ' ORDER BY i.nombre) AS contiene,
           GREATEST(MIN(FLOOR(i.stock_actual / r.cantidad)), 0) AS alcanza
    FROM recetas r JOIN insumos i ON i.id = r.insumo_id
    WHERE r.producto_id = p.id AND p.tipo = 'preparado'
    HAVING bool_and(${DE_PRODUCTO} AND r.cantidad % COALESCE(i.contenido, 1) = 0)
  ) q ON true`;
// Acompañantes de una botella: incluye = '2 Gatorade + 1 Agua'. Solo para el admin.
const INCLUYE = `,
  (SELECT string_agg(trim_scale(r.cantidad) || ' ' || i.nombre, ' + ' ORDER BY i.nombre) FROM recetas r JOIN insumos i ON i.id = r.insumo_id
   WHERE r.producto_id = p.id AND r.acompanante) AS incluye`;
const CATEGORIA_PAQUETES = 'Cubetazos y cajas';

// El insumo de un producto directo (o undefined si es preparado)
async function insumoDirecto(db, productoId) {
  const { rows } = await db.query(
    `SELECT i.* FROM productos p JOIN recetas r ON r.producto_id = p.id JOIN insumos i ON i.id = r.insumo_id
     WHERE p.id = $1 AND p.tipo = 'directo' AND NOT r.acompanante LIMIT 1`,
    [productoId],
  );
  return rows[0];
}

const positivo = (v, mensaje) => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw httpError(400, mensaje);
  return n;
};

// GET /api/carta → categorías con sus productos activos
// GET /api/carta?todos=1 (admin) → incluye los productos desactivados
router.get('/', auth(), async (req, res) => {
  const todos = req.query.todos === '1' && req.user.rol === 'admin';
  const categorias = (await query('SELECT id, nombre, orden FROM categorias ORDER BY orden, nombre')).rows;
  const productos = (
    await query(
      `SELECT p.id, p.categoria_id, p.nombre, p.precio, p.activo, p.tipo,
              (extract(epoch FROM p.foto_actualizada) * 1000)::bigint AS foto_v
              ${todos ? `${COSTO}${INCLUYE}, s.*, q.*` : ''}
       FROM productos p ${todos ? STOCK + PAQUETE : 'WHERE p.activo'} ORDER BY p.nombre`,
    )
  ).rows;
  // Promo vigente: el precio especial y el nombre (la toma de pedido muestra el precio tachado)
  const promos = await promosVigentes({ query });
  for (const p of productos) {
    const { precio, promo } = precioCon(p, promos);
    if (promo) p.promo = { nombre: promo.nombre, precio, dos_por_uno: Boolean(promo.dos_por_uno) };
  }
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

const insumoRepetido = (e) => {
  if (e.code === '23505') throw httpError(400, 'Ya existe otro producto o insumo con ese nombre');
  throw e;
};

// POST /api/carta/productos  { nombre, categoria_id, precio, tipo: 'directo'|'preparado', contenido? }
// Un producto directo crea su propio stock: en ml si es botella (contenido = ml), o en unidades.
router.post('/productos', soloAdmin, async (req, res) => {
  const { categoria_id, precio } = req.body ?? {};
  const tipo = req.body?.tipo ?? 'directo';
  const nombre = req.body?.nombre?.trim();
  if (!nombre) throw httpError(400, 'Escribe el nombre del producto');
  if (!categoria_id) throw httpError(400, 'Elige la categoría');
  if (precio === undefined || precio === '' || !precioValido(precio)) throw httpError(400, 'El precio no es válido');
  if (!['directo', 'preparado'].includes(tipo)) throw httpError(400, 'Tipo de producto inválido');
  const contenido = positivo(req.body?.contenido, 'Los ml de la botella no son válidos');
  if (contenido === 0) throw httpError(400, 'Los ml de la botella no son válidos');

  const producto = await tx(async (db) => {
    const { rows } = await db
      .query('INSERT INTO productos (categoria_id, nombre, precio, tipo) VALUES ($1, $2, $3, $4) RETURNING *', [
        categoria_id,
        nombre,
        Number(precio),
        tipo,
      ])
      .catch((e) => duplicado(e, 'Ya existe ese producto'));
    if (tipo === 'directo') {
      const ins = await db
        .query(
          `INSERT INTO insumos (nombre, unidad, contenido, stock_minimo) VALUES ($1, $2, $3, $4) RETURNING id`,
          [nombre, contenido ? 'ml' : 'unidad', contenido ?? null, contenido ? contenido * 2 : 6],
        )
        .catch(insumoRepetido);
      await db.query('INSERT INTO recetas (producto_id, insumo_id, cantidad) VALUES ($1, $2, $3)', [
        rows[0].id,
        ins.rows[0].id,
        contenido ?? 1,
      ]);
    }
    return rows[0];
  });
  avisar(req, 'carta:update');
  res.status(201).json(producto);
});

// POST /api/carta/productos/:id/paquete  { nombre, unidades, precio }
// Crea un cubetazo o caja de un producto directo: se vende como uno y descuenta N del mismo stock.
// Va en su propia categoría para que un happy hour o 2x1 de "Cervezas" no le aplique sin querer.
router.post('/productos/:id/paquete', soloAdmin, async (req, res) => {
  const nombre = req.body?.nombre?.trim();
  const unidades = Number(req.body?.unidades);
  const { precio } = req.body ?? {};
  if (!nombre) throw httpError(400, 'Escribe el nombre');
  if (!Number.isInteger(unidades) || unidades < 2) throw httpError(400, 'Debe traer al menos 2 unidades');
  if (precio === undefined || precio === null || precio === '' || !precioValido(precio)) throw httpError(400, 'El precio no es válido');

  const paquete = await tx(async (db) => {
    const ins = await insumoDirecto(db, req.params.id);
    if (!ins) throw httpError(400, 'Solo se arman con productos que se venden por botella o unidad');
    await db.query(
      `INSERT INTO categorias (nombre, orden)
       SELECT $2, c.orden FROM productos p JOIN categorias c ON c.id = p.categoria_id WHERE p.id = $1
       ON CONFLICT (nombre) DO NOTHING`,
      [req.params.id, CATEGORIA_PAQUETES],
    );
    const { rows } = await db.query(
      `INSERT INTO productos (categoria_id, nombre, precio, tipo)
       SELECT id, $1, $2, 'preparado' FROM categorias WHERE nombre = $3 RETURNING *`,
      [nombre, Number(precio), CATEGORIA_PAQUETES],
    );
    await db.query('INSERT INTO recetas (producto_id, insumo_id, cantidad) VALUES ($1, $2, $3)', [
      rows[0].id,
      ins.id,
      unidades * (ins.contenido ?? 1),
    ]);
    return rows[0];
  });
  avisar(req, 'carta:update');
  res.status(201).json(paquete);
});

// PATCH /api/carta/productos/:id  { nombre?, categoria_id?, precio?, activo?, contenido?, costo?, stock_minimo? }
// Nunca se borran productos: se desactivan (las ventas pasadas los siguen usando).
// En productos directos: costo y stock_minimo van por botella/unidad; contenido = ml de la botella.
router.patch('/productos/:id', soloAdmin, async (req, res) => {
  const { categoria_id, precio, activo } = req.body ?? {};
  if (!precioValido(precio) || precio === '') throw httpError(400, 'El precio no es válido');
  const costo = positivo(req.body?.costo, 'El costo no es válido');
  const minimo = positivo(req.body?.stock_minimo, 'El stock mínimo no es válido');
  const contenido = positivo(req.body?.contenido, 'Los ml de la botella no son válidos');
  if (contenido === 0) throw httpError(400, 'Los ml de la botella no son válidos');

  const producto = await tx(async (db) => {
    const { rows } = await db
      .query(
        `UPDATE productos SET
           nombre = COALESCE($2, nombre),
           categoria_id = COALESCE($3, categoria_id),
           precio = COALESCE($4, precio),
           activo = COALESCE($5, activo)
         WHERE id = $1 RETURNING *`,
        [req.params.id, req.body?.nombre?.trim() || null, categoria_id ?? null, precio ?? null, activo ?? null],
      )
      .catch((e) => duplicado(e, 'Ya existe ese producto'));
    if (!rows[0]) throw httpError(404, 'Producto no encontrado');

    const ins = await insumoDirecto(db, rows[0].id);
    if (!ins) {
      if (costo !== undefined || minimo !== undefined || contenido !== undefined) {
        throw httpError(400, 'Este producto es preparado: su costo sale de la receta');
      }
      return rows[0];
    }
    // Cambiar los ml de la botella cambiaría cuántas botellas representa el stock ya registrado
    if (contenido !== undefined && contenido !== ins.contenido) {
      if (!ins.contenido) throw httpError(400, 'Este producto se cuenta por unidades, no por botellas');
      const usado = await db.query('SELECT 1 FROM movimientos_inv WHERE insumo_id = $1 LIMIT 1', [ins.id]);
      if (usado.rowCount) throw httpError(400, 'No se pueden cambiar los ml de la botella: ya tiene movimientos de inventario');
    }
    const porUnidad = contenido ?? ins.contenido ?? 1; // ml por botella, o 1 si va por unidades
    await db
      .query(
        `UPDATE insumos SET nombre = $2, contenido = COALESCE($3, contenido),
           costo_unidad = COALESCE($4, costo_unidad), stock_minimo = COALESCE($5, stock_minimo)
         WHERE id = $1`,
        [ins.id, rows[0].nombre, contenido ?? null, costo !== undefined ? costo / porUnidad : null, minimo !== undefined ? minimo * porUnidad : null],
      )
      .catch(insumoRepetido);
    if (contenido !== undefined) {
      await db.query('UPDATE recetas SET cantidad = $2 WHERE producto_id = $1', [rows[0].id, contenido]);
    }
    return rows[0];
  });
  avisar(req, 'carta:update');
  res.json(producto);
});

// GET /api/carta/productos/:id/receta → [{ insumo_id, nombre, unidad, cantidad, costo_unidad, acompanante }]
router.get('/productos/:id/receta', soloAdmin, async (req, res) => {
  const { rows } = await query(
    `SELECT r.insumo_id, i.nombre, i.unidad, i.contenido, r.cantidad, i.costo_unidad, r.acompanante
     FROM recetas r JOIN insumos i ON i.id = r.insumo_id
     WHERE r.producto_id = $1 ORDER BY i.nombre`,
    [req.params.id],
  );
  res.json(rows);
});

// PUT /api/carta/productos/:id/receta  { items: [{ insumo_id, cantidad }] }  → reemplaza la receta completa
router.put('/productos/:id/receta', soloAdmin, async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : null;
  if (!items) throw httpError(400, 'Envía la lista de insumos de la receta');
  if (items.some((it) => !Number.isInteger(Number(it.insumo_id)) || !(Number(it.cantidad) > 0))) {
    throw httpError(400, 'Cada insumo de la receta necesita una cantidad mayor que 0');
  }
  if (new Set(items.map((it) => Number(it.insumo_id))).size !== items.length) {
    throw httpError(400, 'Un insumo está repetido en la receta');
  }
  await tx(async (db) => {
    const { rows } = await db.query('SELECT tipo FROM productos WHERE id = $1', [req.params.id]);
    if (!rows[0]) throw httpError(404, 'Producto no encontrado');
    if (rows[0].tipo === 'directo') throw httpError(400, 'Este producto se vende tal cual: no lleva receta');
    await db.query('DELETE FROM recetas WHERE producto_id = $1', [req.params.id]);
    for (const it of items) {
      await db
        .query('INSERT INTO recetas (producto_id, insumo_id, cantidad) VALUES ($1, $2, $3)', [
          req.params.id,
          Number(it.insumo_id),
          Number(it.cantidad),
        ])
        .catch((e) => {
          if (e.code === '23503') throw httpError(400, 'Uno de los insumos no existe');
          throw e;
        });
    }
  });
  res.json({ ok: true });
});

// PUT /api/carta/productos/:id/acompanantes  { items: [{ insumo_id, cantidad }] }
// Lo que se sirve con una botella sin cobrarlo (ej. 2 Gatorade): reemplaza la lista y se descuenta al vender.
router.put('/productos/:id/acompanantes', soloAdmin, async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : null;
  if (!items) throw httpError(400, 'Envía la lista de acompañantes');
  if (items.some((it) => !Number.isInteger(Number(it.insumo_id)) || !(Number(it.cantidad) > 0))) {
    throw httpError(400, 'Cada acompañante necesita una cantidad mayor que 0');
  }
  if (new Set(items.map((it) => Number(it.insumo_id))).size !== items.length) throw httpError(400, 'Un acompañante está repetido');
  await tx(async (db) => {
    const propio = await insumoDirecto(db, req.params.id);
    if (!propio) throw httpError(400, 'Solo los productos que se venden tal cual (botellas, cervezas…) llevan acompañante');
    if (items.some((it) => Number(it.insumo_id) === propio.id)) throw httpError(400, 'El producto no puede ser su propio acompañante');
    await db.query('DELETE FROM recetas WHERE producto_id = $1 AND acompanante', [req.params.id]);
    for (const it of items) {
      await db
        .query('INSERT INTO recetas (producto_id, insumo_id, cantidad, acompanante) VALUES ($1, $2, $3, true)', [
          req.params.id,
          Number(it.insumo_id),
          Number(it.cantidad),
        ])
        .catch((e) => {
          if (e.code === '23503') throw httpError(400, 'Uno de los acompañantes no existe');
          throw e;
        });
    }
  });
  avisar(req, 'carta:update');
  res.json({ ok: true });
});

// PUT /api/carta/productos/:id/foto { imagen: 'data:image/jpeg;base64,...' }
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
