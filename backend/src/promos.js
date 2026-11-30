import { ZONA } from './db.js';

// Día (0 = domingo) y minuto del día en la hora del bar
export function ahoraEnBar(fecha = new Date()) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: ZONA, weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
      .formatToParts(fecha)
      .map((p) => [p.type, p.value]),
  );
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(partes.weekday);
  return { dia, minuto: Number(partes.hour) * 60 + Number(partes.minute) };
}

const aMinutos = (hora) => {
  const [h, m] = String(hora).split(':').map(Number);
  return h * 60 + m;
};

// ¿La promo vale en este momento? Si la franja cruza la medianoche (22:00 → 02:00),
// la parte de la madrugada pertenece al día en que empezó la noche.
export function vigente(promo, { dia, minuto }) {
  if (!promo.activa) return false;
  const inicio = aMinutos(promo.hora_inicio);
  const fin = aMinutos(promo.hora_fin);
  if (inicio < fin) return promo.dias.includes(dia) && minuto >= inicio && minuto < fin;
  if (minuto >= inicio) return promo.dias.includes(dia);
  return minuto < fin && promo.dias.includes((dia + 6) % 7); // madrugada: cuenta el día anterior
}

// Precio de un producto con la mejor promo vigente (la que deja más barata cada unidad).
// En 2x1 el precio no cambia: se cobra la mitad de las unidades (ver cobrables); por unidad sale a la mitad.
export function precioCon(producto, promos) {
  let mejor = { precio: producto.precio, promo: null, dosPorUno: false };
  let efectivo = producto.precio;
  for (const p of promos) {
    if (p.producto_id !== producto.id && p.categoria_id !== producto.categoria_id) continue;
    const precio = p.dos_por_uno ? producto.precio : (p.precio_promo ?? Math.round((producto.precio * (100 - p.porcentaje)) / 100));
    const porUnidad = p.dos_por_uno ? producto.precio / 2 : precio;
    if (porUnidad < efectivo) {
      efectivo = porUnidad;
      mejor = { precio, promo: p, dosPorUno: Boolean(p.dos_por_uno) };
    }
  }
  return mejor;
}

// 2x1: de n unidades pedidas juntas se cobran las impares (3 → 2) y el resto va de regalo
export const cobrables = (n) => Math.ceil(n / 2);

// Promos activas que valen ahora mismo
export async function promosVigentes(db, fecha = new Date()) {
  const momento = ahoraEnBar(fecha);
  const { rows } = await db.query('SELECT * FROM promociones WHERE activa');
  return rows.filter((p) => vigente(p, momento));
}
