import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import { getUsuario, puede } from '../sesion.js';
import { DIRECTO_AL_DUENO, dinero, fechaCorta, nocheDe, nombreMetodo, sumarDias } from '../formato.js';
import { cierreNoche, comprobanteFondo, comprobanteNomina, imprimir, juntos } from '../imprimir.js';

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
      return true;
    } catch (e) {
      setError(mensajeError(e));
      return false;
    }
  }

  function anular(m) {
    const motivo = window.prompt(`¿Por qué se anula la liquidación de ${m.nombre}?`);
    if (motivo?.trim()) hacer(() => api.post(`/liquidaciones/${m.liquidacion.id}/anular`, { motivo }));
  }

  const hoy = nocheDe(Date.now());
  const primeroGastos = useLocation().hash === '#gastos'; // desde el menú de administración: los gastos arriba
  const liquidados = [...(datos?.meseros.filter((m) => m.liquidacion).map((m) => m.liquidacion) ?? []), ...(datos?.otros ?? [])];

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

      {primeroGastos && <Gastos hoy={hoy} onCambio={cargar} />}
      {error && <p className="error" role="alert">{error}</p>}
      {datos && !datos.turnos && <p className="aviso">Esa noche no se abrió la caja.</p>}
      {datos?.abiertos > 0 && <p className="aviso">La caja sigue abierta: ciérrala para poder liquidar.</p>}

      {datos?.turnos > 0 && config && (
        <>
          <VentasNoche datos={datos} liquidados={liquidados} />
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
                <Liquidado mesero={m} noche={datos.noche} onAnular={() => anular(m)} />
              ) : (
                <PorLiquidar
                  mesero={m}
                  config={config}
                  cerrada={!datos.abiertos}
                  turnoSugerido={datos.turno}
                  onLiquidar={(tipo, valor, turno) => hacer(() => api.post('/liquidaciones', { noche: datos.noche, usuario_id: m.id, tipo, valor, turno }))}
                />
              )}
            </section>
          ))}
          <Otros
            noche={datos.noche}
            otros={datos.otros}
            cerrada={!datos.abiertos}
            onPagar={(nombre, valor) => hacer(() => api.post('/liquidaciones/otro', { noche: datos.noche, nombre, valor }))}
            onAnular={(o) => {
              const motivo = window.prompt(`¿Por qué se anula el pago a ${o.nombre}?`);
              if (motivo?.trim()) hacer(() => api.post(`/liquidaciones/${o.id}/anular`, { motivo }));
            }}
          />
          <Fondo personas={datos.meseros} />
          {liquidados.length > 0 && (
            <section className="tarjeta">
              <div className="fila-precio total">
                <span>Total liquidado</span>
                <span>{dinero(liquidados.reduce((s, l) => s + l.total, 0))}</span>
              </div>
            </section>
          )}
        </>
      )}
      {!primeroGastos && <Gastos hoy={hoy} onCambio={cargar} />}
    </main>
  );
}

