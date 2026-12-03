-- Las mesas ya no se abren sin pedido: cerrar las cuentas abiertas que quedaron sin productos
UPDATE cuentas c SET estado = 'anulada', cerrada_en = now()
WHERE c.estado IN ('abierta', 'por_cobrar')
  AND NOT EXISTS (SELECT 1 FROM pedido_items pi WHERE pi.cuenta_id = c.id AND pi.estado <> 'anulado');
