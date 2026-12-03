// Pago de un mesero por la noche, sin las propinas: % de sus ventas (en pesos enteros) o un valor fijo
export const pagoMesero = (tipo, valor, ventas) => (tipo === 'porcentaje' ? Math.round((ventas * valor) / 100) : valor);

// Del efectivo contado al cerrar, lo que se queda de base: nunca más de lo que hay (baseFija null = no hay base fija)
export const baseQueSeQueda = (contado, baseFija) => Math.min(contado, baseFija ?? 0);
