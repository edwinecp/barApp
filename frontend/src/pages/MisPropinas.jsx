import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import { dinero } from '../formato.js';

// Lo que lleva de propina esta noche quien tiene la sesión abierta
export default function MisPropinas() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      setDatos((await api.get('/turnos/mis-propinas')).data);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEvento('mesas:update', cargar); // cada cobro puede traer propina

  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to="/mesas" className="redondo" aria-label="Volver a mesas">‹</Link>
        <h1 className="titulo">Mis propinas</h1>
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {datos && (
        <>
          <section className="tarjeta">
            <div className="fila-precio total">
              <span>Esta noche</span>
              <span>{dinero(datos.total)}</span>
            </div>
            <p className="tenue pequeno">
              {datos.cuentas.length} {datos.cuentas.length === 1 ? 'cuenta cobrada' : 'cuentas cobradas'} de las mesas que abriste
            </p>
          </section>
          <div className="lista">
            {datos.cuentas.map((c) => (
              <div key={c.id} className="producto">
                <div className="crece">
                  <div className="negrita">{c.destino}</div>
                  <div className="tenue pequeno">
                    {new Date(c.cerrada_en).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })} · consumo {dinero(c.consumo)}
                  </div>
                </div>
                <span className={c.propina ? 'negrita verde' : 'tenue'}>{c.propina ? dinero(c.propina) : 'Sin propina'}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
