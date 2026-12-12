-- Quién pidió la cuenta y cuándo (para saber si fue por error); caja puede reabrir la mesa.
ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS pedida_por INT REFERENCES usuarios(id);
ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS pedida_en TIMESTAMPTZ;
