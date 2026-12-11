-- Cuándo se imprimió la cuenta para el mesero (la mesa se ve en verde). Se borra si piden otra ronda.
ALTER TABLE cuentas ADD COLUMN IF NOT EXISTS impresa_en TIMESTAMPTZ;
