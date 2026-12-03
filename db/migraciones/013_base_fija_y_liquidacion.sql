-- Ajustes del bar (una sola fila): base fija de caja y forma de pago de los meseros
CREATE TABLE configuracion (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  base_fija NUMERIC(12,2) CHECK (base_fija > 0),  -- NULL = la base se escribe en cada apertura
  liquidacion_tipo TEXT NOT NULL DEFAULT 'porcentaje' CHECK (liquidacion_tipo IN ('porcentaje', 'fijo')),
  liquidacion_valor NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (liquidacion_valor >= 0)
);
INSERT INTO configuracion DEFAULT VALUES;

-- Efectivo que se dejó en caja al cerrar (lo demás se entrega)
ALTER TABLE turnos ADD COLUMN base_dejada NUMERIC(12,2);

-- Pago de cada mesero por noche: % de sus ventas o valor fijo, más sus propinas. Se anula, no se borra.
CREATE TABLE liquidaciones (
  id SERIAL PRIMARY KEY,
  noche DATE NOT NULL,
  usuario_id INT NOT NULL REFERENCES usuarios(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('porcentaje', 'fijo')),
  valor NUMERIC(12,2) NOT NULL CHECK (valor >= 0),  -- el % o los pesos
  ventas NUMERIC(12,2) NOT NULL,                    -- congeladas al liquidar
  propinas NUMERIC(12,2) NOT NULL,
  pago NUMERIC(12,2) NOT NULL,                      -- lo que da el % o el valor fijo
  total NUMERIC(12,2) GENERATED ALWAYS AS (pago + propinas) STORED,
  creado_por INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  anulada_por INT REFERENCES usuarios(id),
  anulada_en TIMESTAMPTZ,
  anulada_motivo TEXT
);
CREATE UNIQUE INDEX liquidaciones_una_por_noche ON liquidaciones (noche, usuario_id) WHERE anulada_en IS NULL;
