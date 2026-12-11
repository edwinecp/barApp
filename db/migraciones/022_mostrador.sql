-- Salón de mostrador (venta directa en caja): solo lo ven caja y admin, ningún mesero lo puede elegir,
-- y la propina de sus ventas va completa al fondo del personal.
ALTER TABLE salones ADD COLUMN IF NOT EXISTS solo_caja BOOLEAN NOT NULL DEFAULT false;
