-- Reservas: la mesa aparece "reservada" en el mapa desde 30 min antes
CREATE TABLE reservas (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL,
  telefono TEXT,
  personas INT NOT NULL CHECK (personas > 0),
  fecha_hora TIMESTAMPTZ NOT NULL,
  salon_id INT NOT NULL REFERENCES salones(id),
  mesa_id INT REFERENCES mesas(id),
  notas TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'llego', 'no_vino', 'cancelada')),
  creado_por INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reservas_fecha ON reservas (fecha_hora);
