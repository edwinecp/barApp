-- Login rápido: huella del PIN (HMAC con clave del servidor) para buscar al usuario sin comparar su PIN contra todos.
-- La llena el login la primera vez que cada uno entra; si se cambia el PIN, el trigger la borra y se vuelve a llenar.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS pin_indice TEXT;
CREATE INDEX IF NOT EXISTS usuarios_pin_indice ON usuarios (pin_indice);

CREATE OR REPLACE FUNCTION borrar_huella_pin() RETURNS trigger AS $$
BEGIN
  IF NEW.pin_hash IS DISTINCT FROM OLD.pin_hash AND NEW.pin_indice IS NOT DISTINCT FROM OLD.pin_indice THEN
    NEW.pin_indice := NULL;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS usuarios_huella_pin ON usuarios;
CREATE TRIGGER usuarios_huella_pin BEFORE UPDATE OF pin_hash ON usuarios
  FOR EACH ROW EXECUTE FUNCTION borrar_huella_pin();
