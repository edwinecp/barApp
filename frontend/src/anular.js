import api from './api.js';

// Pregunta cuántas unidades y por qué, y anula. Devuelve la cuenta actualizada, o null si se canceló.
export async function anularItem(cuentaId, item) {
  let cantidad = item.cantidad;
  if (item.cantidad > 1) {
    const r = window.prompt(`¿Cuántos "${item.nombre}" se anulan? (de ${item.cantidad})`, '1');
    if (r === null) return null;
    cantidad = Number(r);
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > item.cantidad) {
      window.alert(`Escribe un número del 1 al ${item.cantidad}`);
      return null;
    }
  }
  const motivo = window.prompt(`¿Por qué se anula${cantidad > 1 ? `n ${cantidad}` : ''} "${item.nombre}"? (ej.: lo cambió por otro, se cobró de más)`);
  if (!motivo?.trim()) return null;
  return (await api.post(`/cuentas/${cuentaId}/items/${item.id}/anular`, { motivo, cantidad })).data;
}
