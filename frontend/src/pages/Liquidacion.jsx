import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import { puede } from '../sesion.js';
import { dinero, fechaCorta, nocheDe, sumarDias } from '../formato.js';

// Nómina de la noche: meseros (% de sus ventas o fijo, más propinas), cajero (% de toda la venta o fijo),
// auxiliares de barra y personal por día (su valor por noche)
const ROL = { mesero: 'Mesero', cajero: 'Cajero', bartender: 'Auxiliar de barra', personal: 'Por día', admin: 'Administrador' };
const POR_DIA = ['bartender', 'personal'];
export default function Liquidacion() {
  const [noche, setNoche] = useState(''); // vacío = la última en que se abrió la caja
  const [datos, setDatos] = useState(null);
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      const [n, c] = await Promise.all([api.get('/liquidaciones', { params: noche ? { noche } : {} }), api.get('/configuracion')]);
      setDatos(n.data);
      setConfig(c.data);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }, [noche]);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEvento('turno:update', cargar);

  async function hacer(llamada) {
    try {
      setDatos((await llamada()).data);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  function anular(m) {
    const motivo = window.prompt(`¿Por qué se anula la liquidación de ${m.nombre}?`);
    if (motivo?.trim()) hacer(() => api.post(`/liquidaciones/${m.liquidacion.id}/anular`, { motivo }));
  }

  const hoy = nocheDe(Date.now());
  const liquidados = datos?.meseros.filter((m) => m.liquidacion) ?? [];

  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to={puede('admin') ? '/admin' : '/mesas'} className="redondo" aria-label="Volver">‹</Link>
        <div>
          <h1 className="titulo">Nómina de la noche</h1>
          {datos && <p className="subtitulo">Noche del {fechaCorta(datos.noche)}</p>}
        </div>
      </header>

      {datos && (
        <div className="fila">
          <button className="redondo" aria-label="Noche anterior" onClick={() => setNoche(sumarDias(datos.noche, -1))}>‹</button>
          <label className="oculto" htmlFor="noche">Noche</label>
          <input id="noche" className="campo" type="date" max={hoy} value={datos.noche} onChange={(e) => e.target.value && setNoche(e.target.value)} />
          <button className="redondo" aria-label="Noche siguiente" disabled={datos.noche >= hoy} onClick={() => setNoche(sumarDias(datos.noche, 1))}>›</button>
        </div>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {datos && !datos.turnos && <p className="aviso">Esa noche no se abrió la caja.</p>}
      {datos?.abiertos > 0 && <p className="aviso">La caja sigue abierta: ciérrala para poder liquidar.</p>}

      {datos?.turnos > 0 && config && (
        <>
          {datos.meseros.map((m) => (
            <section key={`${datos.noche}-${m.id}`} className="tarjeta" aria-label={m.nombre}>
              <div className="fila-precio">
                <span>
                  <span className="negrita grande-texto">{m.nombre}</span>
                  <span className="tenue pequeno"> · {(m.rol === 'personal' && m.cargo) || ROL[m.rol]}</span>
                </span>
                {m.liquidacion && <span className="verde negrita">✓ Liquidado</span>}
              </div>
              {m.liquidacion ? (
                <Liquidado mesero={m} onAnular={() => anular(m)} />
              ) : (
                <PorLiquidar
                  mesero={m}
                  config={config}
                  cerrada={!datos.abiertos}
                  onLiquidar={(tipo, valor) => hacer(() => api.post('/liquidaciones', { noche: datos.noche, usuario_id: m.id, tipo, valor }))}
                />
              )}
            </section>
          ))}
          {liquidados.length > 0 && (
            <section className="tarjeta">
              <div className="fila-precio total">
                <span>Total liquidado</span>
                <span>{dinero(liquidados.reduce((s, m) => s + m.liquidacion.total, 0))}</span>
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}

const textoPago = (tipo, valor, ventas) => (tipo === 'porcentaje' ? `${valor || 0} % de ${dinero(ventas)}` : 'Valor fijo');

// Lo que se propone al liquidar, según el rol (se puede cambiar antes de liquidar)
function pagoInicial(m, config) {
  if (m.rol === 'cajero') return { tipo: config.cajero_tipo, valor: config.cajero_valor };
  if (POR_DIA.includes(m.rol)) return { tipo: 'fijo', valor: m.pago_dia ?? '' };
  return { tipo: config.liquidacion_tipo, valor: config.liquidacion_valor };
}

function Desglose({ tipo, valor, ventas, propinas, pago }) {
  return (
    <>
      <div className="fila-precio">
        <span className="tenue">{textoPago(tipo, valor, ventas)}</span>
        <span>{dinero(pago)}</span>
      </div>
      {propinas > 0 && (
        <div className="fila-precio">
          <span className="tenue">Propinas</span>
          <span>{dinero(propinas)}</span>
        </div>
      )}
      <div className="fila-precio total">
        <span>Total</span>
        <span>{dinero(pago + propinas)}</span>
      </div>
    </>
  );
}

function PorLiquidar({ mesero, config, cerrada, onLiquidar }) {
  const [pago, setPago] = useState(() => pagoInicial(mesero, config));
  const n = Number(pago.valor) || 0;
  const porDia = POR_DIA.includes(mesero.rol);
  return (
    <>
      {mesero.rol === 'cajero' && <p className="tenue pequeno">Venta de la noche: {dinero(mesero.ventas)}</p>}
      {mesero.rol === 'mesero' && (
        <p className="tenue pequeno">
          Vendió {dinero(mesero.ventas)} en {mesero.cuentas} {mesero.cuentas === 1 ? 'cuenta' : 'cuentas'}
        </p>
      )}
      {porDia && <p className="tenue pequeno">Liquídalo solo si trabajó esta noche.</p>}
      <FormaDePago id={`m${mesero.id}`} soloFijo={porDia} tipo={pago.tipo} valor={pago.valor} onCambio={(tipo, valor) => setPago({ tipo, valor })} />
      <Desglose
        tipo={pago.tipo}
        valor={n}
        ventas={mesero.ventas}
        propinas={mesero.propinas}
        pago={pago.tipo === 'porcentaje' ? Math.round((mesero.ventas * n) / 100) : n}
      />
      <button className="boton principal" disabled={!cerrada || pago.valor === ''} onClick={() => onLiquidar(pago.tipo, pago.valor)}>
        Liquidar a {mesero.nombre}
      </button>
    </>
  );
}

function Liquidado({ mesero, onAnular }) {
  const l = mesero.liquidacion;
  return (
    <>
      <Desglose {...l} />
      {(l.ventas !== mesero.ventas || l.propinas !== mesero.propinas) && (
        <p className="aviso pequeno">Hubo cobros después de liquidar. Anúlala y vuelve a liquidar para incluirlos.</p>
      )}
      <button className="enlace izquierda" onClick={onAnular}>Anular liquidación</button>
    </>
  );
}

// % de las ventas o valor fijo. Al cambiar de tipo el valor se borra: 5 (%) no es $5.
// soloFijo: personal por día y auxiliares de barra, que no ganan sobre ventas
export function FormaDePago({ id, tipo, valor, onCambio, soloFijo = false }) {
  return (
    <div className="fila">
      {!soloFijo && [['porcentaje', '% de ventas'], ['fijo', 'Valor fijo']].map(([v, t]) => (
        <button type="button" key={v} className={tipo === v ? 'chip activo' : 'chip'} aria-pressed={tipo === v} onClick={() => v !== tipo && onCambio(v, '')}>
          {t}
        </button>
      ))}
      <label className="oculto" htmlFor={`pago-${id}`}>{tipo === 'porcentaje' ? 'Porcentaje de las ventas' : 'Valor fijo en pesos'}</label>
      <input
        id={`pago-${id}`}
        className="campo"
        type="number"
        min="0"
        max={tipo === 'porcentaje' ? 100 : undefined}
        step="any"
        inputMode="decimal"
        placeholder={tipo === 'porcentaje' ? '%' : '$'}
        value={valor}
        onChange={(e) => onCambio(tipo, e.target.value)}
      />
    </div>
  );
}
