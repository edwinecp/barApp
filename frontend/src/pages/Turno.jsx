import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import { dinero, nombreMetodo } from '../formato.js';
import Conteo from './Conteo.jsx';

const hora = (f) => new Date(f).toLocaleString('es-CO', { weekday: 'short', hour: 'numeric', minute: '2-digit' });

export default function Turno() {
  const [resumen, setResumen] = useState(undefined); // undefined = cargando, null = caja cerrada
  const [cierre, setCierre] = useState(null); // resultado del último cierre
  const [contando, setContando] = useState(false); // conteo de botellas después de cerrar
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const cargar = useCallback(async () => {
    try {
      const actual = (await api.get('/turnos/actual')).data;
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
      {cierre && contando && <Conteo turnoId={cierre.id} onListo={() => { setContando(false); setCierre(null); }} />}
      {!cierre && resumen === null && <Abrir onAbierto={cargar} />}
      {!cierre && resumen && <Abierto resumen={resumen} onCerrado={(c) => { setCierre(c); cargar(); }} />}
    </main>
  );
}

function Abrir({ onAbierto }) {
  const [base, setBase] = useState('');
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
      <label className="pequeno tenue" htmlFor="base">Base en efectivo (lo que hay en la caja para dar cambio)</label>
      <input id="base" className="campo" type="number" min="0" step="1000" inputMode="numeric" value={base} onChange={(e) => setBase(e.target.value)} autoFocus />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="boton principal" disabled={base === ''}>Abrir caja con {dinero(base)}</button>
    </form>
  );
}

function Abierto({ resumen, onCerrado }) {
  const [contados, setContados] = useState({});
  const [notas, setNotas] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  // Solo se piden los medios que se usaron (y el efectivo siempre); los demás se cuentan en 0
  const visibles = resumen.metodos.filter((m) => m.metodo === 'efectivo' || m.esperado > 0);
  const listo = visibles.every((m) => contados[m.metodo] !== undefined && contados[m.metodo] !== '');

  async function cerrar(e) {
    e.preventDefault();
    const valor = (m) => contados[m] ?? 0;
    setEnviando(true);
    try {
      const { data } = await api.post('/turnos/actual/cerrar', {
        efectivo_contado: valor('efectivo'),
        contados: { tarjeta: valor('tarjeta'), nequi: valor('nequi'), daviplata: valor('daviplata'), transferencia: valor('transferencia') },
        notas,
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
              <span className={dif == null ? 'tenue' : dif < 0 ? 'rojo negrita' : dif > 0 ? 'ambar negrita' : 'verde negrita'}>
                {dif == null ? '—' : dif === 0 ? 'Cuadra' : `${dif > 0 ? '+' : ''}${dinero(dif)}`}
              </span>
            </div>
          );
        })}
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

function ResultadoCierre({ cierre, onListo, onContar }) {
  const usados = cierre.metodos.filter((m) => m.metodo === 'efectivo' || m.esperado > 0 || m.contado > 0);
  return (
    <section className="tarjeta">
      <div className="negrita grande-texto">Caja cerrada</div>
      <div className="fila-precio">
        <span className="tenue">Ventas</span>
        <span className="cifra">{dinero(cierre.ventas)}</span>
      </div>
      {usados.map((m) => (
        <div key={m.metodo} className="fila-precio pequeno">
          <span>
            {nombreMetodo[m.metodo]} <span className="tenue">esperado {dinero(m.esperado)} · contado {dinero(m.contado)}</span>
          </span>
          <span className={m.diferencia < 0 ? 'rojo negrita' : m.diferencia > 0 ? 'ambar negrita' : 'verde negrita'}>
            {m.diferencia === 0 ? 'Cuadra' : `${m.diferencia > 0 ? '+' : ''}${dinero(m.diferencia)}`}
          </span>
        </div>
      ))}
      <div className="fila-precio total">
        <span>{cierre.diferencia < 0 ? 'Faltante' : cierre.diferencia > 0 ? 'Sobrante' : 'Cuadre'}</span>
        <span className={cierre.diferencia < 0 ? 'rojo' : ''}>{cierre.diferencia === 0 ? 'Perfecto' : dinero(Math.abs(cierre.diferencia))}</span>
      </div>
      <button className="boton principal ancho" onClick={onContar}>Contar botellas</button>
      <button className="boton borde ancho" onClick={onListo}>Terminar sin contar</button>
    </section>
  );
}
