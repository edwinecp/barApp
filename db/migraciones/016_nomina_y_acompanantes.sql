-- Nómina por noche: personal que se paga por día (sin acceso a la app), pago del cajero, y acompañantes de botella.

-- 'personal' = trabaja por día (DJ, seguridad, aseo…): no entra a la app, solo se le liquida
ALTER TABLE usuarios DROP CONSTRAINT usuarios_rol_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_rol_check CHECK (rol IN ('admin','cajero','mesero','bartender','personal'));
ALTER TABLE usuarios ADD COLUMN cargo TEXT;
ALTER TABLE usuarios ADD COLUMN pago_dia NUMERIC(12,2) CHECK (pago_dia >= 0);  -- valor por noche trabajada

-- Pago del cajero por noche: % de toda la venta de la noche o valor fijo
ALTER TABLE configuracion ADD COLUMN cajero_tipo TEXT NOT NULL DEFAULT 'fijo' CHECK (cajero_tipo IN ('porcentaje', 'fijo'));
ALTER TABLE configuracion ADD COLUMN cajero_valor NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cajero_valor >= 0);

-- Lo que se sirve con una botella sin cobrarlo (ej. 2 Gatorade): se descuenta del inventario al venderla
ALTER TABLE recetas ADD COLUMN acompanante BOOLEAN NOT NULL DEFAULT false;
