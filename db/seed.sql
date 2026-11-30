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
