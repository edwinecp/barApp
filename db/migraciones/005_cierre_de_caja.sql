-- Cuadre de cada medio de pago al cerrar el turno
CREATE TABLE turno_cierres (
  turno_id INT NOT NULL REFERENCES turnos(id),
  metodo TEXT NOT NULL CHECK (metodo IN ('efectivo','tarjeta','nequi','daviplata','transferencia')),
  esperado NUMERIC(12,2) NOT NULL,
  contado NUMERIC(12,2) NOT NULL,
  diferencia NUMERIC(12,2) GENERATED ALWAYS AS (contado - esperado) STORED,
  PRIMARY KEY (turno_id, metodo)
);
-- Quién cerró la caja
ALTER TABLE turnos ADD COLUMN cerrado_por INT REFERENCES usuarios(id);
-- Solo un turno abierto a la vez
CREATE UNIQUE INDEX turnos_uno_abierto ON turnos ((true)) WHERE cerrado_en IS NULL;
CREATE INDEX cuentas_turno ON cuentas (turno_id);