// Ventas de la noche para el cajero (que administra el bar): cobrado, propinas, venta, nómina y neto
function VentasNoche({ datos, liquidados }) {
  const cobrado = datos.metodos.reduce((t, m) => t + m.monto, 0);
  const propinas = datos.metodos.reduce((t, m) => t + m.propina, 0);
  const ventas = cobrado - propinas;
  const nomina = liquidados.reduce((t, l) => t + l.pago, 0); // sin propinas: esas no salen de la venta
  const neto = ventas - nomina;
  // De qué se compone la nómina: cada liquidado (con su nombre) y cada otro pago o gasto de la noche
  const detalleNomina = [
    ...datos.meseros.filter((m) => m.liquidacion).map((m) => ({ nombre: m.nombre, pago: m.liquidacion.pago })),
    ...datos.otros,
  ].filter((d) => d.pago > 0);
  const alDueno = datos.metodos.filter((m) => DIRECTO_AL_DUENO.includes(m.metodo)).reduce((t, m) => t + m.monto, 0);
  const entrega = neto - alDueno; // el cajero pagó propinas, nómina y gastos con lo que recibió
  const resumen = {
    noche: fechaCorta(datos.noche),
    abierta: datos.abiertos > 0,
    metodos: datos.metodos.map((m) => ({ nombre: nombreMetodo[m.metodo] ?? m.metodo, monto: m.monto })),
    cobrado,
    propinas,
    ventas,
    nomina,
    neto,
    alDueno,
    entrega,
    quien: getUsuario()?.nombre,
  };
  return (
    <section className="tarjeta" aria-label="Ventas de la noche">
      <div className="fila-precio">
        <span className="negrita grande-texto">Ventas de la noche</span>
        <button className="enlace" onClick={() => imprimir(cierreNoche(resumen))} aria-label="Imprimir ventas de la noche en la tirilla">
          🖨 Imprimir
        </button>
      </div>
      {datos.abiertos > 0 && <p className="aviso pequeno">La caja sigue abierta: estas cifras todavía pueden cambiar.</p>}
      {datos.metodos.map((m) => (
        <div key={m.metodo} className="fila-precio pequeno">
          <span className="tenue">{nombreMetodo[m.metodo] ?? m.metodo}</span>
          <span>{dinero(m.monto)}</span>
        </div>
      ))}
      <div className="fila-precio">
        <span>Total cobrado</span>
        <span className="negrita">{dinero(cobrado)}</span>
      </div>
      <div className="fila-precio">
        <span className="tenue">Propinas <span className="pequeno">(de los meseros y el fondo)</span></span>
        <span>−{dinero(propinas)}</span>
      </div>
      <div className="fila-precio">
        <span>Venta</span>
        <span className="negrita">{dinero(ventas)}</span>
      </div>
      <div className="fila-precio">
        <span className="tenue">Nómina y otros gastos <span className="pequeno">(sin propinas)</span></span>
        <span>−{dinero(nomina)}</span>
      </div>
      {detalleNomina.length > 0 && (
        <details className="pequeno">
          <summary className="tenue">Ver detalle ({detalleNomina.length})</summary>
          {detalleNomina.map((d, i) => (
            <div key={i} className="fila-precio">
              <span className="tenue">{d.nombre}{d.motivo ? ` · ${d.motivo}` : ''}</span>
              <span>{dinero(d.pago)}</span>
            </div>
          ))}
        </details>
      )}
      <div className="fila-precio total">
        <span>Neto de la noche</span>
        <span className={neto < 0 ? 'rojo' : 'verde'}>{dinero(neto)}</span>
      </div>
      {alDueno > 0 && (
        <div className="fila-precio">
          <span className="tenue">Datáfono <span className="pequeno">(le llega directo al dueño)</span></span>
          <span>−{dinero(alDueno)}</span>
        </div>
      )}
      <div className="fila-precio total">
        <span>Entrega el cajero</span>
        <span className={entrega < 0 ? 'rojo' : 'ambar'}>{dinero(entrega)}</span>
      </div>
      <p className="tenue pequeno">Lo que el cajero le debe al dueño: lo que recibió en efectivo, Nequi y transferencias, menos las propinas, la nómina y los gastos que pagó.</p>
      <p className="tenue pequeno">Suma lo ya liquidado y los otros pagos y gastos anotados; regístralos todos para ver el neto final.</p>
    </section>
  );
}

// Pagos de la noche a quien no tiene usuario en la app (aseo, portería, DJ…): nombre y valor
function Otros({ noche, otros, cerrada, onPagar, onAnular }) {
  const [nombre, setNombre] = useState('');
  const [valor, setValor] = useState('');
  async function pagar(e) {
    e.preventDefault();
    if (await onPagar(nombre.trim(), valor)) {
      setNombre('');
      setValor('');
    }
  }
  return (
    <section className="tarjeta" aria-label="Otros pagos y gastos de la noche">
      <span className="negrita grande-texto">Otros pagos y gastos de la noche</span>
      <p className="tenue pequeno">Personas sin usuario en la app (aseo, portería, DJ…) y otros gastos pagados con la plata de la noche (hielo, transporte…).</p>
      {otros.map((o) => (
        <div key={o.id} className="fila-precio">
          <span>
            {o.nombre}{' '}
            <button type="button" className="enlace" onClick={() => onAnular(o)}>Anular</button>{' '}
            <button
              type="button"
              className="enlace"
              aria-label={`Imprimir comprobante de ${o.nombre}`}
              onClick={() =>
                imprimir(comprobanteNomina({ titulo: 'COMPROBANTE DE PAGO', noche: fechaCorta(noche), nombre: o.nombre, detalle: 'Pago de la noche', pago: o.pago, total: o.total, quien: getUsuario()?.nombre }))
              }
            >
              🖨
            </button>
          </span>
          <span>{dinero(o.total)}</span>
        </div>
      ))}
      <form className="formulario" onSubmit={pagar}>
        <div className="fila">
          <label className="oculto" htmlFor="otro-nombre">Nombre</label>
          <input id="otro-nombre" className="campo" placeholder="Nombre o gasto (ej. Juan · DJ, Hielo)" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <label className="oculto" htmlFor="otro-valor">Valor</label>
          <input id="otro-valor" className="campo" type="number" min="1" inputMode="numeric" placeholder="$" value={valor} onChange={(e) => setValor(e.target.value)} />
        </div>
        <button className="boton borde" disabled={!cerrada || !nombre.trim() || !(Number(valor) > 0)}>
          Pagar{nombre.trim() ? ` a ${nombre.trim()}` : ''}
        </button>
      </form>
    </section>
  );
}

