-- Ventas de barra (Mostrador, sin mesero): un % para una persona fija (el cajero que atiende la barra),
-- que se suma a su pago de la noche. Las propinas de barra siguen yendo al fondo.
ALTER TABLE configuracion ADD COLUMN IF NOT EXISTS barra_usuario_id INT REFERENCES usuarios(id);
ALTER TABLE configuracion ADD COLUMN IF NOT EXISTS barra_pct NUMERIC(5,2) NOT NULL DEFAULT 2.5 CHECK (barra_pct BETWEEN 0 AND 100);

-- Congelado al liquidar: la venta de barra y lo que dio su %. pago ya lo incluye.
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS barra_ventas NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS barra_pago NUMERIC(12,2) NOT NULL DEFAULT 0;
