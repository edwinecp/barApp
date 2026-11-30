const pesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

export const dinero = (n) => pesos.format(Number(n) || 0);

export const minutosDesde = (fecha) => Math.max(0, Math.floor((Date.now() - new Date(fecha).getTime()) / 60000));

export function tiempo(min) {
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

const numero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const pesosFino = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 2 });

// 4500, 'ml' → "4.500 ml";  3, 'unidad' → "3 unid."
export const cantidad = (n, unidad) => `${numero.format(Number(n) || 0)} ${unidad === 'unidad' ? 'unid.' : unidad}`;

// Costo por ml / unidad / g, con centavos si los tiene ($106,67)
export const costoUnidad = (n, unidad) => `${pesosFino.format(Number(n) || 0)} / ${unidad === 'unidad' ? 'unid.' : unidad}`;

// Stock de una botella guardado en ml → "12 bot." o "11 bot. + 690 ml". Sin contenido: "24 unid." / "3.000 ml"
export function existencias(stock, unidad, contenido) {
  if (!contenido) return cantidad(stock, unidad);
  const n = Number(stock) || 0;
  const botellas = Math.trunc(n / contenido);
  const resto = Math.round((n - botellas * contenido) * 100) / 100;
  if (!resto) return `${numero.format(botellas)} bot.`;
  if (!botellas) return `${numero.format(resto)} ml`;
  return `${numero.format(botellas)} bot. ${resto < 0 ? "−" : "+"} ${numero.format(Math.abs(resto))} ml`;
}

// Costo de una botella o unidad: "$ 45.000 / bot."; sin contenido, por ml / unid. / g
export const costoPor = (costoUnidadValor, unidad, contenido) =>
  contenido ? `${dinero(costoUnidadValor * contenido)} / bot.` : costoUnidad(costoUnidadValor, unidad);

export const METODOS = [
  ['efectivo', 'Efectivo'],
  ['tarjeta', 'Tarjeta'],
  ['nequi', 'Nequi'],
  ['daviplata', 'Daviplata'],
  ['transferencia', 'Transferencia'],
];
export const nombreMetodo = Object.fromEntries(METODOS);
