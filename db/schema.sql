-- BaresApp · Esquema de base de datos (PostgreSQL)
-- ATENCIÓN: este script BORRA y vuelve a crear todas las tablas. Úsalo solo en desarrollo.

SET search_path TO bar_app;  -- nunca en public: la base es compartida con Futarix

DROP TABLE IF EXISTS fondo_repartos, accesos, liquidaciones, configuracion, reservas, promociones, conteos, movimientos_inv, pagos, pedido_items, cuentas, turno_cierres,
  turnos, recetas, insumos, productos, categorias, salon_meseros, mesas, salones, usuarios, migraciones CASCADE;

-- Migraciones ya aplicadas (db/migraciones). db:setup las marca todas, porque este archivo ya las incluye.
CREATE TABLE migraciones (
  nombre TEXT PRIMARY KEY,
  aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE usuarios (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('admin','cajero','mesero','bartender','personal')),  -- personal: por día, sin acceso (016)
  cargo TEXT,
  pago_dia NUMERIC(12,2) CHECK (pago_dia >= 0),  -- valor por noche trabajada (016)
  pin_hash TEXT NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT true,
  pin_version INT NOT NULL DEFAULT 0    -- +1 con cada PIN nuevo (cierra sesiones); 0 = PIN de 4 dígitos (migración 014)
);

-- Quién entró, y los PIN incorrectos (usuario_id NULL). Se guardan 90 días. Migración 014
CREATE TABLE accesos (
  id SERIAL PRIMARY KEY,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id INT REFERENCES usuarios(id),
  ip TEXT,
  navegador TEXT
);
CREATE INDEX accesos_fecha ON accesos (creado_en);

CREATE TABLE salones (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,          -- Salón principal, VIP, Terraza
  orden INT NOT NULL DEFAULT 0,         -- orden de las pestañas
  activo BOOLEAN NOT NULL DEFAULT true, -- false = salón cerrado
  solo_caja BOOLEAN NOT NULL DEFAULT false  -- mostrador: solo caja; su propina va al fondo del personal (022)
);

CREATE TABLE mesas (
  id SERIAL PRIMARY KEY,
  salon_id INT NOT NULL REFERENCES salones(id),
  nombre TEXT NOT NULL,                 -- M1, M2…
  capacidad INT NOT NULL DEFAULT 4,
  pos_x INT, pos_y INT,                 -- ubicación en el mapa del salón (fase futura)
  activa BOOLEAN NOT NULL DEFAULT true,
  UNIQUE (salon_id, nombre)
);

-- Opcional: meseros asignados a un salón
CREATE TABLE salon_meseros (
  salon_id INT REFERENCES salones(id),
  usuario_id INT REFERENCES usuarios(id),
  PRIMARY KEY (salon_id, usuario_id)
);

CREATE TABLE categorias (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  orden INT NOT NULL DEFAULT 0
);

CREATE TABLE productos (
  id SERIAL PRIMARY KEY,
  categoria_id INT NOT NULL REFERENCES categorias(id),
  nombre TEXT NOT NULL,
  precio NUMERIC(12,2) NOT NULL CHECK (precio >= 0),
  activo BOOLEAN NOT NULL DEFAULT true,
  foto BYTEA,                           -- miniatura JPEG (migración 001)
  foto_actualizada TIMESTAMPTZ,
  tipo TEXT NOT NULL DEFAULT 'preparado' CHECK (tipo IN ('directo', 'preparado'))  -- migración 004
);

CREATE TABLE insumos (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL,
  unidad TEXT NOT NULL CHECK (unidad IN ('ml','unidad','g')),
  stock_actual NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock_minimo NUMERIC(12,2) NOT NULL DEFAULT 0,
  costo_unidad NUMERIC(12,4) NOT NULL DEFAULT 0,
  contenido NUMERIC(12,2) CHECK (contenido > 0)  -- ml por botella (migración 004)
);
CREATE UNIQUE INDEX insumos_nombre_unico ON insumos (lower(nombre));  -- migración 002

CREATE TABLE recetas (
  producto_id INT REFERENCES productos(id),
  insumo_id INT REFERENCES insumos(id),
  cantidad NUMERIC(12,2) NOT NULL,
  acompanante BOOLEAN NOT NULL DEFAULT false,  -- se sirve con la botella sin cobrarlo (016)
  PRIMARY KEY (producto_id, insumo_id)
);

