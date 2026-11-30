-- BaresApp · Datos iniciales de Urumita Boutique de Licores
-- (los usuarios se crean desde backend/scripts/setup-db.js para cifrar el PIN)

SET search_path TO bar_app;

-- Salones y mesas de ejemplo: ajústalos en Admin → Salones y mesas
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

-- ── Carta de Urumita ─────────────────────────────────────────────────────
-- Cada fila: categoría, producto, precio, (referencia), unidad, contenido.
-- Todo lo que trae insumo es producto "directo": se compra y vende tal cual y tiene su propio stock
-- (cada presentación aparte: el Antioqueño 375 y el 750 son botellas distintas en la bodega).
-- Las botellas se guardan en ml con su contenido (750, 700, 375), así se ven como botellas y
-- más adelante se pueden vender tragos de una botella abierta. Sin tamaño en la carta se asumió 750 ml.
-- Sin insumo (Michelado) = "preparado": no descuenta inventario hasta que se le ponga receta.
-- Los costos quedan en 0: se llenan solos al registrar compras en Admin → Inventario.
CREATE TEMP TABLE carta_inicial (orden_cat INT, categoria TEXT, producto TEXT, precio NUMERIC, insumo TEXT, unidad TEXT, cantidad NUMERIC);

INSERT INTO carta_inicial VALUES
  -- Whisky
  (1, 'Whisky', 'Buchanan''s Master 750',      360000, 'Buchanan''s Master',     'ml', 750),
  (1, 'Whisky', 'Buchanan''s 18 años 750',     570000, 'Buchanan''s 18 años',    'ml', 750),
  (1, 'Whisky', 'Buchanan''s Deluxe 750',      300000, 'Buchanan''s Deluxe',     'ml', 750),
  (1, 'Whisky', 'Buchanan''s Two Souls',       390000, 'Buchanan''s Two Souls',  'ml', 750),
  (1, 'Whisky', 'Old Parr 18 años 750',        600000, 'Old Parr 18 años',       'ml', 750),
  (1, 'Whisky', 'Old Parr 12 años 750',        300000, 'Old Parr 12 años',       'ml', 750),
  (1, 'Whisky', 'Macallan 12 años',            610000, 'Macallan 12 años',       'ml', 750),
  (1, 'Whisky', 'Red Label (Sello Rojo)',      185000, 'Red Label',              'ml', 750),
  (1, 'Whisky', 'Blue Label (Sello Azul)',    1400000, 'Blue Label',             'ml', 750),
  (1, 'Whisky', 'Black Label (Sello Negro)',   270000, 'Black Label',            'ml', 750),
  (1, 'Whisky', 'Gold Label (Sello Dorado)',   450000, 'Gold Label',             'ml', 750),
  (1, 'Whisky', 'Double Black Label',          370000, 'Double Black Label',     'ml', 750),
  (1, 'Whisky', 'Singleton 12 años',           285000, 'Singleton 12 años',      'ml', 750),
  (1, 'Whisky', 'Singleton 15 años',           500000, 'Singleton 15 años',      'ml', 750),
  (1, 'Whisky', 'Glenlivet Founders 700',      300000, 'Glenlivet Founders',     'ml', 700),
  (1, 'Whisky', 'Crema Baileys',               140000, 'Crema Baileys',          'ml', 750),
  -- Tequila
  (2, 'Tequila', 'Don Julio 70',               610000, 'Don Julio 70',           'ml', 700),
  (2, 'Tequila', 'Don Julio Blanco 700 ml',    400000, 'Don Julio Blanco',       'ml', 700),
  (2, 'Tequila', 'Don Julio Reposado 750 ml',  480000, 'Don Julio Reposado',     'ml', 750),
  (2, 'Tequila', 'José Cuervo Especial',       200000, 'José Cuervo Especial',   'ml', 750),
  (2, 'Tequila', 'Patrón Silver',              380000, 'Patrón Silver',          'ml', 750),
  (2, 'Tequila', 'Patrón Cristalino',          460000, 'Patrón Cristalino',      'ml', 750),
  (2, 'Tequila', 'Tequila 1800 Cristalino',    490000, '1800 Cristalino',        'ml', 750),
  (2, 'Tequila', 'Tequila 1800 Añejo 750 ml',  430000, '1800 Añejo',             'ml', 750),
  (2, 'Tequila', 'Tequila 1800 Reposado',      360000, '1800 Reposado',          'ml', 750),
  (2, 'Tequila', 'Maestro Dobel Diamante',     600000, 'Maestro Dobel Diamante', 'ml', 750),
  (2, 'Tequila', 'Hnos de Sangre Añejo',       450000, 'Hnos de Sangre Añejo',   'ml', 750),
  (2, 'Tequila', 'Hnos de Sangre Blanco',      430000, 'Hnos de Sangre Blanco',  'ml', 750),
  -- Ron
  (3, 'Ron', 'Ron Defensor 12 años',           360000, 'Ron Defensor 12 años',   'ml', 750),
  (3, 'Ron', 'Ron Defensor 18 años',           450000, 'Ron Defensor 18 años',   'ml', 750),
  (3, 'Ron', 'Ron Medellín 8 años',            195000, 'Ron Medellín 8 años',    'ml', 750),
  (3, 'Ron', 'Ron Medellín 3 años',            110000, 'Ron Medellín 3 años',    'ml', 750),
  (3, 'Ron', 'Ron Viejo de Caldas',            165000, 'Ron Viejo de Caldas',    'ml', 750),
  (3, 'Ron', 'Ron Viejo Carta de Oro',         240000, 'Ron Viejo Carta de Oro', 'ml', 750),
  -- Aguardiente (las dos presentaciones salen del mismo insumo)
  (4, 'Aguardiente', 'Antioqueño Tapa Azul 750',  150000, 'Antioqueño Tapa Azul',  'ml', 750),
  (4, 'Aguardiente', 'Antioqueño Tapa Verde 750', 160000, 'Antioqueño Tapa Verde', 'ml', 750),
  (4, 'Aguardiente', 'Antioqueño Tapa Azul 375',  100000, 'Antioqueño Tapa Azul',  'ml', 375),
  (4, 'Aguardiente', 'Antioqueño Tapa Verde 375', 100000, 'Antioqueño Tapa Verde', 'ml', 375),
  (4, 'Aguardiente', 'Aguardiente Real',          160000, 'Aguardiente Real',      'ml', 750),
  -- Cervezas
  (5, 'Cervezas', 'Águila Original',       6000, 'Águila Original',       'unidad', 1),
  (5, 'Cervezas', 'Águila Light',          6000, 'Águila Light',          'unidad', 1),
  (5, 'Cervezas', 'Club Colombia',         7000, 'Club Colombia',         'unidad', 1),
  (5, 'Cervezas', 'Costeñita',             6000, 'Costeñita',             'unidad', 1),
  (5, 'Cervezas', 'Stella Artois',        13000, 'Stella Artois',         'unidad', 1),
  (5, 'Cervezas', 'Smirnoff Green Apple', 18000, 'Smirnoff Green Apple',  'unidad', 1),
  (5, 'Cervezas', 'Heineken',              7000, 'Heineken',              'unidad', 1),
  (5, 'Cervezas', 'Corona',               12000, 'Corona',                'unidad', 1),
  (5, 'Cervezas', 'Coronita',              7000, 'Coronita',              'unidad', 1),
  (5, 'Cervezas', 'Modelo',               13000, 'Modelo',                'unidad', 1),
  (5, 'Cervezas', 'JP Chenet Rosé',       15000, 'JP Chenet Rosé',        'unidad', 1),
  (5, 'Cervezas', 'Budweiser',             7000, 'Budweiser',             'unidad', 1),
  -- Sin alcohol
  (6, 'Sin alcohol', 'Agua',                8000, 'Agua',                 'unidad', 1),
  (6, 'Sin alcohol', 'Soda Bretaña',        8000, 'Soda Bretaña',         'unidad', 1),
  (6, 'Sin alcohol', 'Electrolit',         15000, 'Electrolit',           'unidad', 1),
  (6, 'Sin alcohol', 'Monster Energy',     15000, 'Monster Energy',       'unidad', 1),
  (6, 'Sin alcohol', 'Red Bull',           15000, 'Red Bull',             'unidad', 1),
  (6, 'Sin alcohol', 'Ginger',              8000, 'Ginger',               'unidad', 1),
  (6, 'Sin alcohol', 'Coca Cola PET 400',   8000, 'Coca Cola PET 400',    'unidad', 1),
  (6, 'Sin alcohol', 'Gatorade',            8000, 'Gatorade',             'unidad', 1),
  -- Adicionales (el michelado es la preparación: no descuenta inventario)
  (7, 'Adicionales', 'Michelado',           3000, NULL,                   NULL, NULL),
  (7, 'Adicionales', 'Maní',                5500, 'Maní',                 'unidad', 1),
  (7, 'Adicionales', 'Dedito',              8000, 'Dedito',               'unidad', 1),
  (7, 'Adicionales', 'Bom Bom Bum',         3000, 'Bom Bom Bum',          'unidad', 1),
  (7, 'Adicionales', 'Salchichas Zenú',    10000, 'Salchichas Zenú',      'unidad', 1),
  (7, 'Adicionales', 'Bonfiest',            7000, 'Bonfiest',             'unidad', 1),
  (7, 'Adicionales', 'Halls',               6000, 'Halls',                'unidad', 1),
  (7, 'Adicionales', 'Trident',             5000, 'Trident',              'unidad', 1),
  (7, 'Adicionales', 'Vape 800',           65000, 'Vape 800',             'unidad', 1),
  (7, 'Adicionales', 'Vape 1.500',         70000, 'Vape 1.500',           'unidad', 1),
  (7, 'Adicionales', 'Vape 5.000',         95000, 'Vape 5.000',           'unidad', 1),
  (7, 'Adicionales', 'Vape 10.000',       120000, 'Vape 10.000',          'unidad', 1);

