-- Turno de los meseros: un valor por noche que se suma al % de sus ventas (vie y sáb un valor, los demás días otro).
-- La app lo propone y el cajero lo puede cambiar antes de liquidar.
ALTER TABLE configuracion ADD COLUMN IF NOT EXISTS turno_finde NUMERIC(12,2) NOT NULL DEFAULT 50000 CHECK (turno_finde >= 0);
ALTER TABLE configuracion ADD COLUMN IF NOT EXISTS turno_semana NUMERIC(12,2) NOT NULL DEFAULT 40000 CHECK (turno_semana >= 0);

-- Congelado al liquidar; pago ya lo incluye.
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS turno NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (turno >= 0);
