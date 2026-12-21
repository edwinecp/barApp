import { Router } from 'express';
import { query, tx } from '../db.js';
import { auth } from '../auth.js';
import { httpError, avisar } from '../errores.js';
import { cobrables, precioCon, promosVigentes } from '../promos.js';

const router = Router();
const ABIERTAS = ['abierta', 'por_cobrar'];
const METODOS = ['efectivo', 'tarjeta', 'nequi', 'daviplata', 'transferencia'];
const atienden = auth(['admin', 'cajero', 'mesero', 'bartender']);
// El mesero solo toca sus propias cuentas y no las cambia después de pedida la cuenta
const LIMITADOS = ['mesero'];
const cobran = auth(['admin', 'cajero']);

// Trae una cuenta con sus ítems, pagos y total
async function cargarCuenta(id, db = { query }) {
  const { rows } = await db.query(
    `SELECT c.*, m.nombre AS mesa_nombre, s.nombre AS salon_nombre, u.nombre AS mesero_nombre, pp.nombre AS pedida_por_nombre
     FROM cuentas c
     JOIN salones s ON s.id = c.salon_id
     LEFT JOIN cuentas pc ON pc.id = c.cuenta_padre_id
     LEFT JOIN mesas m ON m.id = COALESCE(c.mesa_id, pc.mesa_id)  -- un cliente de la mesa muestra la mesa
     LEFT JOIN usuarios u ON u.id = c.mesero_id
     LEFT JOIN usuarios pp ON pp.id = c.pedida_por
     WHERE c.id = $1`,
    [id],
  );
  const cuenta = rows[0];
  if (!cuenta) throw httpError(404, 'Cuenta no encontrada');

  cuenta.items = (
    await db.query(
      `SELECT pi.id, pi.producto_id, p.nombre, pi.cantidad, pi.precio_unit, pi.precio_lista, pi.nota, pi.estado,
              pi.cortesia_motivo, pi.creado_en
       FROM pedido_items pi JOIN productos p ON p.id = pi.producto_id
       WHERE pi.cuenta_id = $1 ORDER BY pi.creado_en, pi.id`,
      [id],
    )
  ).rows;
  cuenta.pagos = (
    await db.query('SELECT metodo, monto, propina, creado_en FROM pagos WHERE cuenta_id = $1 ORDER BY id', [id])
  ).rows;
  cuenta.subtotal = cuenta.items
    .filter((i) => i.estado !== 'anulado')
    .reduce((suma, i) => suma + i.cantidad * i.precio_unit, 0);
  cuenta.descuento = montoDescuento(cuenta, cuenta.subtotal);
  cuenta.total = cuenta.subtotal - cuenta.descuento;
  // Las cuentas abiertas de la misma mesa: la principal y la de cada cliente (o cuenta aparte)
  cuenta.clientes = (
    await db.query(
      `SELECT c.id, c.nombre_cliente, c.estado, c.cuenta_padre_id IS NULL AS principal,
              COALESCE((SELECT SUM(cantidad * precio_unit) FROM pedido_items WHERE cuenta_id = c.id AND estado <> 'anulado'), 0) AS total
       FROM cuentas c WHERE (c.id = $1 OR c.cuenta_padre_id = $1) AND c.estado IN ('abierta', 'por_cobrar') ORDER BY c.id`,
      [cuenta.cuenta_padre_id ?? cuenta.id],
    )
  ).rows;
  return cuenta;
}

// El % se recalcula con cada ronda nueva; un valor fijo nunca pasa del subtotal
function montoDescuento(cuenta, subtotal) {
  if (!cuenta.descuento_tipo) return 0;
  const monto = cuenta.descuento_tipo === 'porcentaje' ? Math.round((subtotal * cuenta.descuento_valor) / 100) : cuenta.descuento_valor;
  return Math.min(monto, subtotal);
}

