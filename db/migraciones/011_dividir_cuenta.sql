-- Cuenta aparte creada al dividir: de qué cuenta salió
ALTER TABLE cuentas ADD COLUMN cuenta_padre_id INT REFERENCES cuentas(id);
