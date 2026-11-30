-- Foto miniatura de cada producto (JPEG de ~200 px, comprimida en el navegador)
ALTER TABLE productos
  ADD COLUMN foto BYTEA,
  ADD COLUMN foto_actualizada TIMESTAMPTZ;