// Bloquea la cuenta para modificarla y verifica que siga abierta.
// Un mesero solo toca las mesas que abrió él (caja y admin, todas).
async function cuentaAbierta(db, id, usuario) {
  const { rows } = await db.query('SELECT id, estado, mesero_id FROM cuentas WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) throw httpError(404, 'Cuenta no encontrada');
  if (!ABIERTAS.includes(rows[0].estado)) throw httpError(400, 'La cuenta ya está cerrada');
  if (LIMITADOS.includes(usuario?.rol) && rows[0].mesero_id !== usuario.id) throw httpError(403, 'Esta mesa la atiende otro mesero');
  return rows[0];
}

// POST /api/cuentas  { mesa_id, nombre_cliente?, items }  — siempre en una mesa que ya existe
// La cuenta nace con su primer pedido: tocar una mesa y no pedir nada no la ocupa.
router.post('/', atienden, async (req, res) => {
  const { mesa_id } = req.body ?? {};
  const nombre = req.body?.nombre_cliente?.trim() || null;
  const items = leerItems(req.body);
  if (req.body?.cuenta_padre_id) {
    const id = await tx((db) => nuevoCliente(db, req.body.cuenta_padre_id, nombre, items, req.user));
    avisar(req, 'mesas:update', 'barra:update');
    return res.status(201).json(await cargarCuenta(id));
  }
  if (!mesa_id) throw httpError(400, 'Elige la mesa');

  const id = await tx(async (db) => {
    const { rows } = await db.query(
      `SELECT m.salon_id, s.solo_caja FROM mesas m JOIN salones s ON s.id = m.salon_id
       WHERE m.id = $1 AND m.activa AND s.activo`,
      [mesa_id],
    );
    if (!rows[0]) throw httpError(400, 'La mesa no está disponible');
    const salonId = rows[0].salon_id;
    soloSuSalon(req.user, rows[0]);
    // La cuenta queda en el turno abierto. FOR SHARE: si en este instante están cerrando la caja,
    // espera; y si la cerraron, no encuentra turno y no abre la cuenta.
    let cuenta = (
      await db.query(
        `INSERT INTO cuentas (salon_id, mesa_id, nombre_cliente, mesero_id, turno_id)
         SELECT $1, $2, $3, $4, t.id FROM turnos t WHERE t.cerrado_en IS NULL FOR SHARE
         ON CONFLICT (mesa_id) WHERE mesa_id IS NOT NULL AND estado IN ('abierta','por_cobrar') DO NOTHING
         RETURNING id`,
        [salonId, mesa_id, nombre, req.user.id],
      )
    ).rows[0];
    if (!cuenta) {
      // Otro mesero abrió la mesa mientras se tomaba este pedido: se suma a esa cuenta
      cuenta = (await db.query("SELECT id FROM cuentas WHERE mesa_id = $1 AND estado IN ('abierta','por_cobrar')", [mesa_id])).rows[0];
    }
    if (!cuenta) throw httpError(400, 'La caja no está abierta');
    await agregarItems(db, cuenta.id, items, req.user.id, req.user.rol);
    // Si la mesa estaba reservada para esta hora, el cliente llegó
    if (mesa_id) {
      await db.query(
        `UPDATE reservas SET estado = 'llego' WHERE mesa_id = $1 AND estado = 'pendiente'
           AND now() BETWEEN fecha_hora - interval '30 minutes' AND fecha_hora + interval '1 hour'`,
        [mesa_id],
      );
    }
    return cuenta.id;
  });
  avisar(req, 'mesas:update', 'barra:update');
  res.status(201).json(await cargarCuenta(id));
});

// Varios clientes en una mesa: cada uno tiene su cuenta (hija de la de la mesa), sus pedidos y se cobra aparte.
// Nace con su primer pedido, como cualquier cuenta. La atiende el mismo mesero de la mesa.
async function nuevoCliente(db, padreId, nombre, items, usuario) {
  if (!nombre) throw httpError(400, 'Escribe el nombre del cliente');
  await cuentaAbierta(db, padreId, usuario);
  const padre = (await db.query('SELECT salon_id, mesa_id, mesero_id, turno_id FROM cuentas WHERE id = $1', [padreId])).rows[0];
  if (!padre.mesa_id) throw httpError(400, 'Los clientes se agregan desde la cuenta de la mesa');
  const { rows } = await db.query(
    `INSERT INTO cuentas (salon_id, nombre_cliente, mesero_id, turno_id, cuenta_padre_id)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [padre.salon_id, nombre.slice(0, 40), padre.mesero_id, padre.turno_id, padreId],
  );
  await agregarItems(db, rows[0].id, items, usuario.id, usuario.rol);
  return rows[0].id;
}

// GET /api/cuentas/:id
router.get('/:id', auth(), async (req, res) => {
  res.json(await cargarCuenta(req.params.id));
});

// Registra una línea vendida y descuenta su inventario según la receta
// (sin receta no descuenta; el stock puede quedar negativo)
async function venderLinea(db, { cuenta, producto, cantidad, precio, promoId, nota, usuario }) {
  const item = await db.query(
    // costo_unit: el costo de la receta queda congelado al vender, igual que el precio
    `INSERT INTO pedido_items (cuenta_id, producto_id, cantidad, precio_unit, nota, creado_por, costo_unit,
                               precio_lista, promocion_id)
     VALUES ($1, $2, $3, $4, $5, $6,
             (SELECT ROUND(SUM(r.cantidad * i.costo_unidad), 2) FROM recetas r
              JOIN insumos i ON i.id = r.insumo_id WHERE r.producto_id = $2),
             $7, $8)
     RETURNING id`,
    [cuenta, producto.id, cantidad, precio, nota, usuario, producto.precio, promoId],
  );
  await db.query(
    `WITH r AS (SELECT insumo_id, cantidad * $2 AS total FROM recetas WHERE producto_id = $1),
          m AS (INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, referencia_id, usuario_id)
                SELECT insumo_id, 'venta', -total, $3, $4 FROM r)
     UPDATE insumos i SET stock_actual = i.stock_actual - r.total FROM r WHERE i.id = r.insumo_id`,
    [producto.id, cantidad, item.rows[0].id, usuario],
  );
}

// El mesero trabaja en el salón que eligió al entrar (y los que caja le sume)
function soloSuSalon(usuario, { salon_id: salonId }) {
  if (usuario.rol !== 'mesero') return;
  if (!usuario.salon_id) throw httpError(400, 'Elige primero el salón donde trabajas');
  if (!usuario.salones.includes(salonId)) throw httpError(403, 'Esa mesa es de otro salón');
}

function leerItems(body) {
  const items = Array.isArray(body?.items) ? body.items : [];
  if (!items.length) throw httpError(400, 'No hay productos para enviar');
  return items;
}

// Agrega una ronda a una cuenta abierta (dentro de una transacción)
async function agregarItems(db, cuentaId, items, usuario, rol) {
  const { estado } = await cuentaAbierta(db, cuentaId, { id: usuario, rol });
  // Pedida la cuenta, la mesa queda bloqueada para el mesero; solo caja puede agregar (y la reabre)
  if (estado === 'por_cobrar' && LIMITADOS.includes(rol)) throw httpError(400, 'Ya pidieron la cuenta de esta mesa: no se pueden agregar más pedidos');
  const promos = await promosVigentes(db); // el precio lo decide el servidor, con la hora del bar
  for (const it of items) {
    const cantidad = parseInt(it.cantidad, 10);
    if (!(cantidad > 0)) throw httpError(400, 'Cantidad inválida');
    const p = await db.query('SELECT id, categoria_id, precio FROM productos WHERE id = $1 AND activo', [it.producto_id]);
    if (!p.rows[0]) throw httpError(400, 'Uno de los productos ya no está disponible');
    const { precio, promo, dosPorUno } = precioCon(p.rows[0], promos);
    const linea = { cuenta: cuentaId, producto: p.rows[0], nota: it.nota?.trim() || null, usuario };
    // 2x1: se cobran las impares (3 → 2) y el resto queda en una línea a $0 con la promo, para el reporte
    const pagan = dosPorUno ? cobrables(cantidad) : cantidad;
    await venderLinea(db, { ...linea, cantidad: pagan, precio, promoId: dosPorUno ? null : (promo?.id ?? null) });
    if (pagan < cantidad) {
      const nota = [linea.nota, '2x1'].filter(Boolean).join(' · ');
      await venderLinea(db, { ...linea, nota, cantidad: cantidad - pagan, precio: 0, promoId: promo.id });
    }
  }
  // Si caja agrega otra ronda después de pedir la cuenta, vuelve a quedar abierta
  // y deja de estar impresa: la cuenta que tiene el mesero ya no está completa
  await db.query("UPDATE cuentas SET estado = 'abierta', impresa_en = NULL WHERE id = $1", [cuentaId]);
}

// POST /api/cuentas/:id/items  { items: [{ producto_id, cantidad, nota }] }
router.post('/:id/items', atienden, async (req, res) => {
  const items = leerItems(req.body);
  await tx((db) => agregarItems(db, req.params.id, items, req.user.id, req.user.rol));
  avisar(req, 'mesas:update', 'barra:update');
  res.status(201).json(await cargarCuenta(req.params.id));
});

// PUT /api/cuentas/:id/nombre  { nombre_cliente }  → el nombre del cliente en la misma mesa (vacío lo quita)
router.put('/:id/nombre', atienden, async (req, res) => {
  const nombre = req.body?.nombre_cliente?.trim().slice(0, 40) || null;
  await tx(async (db) => {
    const c = await cuentaAbierta(db, req.params.id, req.user);
    const { rows } = await db.query('SELECT mesa_id FROM cuentas WHERE id = $1', [c.id]);
    if (!rows[0].mesa_id && !nombre) throw httpError(400, 'Una cuenta sin mesa necesita el nombre del cliente');
    await db.query('UPDATE cuentas SET nombre_cliente = $2 WHERE id = $1', [c.id, nombre]);
  });
  avisar(req, 'mesas:update');
  res.json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/pedir-cuenta
router.post('/:id/pedir-cuenta', atienden, async (req, res) => {
  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id, req.user);
    await db.query("UPDATE cuentas SET estado = 'por_cobrar', pedida_por = $2, pedida_en = now() WHERE id = $1", [
      req.params.id,
      req.user.id,
    ]);
  });
  avisar(req, 'mesas:update');
  res.json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/reabrir → pidieron la cuenta por error: caja la deja abierta otra vez
// (quién la pidió queda guardado hasta que la vuelvan a pedir). También el auxiliar de barra.
router.post('/:id/reabrir', auth(['admin', 'cajero', 'bartender']), async (req, res) => {
  const { rowCount } = await query("UPDATE cuentas SET estado = 'abierta' WHERE id = $1 AND estado = 'por_cobrar'", [req.params.id]);
  if (!rowCount) throw httpError(400, 'Esta cuenta no está esperando cobro');
  avisar(req, 'mesas:update');
  res.json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/impresa → se imprimió para entregarla (la mesa se ve en verde).
// El auxiliar de barra también imprime, de cualquier salón (no cobra).
router.post('/:id/impresa', auth(['admin', 'cajero', 'bartender']), async (req, res) => {
  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id);
    await db.query('UPDATE cuentas SET impresa_en = now() WHERE id = $1', [req.params.id]);
  });
  avisar(req, 'mesas:update');
  res.json({ ok: true });
});

// POST /api/cuentas/:id/items/:itemId/anular  { motivo, cantidad? }
// cantidad: cuántas unidades de la línea se anulan (por defecto todas). Queda registrado quién y por qué (Reportes).
router.post('/:id/items/:itemId/anular', atienden, async (req, res) => {
  if (req.user.rol === 'bartender') throw httpError(403, 'El auxiliar de barra no anula productos: pídeselo a caja');
  const motivo = req.body?.motivo?.trim();
  if (!motivo) throw httpError(400, 'Escribe el motivo de la anulación');
  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id, req.user);
    const { rows } = await db.query(
      "SELECT id, cantidad, estado FROM pedido_items WHERE id = $1 AND cuenta_id = $2 AND estado <> 'anulado' FOR UPDATE",
      [req.params.itemId, req.params.id],
    );
    if (!rows[0]) throw httpError(404, 'Producto no encontrado en la cuenta');
    if (rows[0].estado !== 'pendiente' && LIMITADOS.includes(req.user.rol)) {
      throw httpError(403, 'Este producto ya salió de la barra: solo caja puede anularlo');
    }
    const k = req.body?.cantidad === undefined ? rows[0].cantidad : Number(req.body.cantidad);
    if (!Number.isInteger(k) || k < 1 || k > rows[0].cantidad) throw httpError(400, 'Cantidad a anular inválida');
    // Solo una parte: se separa en su propia línea y se anula esa
    const itemId = k < rows[0].cantidad ? await partirLinea(db, rows[0], k, req.params.id) : rows[0].id;
    await db.query(
      `UPDATE pedido_items SET estado = 'anulado', motivo_anulacion = $1, anulado_por = $3, anulado_en = now() WHERE id = $2`,
      [motivo, itemId, req.user.id],
    );
    await reponerStock(db, itemId, req.user.id, motivo);
    // Si no quedó nada, la cuenta se cierra y la mesa vuelve a estar libre
    await db.query(
      `UPDATE cuentas SET estado = 'anulada', cerrada_en = now()
       WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM pedido_items WHERE cuenta_id = $1 AND estado <> 'anulado')`,
      [req.params.id],
    );
  });
  avisar(req, 'mesas:update', 'barra:update');
  res.json(await cargarCuenta(req.params.id));
});

// Devolver al stock exactamente lo que descontó la venta (aunque la receta haya cambiado después)
async function reponerStock(db, itemId, usuarioId, motivo) {
  await db.query(
    `WITH v AS (SELECT insumo_id, -SUM(cantidad) AS total FROM movimientos_inv
                WHERE tipo = 'venta' AND referencia_id = $1 GROUP BY insumo_id),
          m AS (INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, referencia_id, usuario_id, motivo)
                SELECT insumo_id, 'anulacion', total, $1, $2, $3 FROM v)
     UPDATE insumos i SET stock_actual = i.stock_actual + v.total FROM v WHERE i.id = v.insumo_id`,
    [itemId, usuarioId, motivo],
  );
}

// POST /api/cuentas/:id/items/:itemId/devolver  { cantidad?, motivo, metodo }
// Devolución de algo ya pagado (vuelve sellado): la línea queda anulada con motivo "Devolución", el inventario vuelve,
// y la plata sale de la caja como un pago negativo (así bajan la venta de la noche y el % del mesero). Nada se borra.
// shortcut: solo mientras siga abierta la caja de esa venta; para noches cerradas habría que registrarla en la caja actual.
router.post('/:id/items/:itemId/devolver', cobran, async (req, res) => {
  if (req.user.rol === 'bartender') throw httpError(403, 'Las devoluciones las hace caja o el administrador');
  const motivo = String(req.body?.motivo ?? '').trim();
  if (!motivo) throw httpError(400, 'Escribe el motivo de la devolución');
  if (!METODOS.includes(req.body?.metodo)) throw httpError(400, 'Elige cómo se le devuelve la plata');
  await tx(async (db) => {
    const cuenta = (
      await db.query(
        `SELECT c.id, c.estado, t.cerrado_en FROM cuentas c JOIN turnos t ON t.id = c.turno_id WHERE c.id = $1 FOR UPDATE OF c`,
        [req.params.id],
      )
    ).rows[0];
    if (!cuenta) throw httpError(404, 'Cuenta no encontrada');
    if (cuenta.estado !== 'pagada') throw httpError(400, 'Solo se devuelve lo de una cuenta ya pagada (si no, anula el producto)');
    if (cuenta.cerrado_en) throw httpError(400, 'La caja de esa venta ya se cerró: la devolución se hace la misma noche');
    const item = (
      await db.query(
        "SELECT id, cantidad, estado, precio_unit FROM pedido_items WHERE id = $1 AND cuenta_id = $2 AND estado <> 'anulado' FOR UPDATE",
        [req.params.itemId, req.params.id],
      )
    ).rows[0];
    if (!item) throw httpError(404, 'Producto no encontrado en la cuenta');
    if (!(item.precio_unit > 0)) throw httpError(400, 'Ese producto no se cobró (cortesía o promo): no hay plata que devolver');
    const k = req.body?.cantidad === undefined ? item.cantidad : Number(req.body.cantidad);
    if (!Number.isInteger(k) || k < 1 || k > item.cantidad) throw httpError(400, 'Cantidad a devolver inválida');
    // Nunca se devuelve más de lo que quedó pagado (sin propinas), por si la cuenta tuvo descuento
    const { pagado } = (
      await db.query('SELECT COALESCE(SUM(monto - propina), 0) AS pagado FROM pagos WHERE cuenta_id = $1', [req.params.id])
    ).rows[0];
    const valor = Math.min(k * item.precio_unit, pagado);
    if (!(valor > 0)) throw httpError(400, 'Esa cuenta ya no tiene plata por devolver');
    const itemId = k < item.cantidad ? await partirLinea(db, item, k, req.params.id) : item.id;
    const texto = `Devolución: ${motivo}`.slice(0, 200);
    await db.query(
      `UPDATE pedido_items SET estado = 'anulado', motivo_anulacion = $1, anulado_por = $3, anulado_en = now() WHERE id = $2`,
      [texto, itemId, req.user.id],
    );
    await reponerStock(db, itemId, req.user.id, texto);
    await db.query('INSERT INTO pagos (cuenta_id, metodo, monto, propina, cobrado_por) VALUES ($1, $2, $3, 0, $4)', [
      req.params.id,
      req.body.metodo,
      -valor,
      req.user.id,
    ]);
  });
  avisar(req, 'mesas:update', 'turno:update');
  res.json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/items/:itemId/cortesia  { motivo } → el ítem queda a $0 (se consumió: el inventario no vuelve)
router.post('/:id/items/:itemId/cortesia', cobran, async (req, res) => {
  const motivo = req.body?.motivo?.trim();
  if (!motivo) throw httpError(400, 'Escribe el motivo de la cortesía');
  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id, req.user);
    const { rowCount } = await db.query(
      `UPDATE pedido_items SET precio_lista = COALESCE(precio_lista, precio_unit), precio_unit = 0,
              cortesia_motivo = $1, cortesia_por = $4, cortesia_en = now()
       WHERE id = $2 AND cuenta_id = $3 AND estado <> 'anulado' AND cortesia_motivo IS NULL AND precio_unit > 0`,
      [motivo, req.params.itemId, req.params.id, req.user.id],
    );
    if (!rowCount) throw httpError(400, 'Ese producto no se puede dar de cortesía (ya está a $0 o anulado)');
  });
  avisar(req, 'mesas:update');
  res.json(await cargarCuenta(req.params.id));
});

// PUT /api/cuentas/:id/descuento  { tipo: 'porcentaje'|'valor', valor, motivo }
router.put('/:id/descuento', cobran, async (req, res) => {
  const { tipo } = req.body ?? {};
  const valor = Number(req.body?.valor);
  const motivo = req.body?.motivo?.trim();
  if (!['porcentaje', 'valor'].includes(tipo)) throw httpError(400, 'Elige descuento por % o por valor');
  if (!(valor > 0) || (tipo === 'porcentaje' && valor > 100)) throw httpError(400, 'El descuento no es válido');
  if (!motivo) throw httpError(400, 'Escribe el motivo del descuento');
  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id, req.user);
    await db.query(
      `UPDATE cuentas SET descuento_tipo = $2, descuento_valor = $3, descuento_motivo = $4, descuento_por = $5 WHERE id = $1`,
      [req.params.id, tipo, valor, motivo, req.user.id],
    );
  });
  avisar(req, 'mesas:update');
  res.json(await cargarCuenta(req.params.id));
});

// DELETE /api/cuentas/:id/descuento
router.delete('/:id/descuento', cobran, async (req, res) => {
  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id, req.user);
    await db.query(
      'UPDATE cuentas SET descuento_tipo = NULL, descuento_valor = NULL, descuento_motivo = NULL, descuento_por = NULL WHERE id = $1',
      [req.params.id],
    );
  });
  avisar(req, 'mesas:update');
  res.json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/dividir  { items: [{ item_id, cantidad }] } → { id } de la cuenta aparte
// Pasa productos (o parte de una línea) a una cuenta nueva que se cobra por separado.
// Parte una línea en dos: deja k unidades en una copia (en cuentaDestino), con el mismo precio y costo congelados,
// y reparte igual el inventario que descontó la venta, para que anular cualquiera de las dos devuelva lo justo.
async function partirLinea(db, item, k, cuentaDestino) {
  await db.query('UPDATE pedido_items SET cantidad = cantidad - $2 WHERE id = $1', [item.id, k]);
  const copia = await db.query(
    `INSERT INTO pedido_items (cuenta_id, producto_id, cantidad, precio_unit, costo_unit, precio_lista, promocion_id,
                               nota, estado, creado_por, creado_en, cortesia_motivo, cortesia_por, cortesia_en)
     SELECT $2, producto_id, $3, precio_unit, costo_unit, precio_lista, promocion_id,
            nota, estado, creado_por, creado_en, cortesia_motivo, cortesia_por, cortesia_en
     FROM pedido_items WHERE id = $1 RETURNING id`,
    [item.id, cuentaDestino, k],
  );
  await db.query(
    `WITH v AS (
       UPDATE movimientos_inv SET cantidad = cantidad * ($2::numeric - $3) / $2
       WHERE tipo = 'venta' AND referencia_id = $1
       RETURNING insumo_id, cantidad * $3 / ($2::numeric - $3) AS parte, usuario_id, creado_en
     )
     INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, referencia_id, usuario_id, creado_en)
     SELECT insumo_id, 'venta', parte, $4, usuario_id, creado_en FROM v`,
    [item.id, item.cantidad, k, copia.rows[0].id],
  );
  return copia.rows[0].id;
}

router.post('/:id/dividir', atienden, async (req, res) => {
  const pedidos = Array.isArray(req.body?.items) ? req.body.items.filter((it) => Number(it.cantidad) > 0) : [];
  if (!pedidos.length) throw httpError(400, 'Elige qué productos pasan a la cuenta aparte');

  const nueva = await tx(async (db) => {
    await cuentaAbierta(db, req.params.id, req.user);
    const cuenta = await cargarCuenta(req.params.id, db);
    const vigentes = cuenta.items.filter((i) => i.estado !== 'anulado');
    let quedan = vigentes.reduce((s, i) => s + i.cantidad, 0);
    for (const it of pedidos) {
      const item = vigentes.find((i) => i.id === Number(it.item_id));
      if (!item) throw httpError(400, 'Uno de los productos no está en la cuenta');
      if (!Number.isInteger(Number(it.cantidad)) || Number(it.cantidad) > item.cantidad) throw httpError(400, `Revisa la cantidad de ${item.nombre}`);
      quedan -= Number(it.cantidad);
    }
    if (quedan <= 0) throw httpError(400, 'Deja al menos un producto en la cuenta original');

    // La mesa ya se muestra al lado (es cuenta hija): solo el nombre
    const nombre = cuenta.mesa_id ? 'Aparte' : `${cuenta.nombre_cliente} · aparte`;
    const { rows } = await db.query(
      `INSERT INTO cuentas (salon_id, nombre_cliente, mesero_id, turno_id, estado, cuenta_padre_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [cuenta.salon_id, nombre, cuenta.mesero_id, cuenta.turno_id, cuenta.estado, cuenta.id],
    );
    const nuevaId = rows[0].id;

    for (const it of pedidos) {
      const k = Number(it.cantidad);
      const item = vigentes.find((i) => i.id === Number(it.item_id));
      if (k === item.cantidad) {
        await db.query('UPDATE pedido_items SET cuenta_id = $2 WHERE id = $1', [item.id, nuevaId]);
        continue;
      }
      await partirLinea(db, item, k, nuevaId); // parte de una línea
    }
    return nuevaId;
  });
  avisar(req, 'mesas:update', 'barra:update');
  res.status(201).json({ id: nueva });
});

