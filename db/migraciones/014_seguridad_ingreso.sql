-- Cada PIN nuevo suma 1 y cierra las sesiones abiertas con el anterior.
-- 0 = PIN de 4 dígitos de antes: el administrador lo cambia al entrar; a los demás se lo asigna él.
ALTER TABLE usuarios ADD COLUMN pin_version INT NOT NULL DEFAULT 0;

-- Quién entró, y los PIN incorrectos (usuario_id NULL). Se guardan 90 días.
CREATE TABLE accesos (
  id SERIAL PRIMARY KEY,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id INT REFERENCES usuarios(id),
  ip TEXT,
  navegador TEXT
);
CREATE INDEX accesos_fecha ON accesos (creado_en);
