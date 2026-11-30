-- Lo que costó cada compra (para el costo promedio y los reportes)
ALTER TABLE movimientos_inv ADD COLUMN costo_total NUMERIC(12,2);
CREATE INDEX movimientos_inv_insumo ON movimientos_inv (insumo_id, creado_en);
