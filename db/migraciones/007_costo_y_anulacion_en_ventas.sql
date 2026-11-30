-- El costo se congela al vender (como el precio): los márgenes de noches pasadas no cambian si sube el costo.
-- Y quién anuló cada ítem y cuándo, para el reporte de anulaciones.
ALTER TABLE pedido_items
  ADD COLUMN costo_unit NUMERIC(12,2),
  ADD COLUMN anulado_por INT REFERENCES usuarios(id),
  ADD COLUMN anulado_en TIMESTAMPTZ;
