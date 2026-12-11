-- Salón donde trabaja el mesero esta vez: lo elige al entrar (se borra en cada ingreso) y solo opera mesas de ese salón
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS salon_id INT REFERENCES salones(id);
