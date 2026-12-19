-- Salones adicionales que caja le asigna al mesero esa noche (si se llena el suyo); valen con salon_noche
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS salones_extra INT[] NOT NULL DEFAULT '{}';
