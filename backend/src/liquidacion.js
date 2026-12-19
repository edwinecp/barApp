// Pago de un mesero por la noche, sin las propinas: % de sus ventas (en pesos enteros) o un valor fijo
export const pagoMesero = (tipo, valor, ventas) => (tipo === 'porcentaje' ? Math.round((ventas * valor) / 100) : valor);

// Del efectivo contado al cerrar, lo que se queda de base: nunca más de lo que hay (baseFija null = no hay base fija)
export const baseQueSeQueda = (contado, baseFija) => Math.min(contado, baseFija ?? 0);

// Propinas del mesero: el pct va al fondo del personal (en pesos enteros) y el resto es suyo
export function partirPropina(propinas, pct) {
  const fondo = Math.round((propinas * pct) / 100);
  return { mesero: propinas - fondo, fondo };
}

// Turno sugerido del mesero según el día de la noche (YYYY-MM-DD): viernes y sábado un valor, los demás días otro
export const turnoDeNoche = (noche, { turno_finde, turno_semana }) =>
  [5, 6].includes(new Date(`${noche}T12:00:00Z`).getUTCDay()) ? turno_finde : turno_semana;
