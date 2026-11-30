const pesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

export const dinero = (n) => pesos.format(Number(n) || 0);

export const minutosDesde = (fecha) => Math.max(0, Math.floor((Date.now() - new Date(fecha).getTime()) / 60000));

export function tiempo(min) {
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}
