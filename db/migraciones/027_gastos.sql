-- Gastos del negocio (plata que sale en cualquier momento: préstamos, 4x1000, compras…): a quién (nombre), motivo y valor.
-- Van en liquidaciones como un pago sin usuario de la noche de la fecha del gasto; creado_en guarda fecha y hora del registro.
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS motivo TEXT;