// POST /api/cuentas/:id/trasladar  { mesa_id }
router.post('/:id/trasladar', atienden, async (req, res) => {
  const mesaId = req.body?.mesa_id;
  try {
    await tx(async (db) => {
      await cuentaAbierta(db, req.params.id, req.user);
      const { rows } = await db.query(
        `SELECT m.salon_id, s.solo_caja FROM mesas m JOIN salones s ON s.id = m.salon_id
         WHERE m.id = $1 AND m.activa AND s.activo`,
        [mesaId],
      );
      if (!rows[0]) throw httpError(400, 'La mesa de destino no está disponible');
      soloSuSalon(req.user, rows[0]);
      await db.query('UPDATE cuentas SET mesa_id = $1, salon_id = $2 WHERE id = $3', [
        mesaId,
        rows[0].salon_id,
        req.params.id,
      ]);
    });
  } catch (e) {
    if (e.code === '23505') throw httpError(400, 'La mesa de destino ya tiene una cuenta abierta');
    throw e;
  }
  avisar(req, 'mesas:update', 'barra:update');
  res.json(await cargarCuenta(req.params.id));
});

// POST /api/cuentas/:id/pagar  { pagos: [{ metodo, monto }], propina }
// La suma de los pagos debe ser igual al total de la cuenta + la propina
router.post('/:id/pagar', auth(['admin', 'cajero', 'bartender']), async (req, res) => {
  const pagos = Array.isArray(req.body?.pagos) ? req.body.pagos : [];
  // La propina es lo que de verdad dio el cliente: hay que decirla siempre, aunque sea 0
  const propina = Math.round(Number(req.body?.propina ?? NaN));
  if (req.body?.propina === '' || !Number.isFinite(propina) || propina < 0) {
    throw httpError(400, 'Indica cuánto dieron de propina (0 si no dieron)');
  }
  if (pagos.some((p) => !METODOS.includes(p.metodo) || !(Number(p.monto) > 0))) {
    throw httpError(400, 'Revisa los medios de pago y los valores');
  }

  let quedan = [];
  await tx(async (db) => {
    await cuentaAbierta(db, req.params.id);
    const cuenta = await cargarCuenta(req.params.id, db); // mismo cálculo de total y descuento que ve la cajera
    if (!cuenta.items.some((i) => i.estado !== 'anulado')) throw httpError(400, 'La cuenta no tiene consumos');
    // Los demás de la mesa se pueden cobrar antes o después, en el orden que sea
    quedan = cuenta.clientes.filter((c) => c.id !== cuenta.id);
    const total = cuenta.total;
    // Si todo fue cortesía o descuento, se cierra en $0 sin medio de pago
    if (!pagos.length && total + propina > 0) throw httpError(400, 'Agrega al menos un medio de pago');

    const suma = pagos.reduce((s, p) => s + Number(p.monto), 0);
    if (Math.round(suma) !== Math.round(total + propina)) {
      throw httpError(400, `Los pagos suman ${Math.round(suma)} y deben sumar ${Math.round(total + propina)}`);
    }

    for (const [i, p] of pagos.entries()) {
      await db.query(
        'INSERT INTO pagos (cuenta_id, metodo, monto, propina, cobrado_por) VALUES ($1, $2, $3, $4, $5)',
        [req.params.id, p.metodo, Number(p.monto), i === 0 ? propina : 0, req.user.id],
      );
    }
    // El descuento queda congelado en pesos (los reportes no lo recalculan)
    await db.query("UPDATE cuentas SET estado = 'pagada', cerrada_en = now(), descuento_monto = $2 WHERE id = $1", [
      req.params.id,
      cuenta.descuento || null,
    ]);
    // Se pagó la de la mesa y quedan clientes: la mesa pasa a uno de ellos para que siga ocupada
    if (cuenta.mesa_id && quedan.length) {
      const nueva = quedan[0].id;
      await db.query('UPDATE cuentas SET mesa_id = $2, cuenta_padre_id = NULL WHERE id = $1', [nueva, cuenta.mesa_id]);
      await db.query(
        `UPDATE cuentas SET cuenta_padre_id = $1 WHERE cuenta_padre_id = $2 AND estado IN ('abierta', 'por_cobrar')`,
        [nueva, cuenta.id],
      );
    }
  });

  avisar(req, 'mesas:update', 'barra:update');
  res.json({ ...(await cargarCuenta(req.params.id)), quedan });
});

export default router;
