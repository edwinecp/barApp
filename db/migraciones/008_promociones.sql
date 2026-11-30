-- Promociones: precio fijo o % de descuento, para un producto o una categoría, por días y franja horaria
ALTER TABLE promociones
  ADD COLUMN porcentaje NUMERIC(5,2) CHECK (porcentaje > 0 AND porcentaje <= 100),
  ADD CONSTRAINT promociones_un_objetivo CHECK ((producto_id IS NULL) <> (categoria_id IS NULL)),
  ADD CONSTRAINT promociones_un_descuento CHECK ((precio_promo IS NULL) <> (porcentaje IS NULL)),
  ALTER COLUMN nombre SET NOT NULL,
  ALTER COLUMN dias SET NOT NULL,
  ALTER COLUMN hora_inicio SET NOT NULL,
  ALTER COLUMN hora_fin SET NOT NULL;
-- En cada venta: el precio de lista y la promo que se aplicó (para ver cuánto se descontó)
ALTER TABLE pedido_items
  ADD COLUMN precio_lista NUMERIC(12,2),
  ADD COLUMN promocion_id INT REFERENCES promociones(id);
