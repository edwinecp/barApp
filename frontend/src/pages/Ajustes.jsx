import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { FormaDePago } from './Liquidacion.jsx';
import { imprimir, prueba } from '../imprimir.js';

export default function Ajustes() {
  const [f, setF] = useState(null);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/configuracion').then(
      ({ data }) => setF({ ...data, base_fija: data.base_fija ?? '' }),
      (e) => setError(mensajeError(e)),
    );
  }, []);

  function cambiar(cambios) {
    setF({ ...f, ...cambios });
    setMensaje('');
  }

  async function guardar(e) {
    e.preventDefault();
    try {
      await api.put('/configuracion', f);
      setMensaje('Guardado');
      setError('');
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to="/admin" className="redondo" aria-label="Volver al menú de admin">‹</Link>
        <h1 className="titulo">Ajustes</h1>
      </header>

      {f && (
        <form className="formulario" onSubmit={guardar}>
          <section className="tarjeta">
            <div className="negrita grande-texto">Base fija de caja</div>
            <p className="tenue pequeno">
              La caja se abre siempre con este valor y, al cerrar, se puede elegir si se deja en la caja o se entrega todo. Déjalo
              vacío si la base cambia cada noche.
            </p>
            <label className="oculto" htmlFor="base-fija">Base fija</label>
            <input
              id="base-fija"
              className="campo"
              type="number"
              min="1"
              step="any"
              inputMode="numeric"
              placeholder="Sin base fija"
              value={f.base_fija}
              onChange={(e) => cambiar({ base_fija: e.target.value })}
            />
          </section>
          <section className="tarjeta">
            <div className="negrita grande-texto">Pago de los meseros</div>
            <p className="tenue pequeno">Cómo se liquida cada noche. Las propinas de cada mesero se suman siempre (menos lo del fondo del personal). Se puede cambiar por mesero al liquidar.</p>
            <FormaDePago
              id="ajustes"
              tipo={f.liquidacion_tipo}
              valor={f.liquidacion_valor}
              onCambio={(tipo, valor) => cambiar({ liquidacion_tipo: tipo, liquidacion_valor: valor })}
            />
          </section>
          <section className="tarjeta">
            <div className="negrita grande-texto">Pago del cajero</div>
            <p className="tenue pequeno">
              Por noche: un % de toda la venta de la noche (sin propinas) o un valor fijo. Los auxiliares de barra y el personal por día
              tienen su valor en Usuarios.
            </p>
            <FormaDePago
              id="ajustes-cajero"
              tipo={f.cajero_tipo}
              valor={f.cajero_valor}
              onCambio={(tipo, valor) => cambiar({ cajero_tipo: tipo, cajero_valor: valor })}
            />
          </section>
          <section className="tarjeta">
            <div className="negrita grande-texto">Fondo de propinas del personal</div>
            <p className="tenue pequeno">
              % de las propinas de cada mesero que queda aparte al liquidarlo, para repartir después al personal de aseo y servicios
              varios (en Nómina). 0 = el mesero se lleva todas sus propinas.
            </p>
            <label className="oculto" htmlFor="fondo-pct">Porcentaje para el fondo</label>
            <input
              id="fondo-pct"
              className="campo"
              type="number"
              min="0"
              max="100"
              step="any"
              inputMode="decimal"
              placeholder="%"
              value={f.fondo_pct}
              onChange={(e) => cambiar({ fondo_pct: e.target.value })}
            />
          </section>
          <button className="boton principal ancho">Guardar</button>
        </form>
      )}
      <section className="tarjeta">
        <div className="negrita grande-texto">Impresora de tickets</div>
        <p className="tenue pequeno">Imprime un ticket de prueba (no crea ventas) para revisar el ancho del papel, las tildes y el corte.</p>
        <button type="button" className="boton borde ancho" onClick={() => imprimir(prueba())}>Imprimir ticket de prueba</button>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {mensaje && <p className="verde negrita" role="status">{mensaje}</p>}
    </main>
  );
}
