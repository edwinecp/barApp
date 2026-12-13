-- Nómina y fondo de propinas para personas sin usuario en la app (aseo, portería, DJ…): se anota el nombre.
ALTER TABLE liquidaciones ALTER COLUMN usuario_id DROP NOT NULL;
ALTER TABLE liquidaciones ADD COLUMN IF NOT EXISTS nombre TEXT;
ALTER TABLE liquidaciones ADD CONSTRAINT liquidaciones_quien CHECK (usuario_id IS NOT NULL OR nombre IS NOT NULL);

ALTER TABLE fondo_repartos ALTER COLUMN usuario_id DROP NOT NULL;
ALTER TABLE fondo_repartos ADD COLUMN IF NOT EXISTS nombre TEXT;
ALTER TABLE fondo_repartos ADD CONSTRAINT fondo_repartos_quien CHECK (usuario_id IS NOT NULL OR nombre IS NOT NULL);
