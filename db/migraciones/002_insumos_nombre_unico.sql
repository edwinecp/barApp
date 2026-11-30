-- Un insumo por nombre (evita "Ron blanco" dos veces con stocks separados)
CREATE UNIQUE INDEX insumos_nombre_unico ON insumos (lower(nombre));
