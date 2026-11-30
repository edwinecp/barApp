-- Tercer tipo de promoción: 2x1 (lleva dos, paga uno)
ALTER TABLE promociones
  ADD COLUMN dos_por_uno BOOLEAN NOT NULL DEFAULT false,
  DROP CONSTRAINT promociones_un_descuento,
  ADD CONSTRAINT promociones_un_descuento
    CHECK ((precio_promo IS NOT NULL)::int + (porcentaje IS NOT NULL)::int + dos_por_uno::int = 1);
