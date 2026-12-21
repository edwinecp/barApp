import { useState } from 'react';
import api, { mensajeError } from './api.js';
import { puede } from './sesion.js';

// Quién pidió la cuenta y, para caja, el botón para reabrir la mesa si fue un error
export function quienPidio(cuenta) {
  if (!cuenta.pedida_por_nombre) return '';
  const hora = new Date(cuenta.pedida_en).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
  return `La pidió ${cuenta.pedida_por_nombre} a las ${hora}`;
}

export default function Reabrir({ cuenta, alReabrir }) {
  const [error, setError] = useState('');
  if (!puede('admin', 'cajero', 'bartender')) return null;

  async function reabrir() {
    if (!window.confirm('¿Reabrir la mesa? Vuelve a quedar abierta y el mesero puede seguir pidiendo.')) return;
    try {
      await api.post(`/cuentas/${cuenta.id}/reabrir`);
      alReabrir();
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  return (
    <div className="aviso aviso-stock" role="status">
      <span>Pidieron la cuenta. {quienPidio(cuenta)}</span>
      <button className="boton borde chico" onClick={reabrir}>
        Reabrir mesa
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