// Gastos del negocio: plata que sale en cualquier momento (préstamos, 4x1000, compras…). No depende de que la caja
// esté cerrada ni de que ese día se haya abierto. Entra en el neto del día del gasto.
const cuando = (ts) => new Date(ts).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });
function Gastos({ hoy, onCambio }) {
  const vacio = { fecha: hoy, nombre: '', motivo: '', valor: '' };
  const [gastos, setGastos] = useState([]);
  const [g, setG] = useState(vacio);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      setGastos((await api.get('/liquidaciones/gastos')).data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  async function registrar(e) {
    e.preventDefault();
    if (!window.confirm(`¿Registrar gasto de ${dinero(g.valor)} a ${g.nombre.trim()}?`)) return;
    try {
      setGastos((await api.post('/liquidaciones/gasto', g)).data);
      setG(vacio);
      setError('');
      onCambio();
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  async function anular(x) {
    const motivo = window.prompt(`¿Por qué se anula el gasto de ${dinero(x.pago)} a ${x.nombre}?`);
    if (!motivo?.trim()) return;
    try {
      await api.post(`/liquidaciones/${x.id}/anular`, { motivo });
      await cargar();
      onCambio();
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  const campo = (k) => ({ value: g[k], onChange: (e) => setG({ ...g, [k]: e.target.value }) });
  const listo = g.fecha && g.nombre.trim() && g.motivo.trim() && Number(g.valor) > 0;
  return (
    <section id="gastos" className="tarjeta" aria-label="Gastos del negocio">
      <span className="negrita grande-texto">Gastos del negocio</span>
      <p className="tenue pequeno">Plata que sale del negocio en cualquier momento (a Julio, 4x1000, compras…). Se resta del neto del día del gasto.</p>
      <form className="formulario" onSubmit={registrar}>
        <label htmlFor="gasto-fecha">Día del gasto</label>
        <input id="gasto-fecha" className="campo" type="date" max={hoy} {...campo('fecha')} />
        <label htmlFor="gasto-nombre">A quién</label>
        <input id="gasto-nombre" className="campo" maxLength={60} placeholder="Ej. Julio, Banco" {...campo('nombre')} />
        <label htmlFor="gasto-motivo">Motivo</label>
        <input id="gasto-motivo" className="campo" maxLength={200} placeholder="Ej. Préstamo, 4x1000 de la semana" {...campo('motivo')} />
        <label htmlFor="gasto-valor">Valor</label>
        <input id="gasto-valor" className="campo" type="number" min="1" inputMode="numeric" placeholder="$" {...campo('valor')} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="boton principal" disabled={!listo}>Registrar gasto</button>
      </form>
      {gastos.length > 0 && <p className="tenue pequeno">Últimos gastos</p>}
      {gastos.map((x) => (
        <div key={x.id} className="fila-precio renglon">
          <span>
            <span className="negrita">{x.nombre}</span> · {x.motivo}
            <br />
            <span className="tenue pequeno">
              Día {fechaCorta(x.noche)} · anotado {cuando(x.creado_en)} por {x.registro}
            </span>
            <br />
            <button type="button" className="enlace" onClick={() => anular(x)}>Anular</button>{' '}
            <button
              type="button"
              className="enlace"
              aria-label={`Imprimir comprobante del gasto a ${x.nombre}`}
              onClick={() =>
                imprimir(comprobanteNomina({ titulo: 'COMPROBANTE DE GASTO', noche: fechaCorta(x.noche), nombre: x.nombre, detalle: x.motivo, pago: x.pago, total: x.pago, quien: getUsuario()?.nombre }))
              }
            >
              🖨
            </button>
          </span>
          <span className="negrita">{dinero(x.pago)}</span>
        </div>
      ))}
    </section>
  );
}

// Fondo de propinas del personal: se llena al liquidar a los meseros y se reparte cuando se decida
function Fondo({ personas }) {
  const [fondo, setFondo] = useState(null);
  const [f, setF] = useState({ usuario_id: '', monto: '', nota: '' });
  const [nombres, setNombres] = useState(['']);
  const [montoIguales, setMontoIguales] = useState(''); // vacío = todo el saldo
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      setFondo((await api.get('/liquidaciones/fondo')).data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar, personas]); // personas cambia al liquidar o anular: el saldo también

  async function hacer(llamada) {
    try {
      setFondo((await llamada()).data);
      setError('');
      return true;
    } catch (e) {
      setError(mensajeError(e));
      return false;
    }
  }

  async function repartir(e) {
    e.preventDefault();
    if (await hacer(() => api.post('/liquidaciones/fondo', f))) setF({ usuario_id: '', monto: '', nota: '' });
  }

  async function repartirIguales(e) {
    e.preventDefault();
    const quienes = nombres.map((n) => n.trim()).filter(Boolean);
    const total = montoIguales === '' ? fondo.saldo : Number(montoIguales);
    const cada = Math.floor(total / quienes.length);
    if (!window.confirm(`¿Repartir ${dinero(cada * quienes.length)}: ${dinero(cada)} para cada uno de ${quienes.join(', ')}?`)) return;
    try {
      const { data } = await api.post('/liquidaciones/fondo/repartir', { nombres: quienes, monto: total });
      setFondo(data);
      setError('');
      setNombres(['']);
      setMontoIguales('');
      // Los repartos nuevos son los primeros de la lista (vienen del más reciente al más viejo)
      if (window.confirm('¿Imprimir los comprobantes para que firmen?')) {
        imprimir(juntos(data.repartos.slice(0, quienes.length).reverse().map((r) => comprobanteFondo({ ...r, quien: getUsuario()?.nombre }))));
      }
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  function anular(r) {
    const motivo = window.prompt(`¿Por qué se anula lo entregado a ${r.nombre}?`);
    if (motivo?.trim()) hacer(() => api.post(`/liquidaciones/fondo/${r.id}/anular`, { motivo }));
  }

  if (!fondo) return error ? <p className="error" role="alert">{error}</p> : null;
  return (
    <section className="tarjeta" aria-label="Fondo de propinas del personal">
      <div className="fila-precio">
        <span className="negrita grande-texto">Fondo de propinas</span>
        <span className="negrita grande-texto ambar">{dinero(fondo.saldo)}</span>
      </div>
      {fondo.noches?.length > 0 && (
        <p className="pequeno">
          <span className="tenue">Entró: </span>
          {fondo.noches.map((n) => `${fechaCorta(n.noche)} ${dinero(n.fondo)}`).join(' · ')}
        </p>
      )}
      <p className="tenue pequeno">
        Lo que se aparta de las propinas de los meseros al liquidarlos (el % está en Ajustes) más toda la propina de mostrador, para el personal de aseo y servicios varios.
      </p>
      <form className="formulario" onSubmit={repartirIguales} aria-label="Repartir en partes iguales">
        <span className="negrita">Repartir en partes iguales</span>
        {nombres.map((n, k) => (
          <div key={k} className="fila">
            <label className="oculto" htmlFor={`igual-${k}`}>Persona {k + 1}</label>
            <input
              id={`igual-${k}`}
              className="campo"
              placeholder={`Persona ${k + 1} (ej. Rosa · aseo)`}
              maxLength={60}
              value={n}
              onChange={(e) => setNombres(nombres.map((x, j) => (j === k ? e.target.value : x)))}
            />
            {nombres.length > 1 && (
              <button type="button" className="redondo" aria-label={`Quitar persona ${k + 1}`} onClick={() => setNombres(nombres.filter((_, j) => j !== k))}>
                ×
              </button>
            )}
          </div>
        ))}
        <button type="button" className="enlace izquierda" onClick={() => setNombres([...nombres, ''])}>
          + Agregar persona
        </button>
        <label className="tenue pequeno" htmlFor="igual-monto">Cuánto se reparte (vacío = todo el fondo)</label>
        <input id="igual-monto" className="campo" type="number" min="1" inputMode="numeric" placeholder={dinero(fondo.saldo)} value={montoIguales} onChange={(e) => setMontoIguales(e.target.value)} />
        {(() => {
          const n = nombres.filter((x) => x.trim()).length;
          const total = montoIguales === '' ? fondo.saldo : Number(montoIguales) || 0;
          return (
            <>
              {n > 0 && total > 0 && (
                <p className="fila-precio">
                  <span>A cada uno ({n})</span>
                  <span className="negrita ambar">{dinero(Math.floor(total / n))}</span>
                </p>
              )}
              <button className="boton principal" disabled={!n || !(Math.floor(total / n) > 0)}>Repartir</button>
            </>
          );
        })()}
      </form>
      <form className="formulario" onSubmit={repartir}>
        <span className="negrita">Entregar a alguien con usuario</span>
        <label className="oculto" htmlFor="fondo-persona">A quién</label>
        <select id="fondo-persona" className="campo" value={f.usuario_id} onChange={(e) => setF({ ...f, usuario_id: e.target.value })}>
          <option value="">¿A quién se le da?</option>
          {personas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre} · {(p.rol === 'personal' && p.cargo) || ROL[p.rol]}
            </option>
          ))}
        </select>
        <div className="fila">
          <label className="oculto" htmlFor="fondo-monto">Valor</label>
          <input id="fondo-monto" className="campo" type="number" min="1" inputMode="numeric" placeholder="$" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} />
          <label className="oculto" htmlFor="fondo-nota">Nota</label>
          <input id="fondo-nota" className="campo" placeholder="Nota (opcional)" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} />
        </div>
        <button className="boton borde" disabled={!f.usuario_id || !(Number(f.monto) > 0)}>Entregar del fondo</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {fondo.repartos.map((r) => (
        <div key={r.id} className={r.anulado_en ? 'fila-precio pequeno tachada' : 'fila-precio pequeno'}>
          <span>
            {new Date(r.creado_en).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' })} · {r.nombre}
            {r.nota && <span className="tenue"> · {r.nota}</span>}
            {!r.anulado_en && (
              <>
                <button type="button" className="enlace" onClick={() => anular(r)}> Anular</button>{' '}
                <button
                  type="button"
                  className="enlace"
                  aria-label={`Imprimir comprobante de ${r.nombre}`}
                  onClick={() => imprimir(comprobanteFondo({ ...r, quien: getUsuario()?.nombre }))}
                >
                  🖨
                </button>
              </>
            )}
          </span>
          <span>{dinero(r.monto)}</span>
        </div>
      ))}
    </section>
  );
}

const textoPago = (tipo, valor, ventas) => (tipo === 'porcentaje' ? `${valor || 0} % de ${dinero(ventas)}` : 'Valor fijo');
// Comisión por las ventas de barra sin mesero (ya va sumada en pago); el % se deduce de lo congelado
const textoBarra = (ventas, pago) => `${(Math.round((pago / ventas) * 1000) / 10).toLocaleString('es-CO')} % de barra (${dinero(ventas)})`;

// Lo que se propone al liquidar, según el rol (se puede cambiar antes de liquidar)
function pagoInicial(m, config) {
  // Quien gana lo de barra sin haber abierto caja esa noche: solo la comisión de barra
  if (m.rol === 'cajero' && !m.abrio_caja) return { tipo: 'fijo', valor: 0 };
  if (m.rol === 'cajero') return { tipo: config.cajero_tipo, valor: config.cajero_valor };
  if (POR_DIA.includes(m.rol)) return { tipo: 'fijo', valor: m.pago_dia ?? '' };
  return { tipo: config.liquidacion_tipo, valor: config.liquidacion_valor };
}

// Parte las propinas como el servidor: el % del fondo en pesos enteros, el resto para el mesero
const partir = (propinas, pct) => {
  const fondo = Math.round((propinas * (Number(pct) || 0)) / 100);
  return { propinas: propinas - fondo, fondo };
};

function Desglose({ tipo, valor, ventas, propinas, fondo, pago, barra_ventas = 0, barra_pago = 0, turno = 0 }) {
  return (
    <>
      {turno > 0 && (
        <div className="fila-precio">
          <span className="tenue">Turno de la noche</span>
          <span>{dinero(turno)}</span>
        </div>
      )}
      <div className="fila-precio">
        <span className="tenue">{textoPago(tipo, valor, ventas)}</span>
        <span>{dinero(pago - barra_pago - turno)}</span>
      </div>
      {barra_pago > 0 && (
        <div className="fila-precio">
          <span className="tenue">{textoBarra(barra_ventas, barra_pago)}</span>
          <span>{dinero(barra_pago)}</span>
        </div>
      )}
      {propinas > 0 && (
        <div className="fila-precio">
          <span className="tenue">Propinas{fondo > 0 && ' (su parte)'}</span>
          <span>{dinero(propinas)}</span>
        </div>
      )}
      {fondo > 0 && (
        <div className="fila-precio pequeno">
          <span className="tenue">Al fondo del personal</span>
          <span className="tenue">{dinero(fondo)}</span>
        </div>
      )}
      <div className="fila-precio total">
        <span>Total</span>
        <span>{dinero(pago + propinas)}</span>
      </div>
    </>
  );
}

// turnoSugerido: valor por noche del mesero (vie y sáb más alto); el cajero lo puede cambiar antes de liquidar
function PorLiquidar({ mesero, config, turnoSugerido, cerrada, onLiquidar }) {
  const [pago, setPago] = useState(() => pagoInicial(mesero, config));
  const esMesero = mesero.rol === 'mesero';
  const [turno, setTurno] = useState(esMesero ? String(turnoSugerido ?? 0) : '0');
  const n = Number(pago.valor) || 0;
  const t = Number(turno) || 0;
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
      {esMesero && (
        <div className="fila">
          <label htmlFor={`turno-${mesero.id}`} className="crece">Turno de la noche</label>
          <input
            id={`turno-${mesero.id}`}
            className="campo"
            type="number"
            inputMode="numeric"
            min="0"
            step="1000"
            value={turno}
            onChange={(e) => setTurno(e.target.value)}
            placeholder="$"
          />
        </div>
      )}
      <FormaDePago id={`m${mesero.id}`} soloFijo={porDia} tipo={pago.tipo} valor={pago.valor} onCambio={(tipo, valor) => setPago({ tipo, valor })} />
      <Desglose
        tipo={pago.tipo}
        valor={n}
        ventas={mesero.ventas}
        {...partir(mesero.propinas, config.fondo_pct)}
        barra_ventas={mesero.barra_ventas}
        barra_pago={mesero.barra_pago}
        turno={t}
        pago={(pago.tipo === 'porcentaje' ? Math.round((mesero.ventas * n) / 100) : n) + mesero.barra_pago + t}
      />
      <button className="boton principal" disabled={!cerrada || pago.valor === ''} onClick={() => onLiquidar(pago.tipo, pago.valor, esMesero ? t : 0)}>
        Liquidar a {mesero.nombre}
      </button>
    </>
  );
}

function Liquidado({ mesero, noche, onAnular }) {
  const l = mesero.liquidacion;
  const ticket = () =>
    imprimir(
      comprobanteNomina({
        noche: fechaCorta(noche),
        nombre: mesero.nombre,
        cargo: (mesero.rol === 'personal' && mesero.cargo) || ROL[mesero.rol],
        detalle: (l.turno > 0 ? `Turno ${dinero(l.turno)} + ` : '') + textoPago(l.tipo, l.valor, l.ventas) + (l.barra_pago > 0 ? ` + ${textoBarra(l.barra_ventas, l.barra_pago)}` : ''),
        pago: l.pago,
        propinas: l.propinas,
        fondo: l.fondo,
        total: l.total,
        quien: getUsuario()?.nombre,
      }),
    );
  return (
    <>
      <Desglose {...l} />
      {(l.ventas !== mesero.ventas || l.barra_ventas !== mesero.barra_ventas || l.propinas + l.fondo !== mesero.propinas) && (
        <p className="aviso pequeno">Hubo cobros después de liquidar. Anúlala y vuelve a liquidar para incluirlos.</p>
      )}
      <div className="fila-precio">
        <button className="enlace izquierda" onClick={onAnular}>Anular liquidación</button>
        <button className="enlace" onClick={ticket} aria-label={`Imprimir comprobante de ${mesero.nombre}`}>🖨 Imprimir comprobante</button>
      </div>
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
