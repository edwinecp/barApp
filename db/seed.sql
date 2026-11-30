-- BaresApp · Datos de prueba (los usuarios se crean desde backend/scripts/setup-db.js para cifrar el PIN)

SET search_path TO bar_app;

INSERT INTO salones (nombre, orden) VALUES
  ('Salón principal', 1),
  ('VIP', 2),
  ('Terraza', 3);

INSERT INTO mesas (salon_id, nombre, capacidad)
SELECT (SELECT id FROM salones WHERE nombre = 'Salón principal'), 'M' || n, 4 FROM generate_series(1, 9) AS n;

INSERT INTO mesas (salon_id, nombre, capacidad)
SELECT (SELECT id FROM salones WHERE nombre = 'VIP'), 'V' || n, 6 FROM generate_series(1, 4) AS n;

INSERT INTO mesas (salon_id, nombre, capacidad)
SELECT (SELECT id FROM salones WHERE nombre = 'Terraza'), 'T' || n, 4 FROM generate_series(1, 6) AS n;

INSERT INTO categorias (nombre, orden) VALUES
  ('Cócteles', 1),
  ('Cervezas', 2),
  ('Shots', 3),
  ('Botellas', 4),
  ('Sin alcohol', 5);

-- Precios de ejemplo: cámbialos por los de tu carta
INSERT INTO productos (categoria_id, nombre, precio)
SELECT c.id, v.nombre, v.precio
FROM (VALUES
  ('Cócteles', 'Mojito', 28000),
  ('Cócteles', 'Margarita', 30000),
  ('Cócteles', 'Gin tonic', 32000),
  ('Cócteles', 'Cuba libre', 24000),
  ('Cócteles', 'Aguardiente sour', 26000),
  ('Cervezas', 'Cerveza nacional', 9000),
  ('Cervezas', 'Cerveza importada', 14000),
  ('Cervezas', 'Michelada', 13000),
  ('Shots', 'Shot de tequila', 12000),
  ('Shots', 'Shot de aguardiente', 8000),
  ('Botellas', 'Botella aguardiente 750 ml', 110000),
  ('Botellas', 'Botella ron 750 ml', 140000),
  ('Sin alcohol', 'Agua', 6500),
  ('Sin alcohol', 'Gaseosa', 7000),
  ('Sin alcohol', 'Limonada de coco', 14000)
) AS v(categoria, nombre, precio)
JOIN categorias c ON c.nombre = v.categoria;

-- ── Insumos y recetas de ejemplo (paso 2.4) ──────────────────────────────
-- Costos aproximados por ml / unidad / g. Ej.: botella de ron de 750 ml a $45.000 → $60 el ml.
INSERT INTO insumos (nombre, unidad, stock_minimo, costo_unidad, stock_actual) VALUES
  ('Ron blanco',        'ml',     1500,   60, 4500),
  ('Tequila',           'ml',     1500,  120, 3000),
  ('Ginebra',           'ml',     1500,  100, 2250),
  ('Aguardiente',       'ml',     3000,   60, 9000),
  ('Triple sec',        'ml',      700,   40, 1400),
  ('Zumo de limón',     'ml',     1000,   10, 3000),
  ('Jarabe natural',    'ml',      500,    5, 2000),
  ('Agua tónica',       'ml',     2000,   12, 6000),
  ('Cola',              'ml',     2000,    6, 6000),
  ('Crema de coco',     'ml',      500,   15, 1500),
  ('Hierbabuena',       'g',       100,   20,  300),
  ('Cerveza nacional',  'unidad',   48, 3000,  120),
  ('Cerveza importada', 'unidad',   24, 6000,   48),
  ('Agua en botella',   'unidad',   12, 1500,   36),
  ('Gaseosa personal',  'unidad',   12, 2500,   36);

-- El stock inicial queda registrado como movimiento, para que el historial cuadre con el stock
INSERT INTO movimientos_inv (insumo_id, tipo, cantidad, motivo)
SELECT id, 'ajuste', stock_actual, 'Inventario inicial' FROM insumos;

INSERT INTO recetas (producto_id, insumo_id, cantidad)
SELECT p.id, i.id, v.cantidad
FROM (VALUES
  ('Mojito', 'Ron blanco', 60), ('Mojito', 'Zumo de limón', 30), ('Mojito', 'Jarabe natural', 15), ('Mojito', 'Hierbabuena', 5),
  ('Margarita', 'Tequila', 60), ('Margarita', 'Triple sec', 30), ('Margarita', 'Zumo de limón', 30),
  ('Gin tonic', 'Ginebra', 60), ('Gin tonic', 'Agua tónica', 200),
  ('Cuba libre', 'Ron blanco', 60), ('Cuba libre', 'Cola', 200), ('Cuba libre', 'Zumo de limón', 10),
  ('Aguardiente sour', 'Aguardiente', 60), ('Aguardiente sour', 'Zumo de limón', 30), ('Aguardiente sour', 'Jarabe natural', 20),
  ('Cerveza nacional', 'Cerveza nacional', 1),
  ('Cerveza importada', 'Cerveza importada', 1),
  ('Michelada', 'Cerveza nacional', 1), ('Michelada', 'Zumo de limón', 30),
  ('Shot de tequila', 'Tequila', 45),
  ('Shot de aguardiente', 'Aguardiente', 45),
  ('Botella aguardiente 750 ml', 'Aguardiente', 750),
  ('Botella ron 750 ml', 'Ron blanco', 750),
  ('Agua', 'Agua en botella', 1),
  ('Gaseosa', 'Gaseosa personal', 1),
  ('Limonada de coco', 'Crema de coco', 60), ('Limonada de coco', 'Zumo de limón', 40), ('Limonada de coco', 'Jarabe natural', 20)
) AS v(producto, insumo, cantidad)
JOIN productos p ON p.nombre = v.producto
JOIN insumos i ON i.nombre = v.insumo;