CREATE TABLE turnos (
  id SERIAL PRIMARY KEY,
  cajero_id INT REFERENCES usuarios(id),
  abierto_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrado_en TIMESTAMPTZ,
  base_inicial NUMERIC(12,2) NOT NULL,
  efectivo_contado NUMERIC(12,2),
  notas TEXT,
  cerrado_por INT REFERENCES usuarios(id),  -- migración 005
  base_dejada NUMERIC(12,2)                 -- efectivo que se dejó en caja al cerrar (migración 013)
);
-- Solo un turno abierto a la vez (migración 005)
CREATE UNIQUE INDEX turnos_uno_abierto ON turnos ((true)) WHERE cerrado_en IS NULL;

-- Cuadre de cada medio de pago al cerrar el turno (migración 005)
CREATE TABLE turno_cierres (
  turno_id INT NOT NULL REFERENCES turnos(id),
  metodo TEXT NOT NULL CHECK (metodo IN ('efectivo','tarjeta','nequi','daviplata','transferencia')),
  esperado NUMERIC(12,2) NOT NULL,
  contado NUMERIC(12,2) NOT NULL,
  diferencia NUMERIC(12,2) GENERATED ALWAYS AS (contado - esperado) STORED,
  PRIMARY KEY (turno_id, metodo)
);

CREATE TABLE cuentas (
  id SERIAL PRIMARY KEY,
  salon_id INT NOT NULL REFERENCES salones(id),
  mesa_id INT REFERENCES mesas(id),     -- NULL si es cuenta a nombre
  nombre_cliente TEXT,
  mesero_id INT REFERENCES usuarios(id),
  turno_id INT REFERENCES turnos(id),
  estado TEXT NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta','por_cobrar','pagada','anulada')),
  abierta_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  cerrada_en TIMESTAMPTZ,
  -- descuento a la cuenta (migración 010): % o valor, con motivo; el monto se congela al cobrar
  descuento_tipo TEXT CHECK (descuento_tipo IN ('porcentaje', 'valor')),
  descuento_valor NUMERIC(12,2) CHECK (descuento_valor > 0),
  descuento_motivo TEXT,
  descuento_por INT REFERENCES usuarios(id),
  descuento_monto NUMERIC(12,2),
  cuenta_padre_id INT REFERENCES cuentas(id),  -- cuenta aparte: de cuál salió (migración 011)
  impresa_en TIMESTAMPTZ,                      -- se imprimió para el mesero; NULL al pedir otra ronda (017)
  pedida_por INT REFERENCES usuarios(id),      -- quién tocó Pedir cuenta (023)
  pedida_en TIMESTAMPTZ
);

-- Una mesa solo puede tener una cuenta abierta a la vez
CREATE UNIQUE INDEX cuentas_una_abierta_por_mesa
  ON cuentas (mesa_id)
  WHERE mesa_id IS NOT NULL AND estado IN ('abierta','por_cobrar');
CREATE INDEX cuentas_turno ON cuentas (turno_id);  -- migración 005

