import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import { dinero, nombreMetodo } from '../formato.js';
import { puede } from '../sesion.js';
import Conteo from './Conteo.jsx';
import { abrirCajon } from '../cajon.js';

const hora = (f) => new Date(f).toLocaleString('es-CO', { weekday: 'short', hour: 'numeric', minute: '2-digit' });

export default function Turno() {
  const [resumen, setResumen] = useState(undefined); // undefined = cargando, null = caja cerrada
  const [cierre, setCierre] = useState(null); // resultado del último cierre
  const [contando, setContando] = useState(false); // conteo de botellas después de cerrar
  const [baseFija, setBaseFija] = useState(null); // la pone el admin en Ajustes; null = no hay
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const cargar = useCallback(async () => {
    try {
      const [{ data: actual }, { data: config }] = await Promise.all([api.get('/turnos/actual'), api.get('/configuracion')]);
      setBaseFija(config.base_fija);
      setResumen(actual ? (await api.get('/turnos/actual/resumen')).data : null);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEvento('mesas:update', cargar); // cada cobro cambia el resumen
  useEvento('turno:update', cargar);

  return (
    <main className="pantalla">
      <header className="encabezado">
        <button className="redondo" aria-label="Volver a mesas" onClick={() => navigate('/mesas')}>‹</button>
        <div className="crece">
          <h1 className="titulo">
            Caja{' '}
            <button className="enlace ambar pequeno" onClick={() => navigate('/admin/reportes')}>
              Reportes
            </button>{' '}
            <button
              className="enlace ambar pequeno"
              onClick={async () => setError((await abrirCajon()) ? '' : 'No se pudo abrir el cajón: solo funciona en el PC de caja con el servicio del cajón encendido.')}
            >
              Abrir cajón
            </button>
          </h1>
          <p className="subtitulo">
            {resumen ? `Turno abierto ${hora(resumen.abierto_en)} · ${resumen.cajero}` : resumen === null ? 'Caja cerrada' : ''}
          </p>
        </div>
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {cierre && !contando && (
        <ResultadoCierre cierre={cierre} onListo={() => setCierre(null)} onContar={() => setContando(true)} />
      )}
      {contando && <Conteo turnoId={cierre?.id} onListo={() => { setContando(false); setCierre(null); }} />}
      {!cierre && !contando && resumen === null && (
        <>
          <Abrir key={baseFija} baseFija={baseFija} onAbierto={cargar} />
          {puede('admin') && (
            <button className="boton borde ancho" onClick={() => setContando(true)}>Contar botellas del último turno</button>
          )}
        </>
      )}
      {!cierre && !contando && resumen && <Abierto resumen={resumen} baseFija={baseFija} onCerrado={(c) => { setCierre(c); cargar(); }} />}
      {!cierre && !contando && resumen && !puede('bartender') && <Cobradas />}
    </main>
  );
}

// Cuentas ya pagadas en esta caja: de aquí se entra a hacer una devolución (solo caja y admin)
function Cobradas() {
  const [cuentas, setCuentas] = useState([]);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const cargar = useCallback(async () => {
    try {
      setCuentas((await api.get('/turnos/actual/cobradas')).data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEvento('mesas:update', cargar);

  return (
    <details className="tarjeta">
      <summary className="negrita">Cuentas cobradas ({cuentas.length}) · devoluciones</summary>
      <p className="tenue pequeno">Si el cliente devuelve algo que ya pagó (sellado), entra a su cuenta y toca Devolver en ese producto.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {cuentas.map((c) => (
        <button key={c.id} className="fila-precio enlace-fila" onClick={() => navigate(`/cobro/${c.id}`)}>
          <span>
            {[c.mesa, c.nombre_cliente].filter(Boolean).join(' · ') || `Cuenta ${c.id}`}{' '}
            <span className="tenue pequeno">
              {new Date(c.cerrada_en).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })} · {c.mesero ?? '—'}
              {c.con_devolucion && ' · con devolución'}
            </span>
          </span>
          <span>{dinero(c.total)}</span>
        </button>
      ))}
    </details>
  );
}

function Abrir({ baseFija, onAbierto }) {
  const [base, setBase] = useState(String(baseFija ?? ''));
  const fija = baseFija !== null && !puede('admin'); // con base fija, solo el admin puede abrir con otra
  const [error, setError] = useState('');

  async function abrir(e) {
    e.preventDefault();
    try {
      await api.post('/turnos/abrir', { base_inicial: base });
      onAbierto();
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  return (
    <form className="tarjeta formulario" onSubmit={abrir}>
      <div className="negrita grande-texto">Abrir caja</div>
      <p className="tenue pequeno">Mientras la caja esté cerrada no se pueden abrir mesas.</p>
      {fija ? (
        <div className="fila-precio">
          <span>Base fija en efectivo <span className="tenue pequeno">la define el administrador</span></span>
          <span className="cifra">{dinero(baseFija)}</span>
        </div>
      ) : (
        <>
          <label className="pequeno tenue" htmlFor="base">Base en efectivo (lo que hay en la caja para dar cambio)</label>
          <input id="base" className="campo" type="number" min="0" step="1000" inputMode="numeric" value={base} onChange={(e) => setBase(e.target.value)} autoFocus />
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="boton principal" disabled={base === ''}>Abrir caja con {dinero(base)}</button>
    </form>
  );
}

const claseDif = (dif) => (dif == null ? 'tenue' : dif < 0 ? 'rojo negrita' : dif > 0 ? 'ambar negrita' : 'verde negrita');
const textoDif = (dif) => (dif == null ? '—' : dif === 0 ? 'Cuadra' : `${dif > 0 ? '+' : ''}${dinero(dif)}`);

function Abierto({ resumen, baseFija, onCerrado }) {
  const [dejarBase, setDejarBase] = useState(true);
  const [contados, setContados] = useState({});
  const [notas, setNotas] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Solo se piden los medios que se usaron (y el efectivo siempre); los demás se cuentan en 0
  const visibles = resumen.metodos.filter((m) => m.metodo === 'efectivo' || m.esperado > 0);
  const listo = visibles.every((m) => contados[m.metodo] !== undefined && contados[m.metodo] !== '');
  const totalEsperado = visibles.reduce((s, m) => s + m.esperado, 0);
  const totalContado = visibles.reduce((s, m) => s + (Number(contados[m.metodo]) || 0), 0);
  const enEfectivo = Number(contados.efectivo) || 0;
  const baseQueda = baseFija !== null && dejarBase ? Math.min(enEfectivo, baseFija) : 0; // igual que el servidor

  async function cerrar(e) {
    e.preventDefault();
    const valor = (m) => contados[m] ?? 0;
    setEnviando(true);
    try {
      const { data } = await api.post('/turnos/actual/cerrar', {
        efectivo_contado: valor('efectivo'),
        contados: { tarjeta: valor('tarjeta'), nequi: valor('nequi'), daviplata: valor('daviplata'), transferencia: valor('transferencia') },
        notas,
        dejar_base: baseFija !== null && dejarBase,
      });
      onCerrado(data);
    } catch (err) {
      setError(mensajeError(err));
    }
    setEnviando(false);
  }

  return (
    <>
      <section className="tarjeta">
        <div className="fila-precio">
          <span className="tenue">Ventas del turno</span>
          <span className="cifra">{dinero(resumen.ventas)}</span>
        </div>
        <div className="fila-precio pequeno">
          <span className="tenue">Propinas</span>
          <span>{dinero(resumen.propinas)}</span>
        </div>
        <div className="fila-precio pequeno">
          <span className="tenue">Cuentas cobradas · abiertas</span>
          <span className={resumen.abiertas ? 'rojo negrita' : ''}>
            {resumen.pagadas} · {resumen.abiertas}
          </span>
        </div>
        <div className="fila-precio pequeno">
          <span className="tenue">Base inicial</span>
          <span>{dinero(resumen.base_inicial)}</span>
        </div>
        <div className="fila-precio total">
          <span>Total en caja</span>
          <span>{dinero(totalEsperado)}</span>
        </div>
        <p className="tenue pequeno">Ventas + propinas + base, en todos los medios de pago.</p>
      </section>

      <form className="tarjeta formulario" onSubmit={cerrar}>
        <div className="negrita grande-texto">Cerrar caja</div>
        <p className="tenue pequeno">Cuenta lo que hay en caja y lo recibido en cada medio. El efectivo esperado incluye la base y las propinas en efectivo.</p>
        <div className="cuadre cabecera tenue pequeno">
          <span>Medio</span>
          <span>Esperado</span>
          <span>Contado</span>
          <span>Diferencia</span>
        </div>
        {visibles.map((m) => {
          const contado = contados[m.metodo];
          const dif = contado === undefined || contado === '' ? null : Number(contado) - m.esperado;
          return (
            <div key={m.metodo} className="cuadre">
              <label htmlFor={`c-${m.metodo}`}>{nombreMetodo[m.metodo]}</label>
              <span>{dinero(m.esperado)}</span>
              <input
                id={`c-${m.metodo}`}
                className="campo"
                type="number"
                min="0"
                step="any"
                inputMode="numeric"
                value={contado ?? ''}
                onChange={(e) => setContados({ ...contados, [m.metodo]: e.target.value })}
              />
              <span className={claseDif(dif)}>{textoDif(dif)}</span>
            </div>
          );
        })}
        <div className="cuadre suma negrita">
          <span>Total</span>
          <span>{dinero(totalEsperado)}</span>
          <span>{dinero(totalContado)}</span>
          <span className={claseDif(listo ? totalContado - totalEsperado : null)}>{textoDif(listo ? totalContado - totalEsperado : null)}</span>
        </div>
        {baseFija !== null && (
          <label className="opcion">
            <input type="checkbox" checked={dejarBase} onChange={(e) => setDejarBase(e.target.checked)} />
            <span>Dejar la base fija de {dinero(baseFija)} en la caja para la próxima noche</span>
          </label>
        )}
        {listo && <Entrega contado={totalContado} efectivo={enEfectivo} base={baseQueda} baseFija={dejarBase ? baseFija : null} />}
        <label className="pequeno tenue" htmlFor="notas">Notas (opcional)</label>
        <input id="notas" className="campo" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej. faltante por cambio mal dado" />
        {resumen.abiertas > 0 && (
          <p className="aviso pequeno">
            Hay {resumen.abiertas} {resumen.abiertas === 1 ? 'cuenta abierta' : 'cuentas abiertas'}: cóbralas antes de cerrar.
          </p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="boton principal" disabled={!listo || resumen.abiertas > 0 || enviando}>Cerrar caja</button>
      </form>
    </>
  );
}

// Lo que se entrega al cerrar: todo lo contado menos la base que se queda en la caja
function Entrega({ contado, efectivo, base, baseFija }) {
  return (
    <>
      {base > 0 && (
        <div className="fila-precio pequeno">
          <span className="tenue">Se queda de base</span>
          <span>−{dinero(base)}</span>
        </div>
      )}
      {baseFija > base && <p className="rojo pequeno">Faltan {dinero(baseFija - base)} en efectivo para completar la base fija.</p>}
      <div className="fila-precio total">
        <span>Total a entregar</span>
        <span>{dinero(contado - base)}</span>
      </div>
      <div className="fila-precio pequeno">
        <span className="tenue">De eso, en efectivo</span>
        <span>{dinero(efectivo - base)}</span>
      </div>
    </>
  );
}

function ResultadoCierre({ cierre, onListo, onContar }) {
  const usados = cierre.metodos.filter((m) => m.metodo === 'efectivo' || m.esperado > 0 || m.contado > 0);
  return (
    <section className="tarjeta">
      <div className="negrita grande-texto">Caja cerrada</div>
      <div className="fila-precio">
        <span className="tenue">Ventas</span>
        <span className="cifra">{dinero(cierre.ventas)}</span>
      </div>
      <div className="fila-precio pequeno">
        <span className="tenue">Propinas</span>
        <span>{dinero(cierre.propinas)}</span>
      </div>
      {usados.map((m) => (
        <div key={m.metodo} className="fila-precio pequeno">
          <span>
            {nombreMetodo[m.metodo]} <span className="tenue">esperado {dinero(m.esperado)} · contado {dinero(m.contado)}</span>
          </span>
          <span className={claseDif(m.diferencia)}>{textoDif(m.diferencia)}</span>
        </div>
      ))}
      <div className="fila-precio total">
        <span>{cierre.diferencia < 0 ? 'Faltante' : cierre.diferencia > 0 ? 'Sobrante' : 'Cuadre'}</span>
        <span className={cierre.diferencia < 0 ? 'rojo' : ''}>{cierre.diferencia === 0 ? 'Perfecto' : dinero(Math.abs(cierre.diferencia))}</span>
      </div>
      <hr />
      <Entrega contado={cierre.contado} efectivo={cierre.metodos.find((m) => m.metodo === 'efectivo').contado} base={cierre.base_dejada} />
      {puede('admin') ? (
        <>
          <button className="boton principal ancho" onClick={onContar}>Contar botellas</button>
          <button className="boton borde ancho" onClick={onListo}>Terminar sin contar</button>
        </>
      ) : (
        <button className="boton principal ancho" onClick={onListo}>Terminar</button>
      )}
    </section>
  );
}
