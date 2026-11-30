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
