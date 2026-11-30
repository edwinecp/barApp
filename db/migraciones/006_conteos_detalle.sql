-- Conteo físico: costo del momento (para reportes en pesos que no cambian después), quién y cuándo
ALTER TABLE conteos
  ADD COLUMN costo_unidad NUMERIC(12,4) NOT NULL DEFAULT 0,
  ADD COLUMN usuario_id INT REFERENCES usuarios(id),
  ADD COLUMN creado_en TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX conteos_turno ON conteos (turno_id);