INSERT INTO categorias (nombre, orden)
SELECT DISTINCT categoria, orden_cat FROM carta_inicial;

INSERT INTO productos (categoria_id, nombre, precio, tipo)
SELECT c.id, ci.producto, ci.precio, CASE WHEN ci.insumo IS NULL THEN 'preparado' ELSE 'directo' END
FROM carta_inicial ci JOIN categorias c ON c.nombre = ci.categoria;

-- Stock propio de cada producto directo (mismo nombre). Mínimo de partida: 2 botellas, 24 cervezas,
-- 6 de lo demás. El stock empieza en 0: se carga con "Ajuste / conteo" en Admin → Inventario.
INSERT INTO insumos (nombre, unidad, contenido, stock_minimo)
SELECT producto, unidad, CASE WHEN unidad = 'ml' THEN cantidad END,
  CASE WHEN unidad = 'ml' THEN cantidad * 2 WHEN categoria = 'Cervezas' THEN 24 ELSE 6 END
FROM carta_inicial WHERE insumo IS NOT NULL;

-- Vender una botella descuenta su contenido; una unidad descuenta 1
INSERT INTO recetas (producto_id, insumo_id, cantidad)
SELECT p.id, i.id, ci.cantidad
FROM carta_inicial ci
JOIN productos p ON p.nombre = ci.producto
JOIN insumos i ON i.nombre = ci.producto;

DROP TABLE carta_inicial;
