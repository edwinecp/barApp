-- Cortesía de un ítem (queda a $0; el precio original queda en precio_lista)
ALTER TABLE pedido_items
  ADD COLUMN cortesia_motivo TEXT,
  ADD COLUMN cortesia_por INT REFERENCES usuarios(id),
  ADD COLUMN cortesia_en TIMESTAMPTZ;
-- Descuento a la cuenta: % o valor, con motivo; descuento_monto se congela al cobrar
ALTER TABLE cuentas
  ADD COLUMN descuento_tipo TEXT CHECK (descuento_tipo IN ('porcentaje', 'valor')),
  ADD COLUMN descuento_valor NUMERIC(12,2) CHECK (descuento_valor > 0),
  ADD COLUMN descuento_motivo TEXT,
  ADD COLUMN descuento_por INT REFERENCES usuarios(id),
  ADD COLUMN descuento_monto NUMERIC(12,2);