CREATE TABLE pedido_items (
  id SERIAL PRIMARY KEY,
  cuenta_id INT NOT NULL REFERENCES cuentas(id),
  producto_id INT NOT NULL REFERENCES productos(id),
  cantidad INT NOT NULL DEFAULT 1 CHECK (cantidad > 0),
  precio_unit NUMERIC(12,2) NOT NULL,   -- precio congelado al vender
  costo_unit NUMERIC(12,2),             -- costo de la receta al vender (migración 007)
  precio_lista NUMERIC(12,2),           -- precio de carta antes de la promo (migración 008)
  nota TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','listo','entregado','anulado')),
  motivo_anulacion TEXT,
  anulado_por INT REFERENCES usuarios(id),  -- migración 007
  anulado_en TIMESTAMPTZ,
  promocion_id INT,                         -- promo aplicada (migración 008; FK al final)
  cortesia_motivo TEXT,                     -- cortesía: queda a $0 (migración 010)
  cortesia_por INT REFERENCES usuarios(id),
  cortesia_en TIMESTAMPTZ,
  creado_por INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX pedido_items_cuenta ON pedido_items (cuenta_id);
CREATE INDEX pedido_items_estado ON pedido_items (estado);

CREATE TABLE pagos (
  id SERIAL PRIMARY KEY,
  cuenta_id INT NOT NULL REFERENCES cuentas(id),
  metodo TEXT NOT NULL CHECK (metodo IN ('efectivo','tarjeta','nequi','daviplata','transferencia')),
  monto NUMERIC(12,2) NOT NULL,         -- incluye la propina
  propina NUMERIC(12,2) NOT NULL DEFAULT 0,
  cobrado_por INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE movimientos_inv (
  id SERIAL PRIMARY KEY,
  insumo_id INT REFERENCES insumos(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('venta','anulacion','compra','merma','ajuste')),
  cantidad NUMERIC(12,2) NOT NULL,      -- negativo sale, positivo entra
  referencia_id INT,                    -- pedido_item o compra
  usuario_id INT REFERENCES usuarios(id),
  motivo TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  costo_total NUMERIC(12,2)             -- en compras: lo que se pagó (migración 003)
);
CREATE INDEX movimientos_inv_insumo ON movimientos_inv (insumo_id, creado_en);

CREATE TABLE conteos (
  id SERIAL PRIMARY KEY,
  turno_id INT REFERENCES turnos(id),
  insumo_id INT REFERENCES insumos(id),
  teorico NUMERIC(12,2),
  fisico NUMERIC(12,2),
  diferencia NUMERIC(12,2) GENERATED ALWAYS AS (fisico - teorico) STORED,
  costo_unidad NUMERIC(12,4) NOT NULL DEFAULT 0,   -- costo del momento (migración 006)
  usuario_id INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX conteos_turno ON conteos (turno_id);

CREATE TABLE promociones (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL,
  producto_id INT REFERENCES productos(id),     -- uno de los dos: producto o categoría
  categoria_id INT REFERENCES categorias(id),
  precio_promo NUMERIC(12,2),                   -- precio fijo (o porcentaje, o 2x1)
  porcentaje NUMERIC(5,2) CHECK (porcentaje > 0 AND porcentaje <= 100),  -- migración 008
  dias INT[] NOT NULL,                          -- 0=domingo … 6=sábado (día en que empieza la noche)
  hora_inicio TIME NOT NULL, hora_fin TIME NOT NULL,  -- si fin < inicio, cruza la medianoche
  activa BOOLEAN NOT NULL DEFAULT true,
  dos_por_uno BOOLEAN NOT NULL DEFAULT false,   -- 2x1 (migración 009)
  CONSTRAINT promociones_un_objetivo CHECK ((producto_id IS NULL) <> (categoria_id IS NULL)),
  -- uno de los tres: precio fijo, porcentaje o 2x1
  CONSTRAINT promociones_un_descuento CHECK ((precio_promo IS NOT NULL)::int + (porcentaje IS NOT NULL)::int + dos_por_uno::int = 1)
);

-- Reservas (migración 012): la mesa aparece "reservada" en el mapa desde 30 min antes
CREATE TABLE reservas (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL,
  telefono TEXT,
  personas INT NOT NULL CHECK (personas > 0),
  fecha_hora TIMESTAMPTZ NOT NULL,
  salon_id INT NOT NULL REFERENCES salones(id),
  mesa_id INT REFERENCES mesas(id),
  notas TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'llego', 'no_vino', 'cancelada')),
  creado_por INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX reservas_fecha ON reservas (fecha_hora);

-- Ajustes del bar (una sola fila): base fija de caja y forma de pago de los meseros (migración 013)
CREATE TABLE configuracion (
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  base_fija NUMERIC(12,2) CHECK (base_fija > 0),  -- NULL = la base se escribe en cada apertura
  liquidacion_tipo TEXT NOT NULL DEFAULT 'porcentaje' CHECK (liquidacion_tipo IN ('porcentaje', 'fijo')),
  liquidacion_valor NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (liquidacion_valor >= 0),
  cajero_tipo TEXT NOT NULL DEFAULT 'fijo' CHECK (cajero_tipo IN ('porcentaje', 'fijo')),  -- 016
  cajero_valor NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (cajero_valor >= 0),
  fondo_pct NUMERIC(5,2) NOT NULL DEFAULT 15 CHECK (fondo_pct BETWEEN 0 AND 100),  -- % de las propinas al fondo del personal (018)
  barra_usuario_id INT REFERENCES usuarios(id),  -- quien gana el % de las ventas de barra (Mostrador, sin mesero) (025)
  barra_pct NUMERIC(5,2) NOT NULL DEFAULT 2.5 CHECK (barra_pct BETWEEN 0 AND 100),
  turno_finde NUMERIC(12,2) NOT NULL DEFAULT 50000 CHECK (turno_finde >= 0),   -- turno del mesero vie y sáb (026)
  turno_semana NUMERIC(12,2) NOT NULL DEFAULT 40000 CHECK (turno_semana >= 0)  -- turno del mesero los demás días (026)
);
INSERT INTO configuracion DEFAULT VALUES;

-- Pago de cada mesero por noche: % de sus ventas o valor fijo, más sus propinas. Se anula, no se borra (migración 013)
CREATE TABLE liquidaciones (
  id SERIAL PRIMARY KEY,
  noche DATE NOT NULL,
  usuario_id INT REFERENCES usuarios(id),
  nombre TEXT,                                      -- quien no tiene usuario en la app (aseo, DJ…) (024)
  motivo TEXT,                                      -- gasto del negocio: para qué salió la plata (027)
  tipo TEXT NOT NULL CHECK (tipo IN ('porcentaje', 'fijo')),
  valor NUMERIC(12,2) NOT NULL CHECK (valor >= 0),  -- el % o los pesos
  ventas NUMERIC(12,2) NOT NULL,                    -- congeladas al liquidar
  propinas NUMERIC(12,2) NOT NULL,                  -- la parte del mesero (sin lo del fondo, 018)
  fondo NUMERIC(12,2) NOT NULL DEFAULT 0,           -- lo de sus propinas que quedó para el fondo del personal (018)
  pago NUMERIC(12,2) NOT NULL,                      -- lo que da el % o el valor fijo (+ barra_pago)
  barra_ventas NUMERIC(12,2) NOT NULL DEFAULT 0,    -- venta de barra sin mesero que le tocó (025)
  barra_pago NUMERIC(12,2) NOT NULL DEFAULT 0,      -- el % de esa venta, ya sumado en pago (025)
  turno NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (turno >= 0),  -- valor por noche del mesero, ya sumado en pago (026)
  total NUMERIC(12,2) GENERATED ALWAYS AS (pago + propinas) STORED,
  creado_por INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  anulada_por INT REFERENCES usuarios(id),
  anulada_en TIMESTAMPTZ,
  anulada_motivo TEXT,
  CONSTRAINT liquidaciones_quien CHECK (usuario_id IS NOT NULL OR nombre IS NOT NULL)
);
CREATE UNIQUE INDEX liquidaciones_una_por_noche ON liquidaciones (noche, usuario_id) WHERE anulada_en IS NULL;

-- Repartos del fondo de propinas al personal. Se anulan, no se borran (migración 018)
CREATE TABLE fondo_repartos (
  id SERIAL PRIMARY KEY,
  usuario_id INT REFERENCES usuarios(id),
  nombre TEXT,                     -- quien no tiene usuario en la app (024)
  monto NUMERIC(12,2) NOT NULL CHECK (monto > 0),
  nota TEXT,
  creado_por INT REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  anulado_por INT REFERENCES usuarios(id),
  anulado_en TIMESTAMPTZ,
  anulado_motivo TEXT,
  CONSTRAINT fondo_repartos_quien CHECK (usuario_id IS NOT NULL OR nombre IS NOT NULL)
);

-- Salón donde trabaja el mesero esta vez; lo elige al entrar (migración 019)
ALTER TABLE usuarios ADD COLUMN salon_id INT REFERENCES salones(id);
ALTER TABLE usuarios ADD COLUMN salon_noche DATE;  -- noche para la que eligió el salón: vale toda esa noche (020)
ALTER TABLE usuarios ADD COLUMN salones_extra INT[] NOT NULL DEFAULT '{}';  -- salones que caja le suma esa noche (028)

-- Login rápido (migración 021): huella del PIN (HMAC con clave del servidor) para buscar al usuario sin comparar su PIN contra todos.
-- La llena el login la primera vez que cada uno entra; si se cambia el PIN, el trigger la borra y se vuelve a llenar.
ALTER TABLE usuarios ADD COLUMN pin_indice TEXT;
CREATE INDEX usuarios_pin_indice ON usuarios (pin_indice);

CREATE OR REPLACE FUNCTION borrar_huella_pin() RETURNS trigger AS $
BEGIN
  IF NEW.pin_hash IS DISTINCT FROM OLD.pin_hash AND NEW.pin_indice IS NOT DISTINCT FROM OLD.pin_indice THEN
    NEW.pin_indice := NULL;
  END IF;
  RETURN NEW;
END $ LANGUAGE plpgsql;

CREATE TRIGGER usuarios_huella_pin BEFORE UPDATE OF pin_hash ON usuarios
  FOR EACH ROW EXECUTE FUNCTION borrar_huella_pin();

-- promociones se crea después de pedido_items (migración 008)
ALTER TABLE pedido_items ADD CONSTRAINT pedido_items_promocion_fk FOREIGN KEY (promocion_id) REFERENCES promociones(id);
