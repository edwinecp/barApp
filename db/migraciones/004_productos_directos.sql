-- Productos "directos" (botellas, cervezas, aguas…): se compran y venden tal cual, con su propio stock.
-- Por dentro siguen descontando de un insumo (1 a 1); "preparado" = lleva receta (tragos, michelada).
ALTER TABLE productos ADD COLUMN tipo TEXT NOT NULL DEFAULT 'preparado' CHECK (tipo IN ('directo', 'preparado'));
-- ml que trae cada botella (NULL si no es botella): el stock en ml se muestra como botellas
ALTER TABLE insumos ADD COLUMN contenido NUMERIC(12,2) CHECK (contenido > 0);
