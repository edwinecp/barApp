-- Fondo de propinas: de las propinas de cada mesero, un % (15 por defecto) queda aparte para el personal
-- (aseo, auxiliares…) y se reparte después. En liquidaciones.propinas queda solo la parte del mesero.
ALTER TABLE configuracion ADD COLUMN IF NOT EXISTS fondo_pct NUMERIC(5,2) NOT NULL DEFAULT 15 CHECK (fondo_pct BETWEEN 0 AND 100);
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS fondo NUMERIC(12,2) NOT NULL DEFAULT 0;

-- Lo que se saca del fondo para cada persona. Se anula, no se borra.
CREATE TABLE IF NOT EXISTS fondo_repartos (
  id SERIAL PRIMARY KEY,
  usuario_id INT NOT NULL REFERENCES usuarios(id),
  monto NUMERIC(12,2) NOT NULL CHECK (monto > 0),
  nota TEXT,
  creado_por INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  anulado_por INT REFERENCES usuarios(id),
  anulado_en TIMESTAMPTZ,
  anulado_motivo TEXT
);
