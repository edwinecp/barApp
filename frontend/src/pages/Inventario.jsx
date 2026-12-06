import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import { costoPor, dinero, existencias, paginar } from '../formato.js';
import { puede } from '../sesion.js';
import Paginador from '../Paginador.jsx';

const TIPOS = { venta: 'Venta', anulacion: 'Anulación', compra: 'Compra', merma: 'Merma', ajuste: 'Ajuste' };

export default function Inventario() {
  const [insumos, setInsumos] = useState([]);
  const [error, setError] = useState('');
  const [buscar, setBuscar] = useState('');
  const [soloBajos, setSoloBajos] = useState(() => new URLSearchParams(location.search).has('bajos')); // desde el aviso de Mesas
  const [abierto, setAbierto] = useState(null);
  const [pagina, setPagina] = useState(0);

  const cargar = useCallback(async () => {
    try {
      setInsumos((await api.get('/inventario')).data);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEvento('barra:update', cargar); // las ventas y anulaciones mueven el stock

  const texto = buscar.trim().toLowerCase();
  const visibles = insumos.filter((i) => (!soloBajos || i.bajo) && i.nombre.toLowerCase().includes(texto));
  const hoja = paginar(visibles, pagina);
  const valor = insumos.reduce((s, i) => s + i.valor, 0);
  const bajos = insumos.filter((i) => i.bajo).length;

  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to={puede('admin') ? '/admin' : '/mesas'} className="redondo" aria-label="Volver">‹</Link>
        <div className="crece">
          <h1 className="titulo">Inventario</h1>
          <p className="subtitulo">
            Valor {dinero(valor)} · <span className={bajos ? 'rojo' : ''}>{bajos} bajo el mínimo</span>
          </p>
        </div>
      </header>

      <div className="fila">
        <label className="oculto" htmlFor="buscar">Buscar insumo</label>
        <input id="buscar" className="campo" placeholder="Buscar (ej. Buchanan's)" value={buscar} onChange={(e) => { setBuscar(e.target.value); setPagina(0); }} />
        <button className={soloBajos ? 'chip activo' : 'chip'} aria-pressed={soloBajos} onClick={() => { setSoloBajos(!soloBajos); setPagina(0); }}>
          Bajo mínimo
        </button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="lista">
        {hoja.items.map((i) => (
          <div key={i.id}>
            <button className="producto fila-boton" aria-expanded={abierto === i.id} onClick={() => setAbierto(abierto === i.id ? null : i.id)}>
              <div className="crece">
                <div className="negrita">{i.nombre}</div>
                <div className="tenue pequeno">
                  mín. {existencias(i.stock_minimo, i.unidad, i.contenido)} · {costoPor(i.costo_unidad, i.unidad, i.contenido)}
                </div>
              </div>
              <div className="derecha">
                <div className={i.bajo ? 'negrita rojo' : 'negrita'}>{existencias(i.stock_actual, i.unidad, i.contenido)}</div>
                <div className="tenue pequeno">{dinero(i.valor)}</div>
              </div>
            </button>
            {abierto === i.id && <Detalle insumo={i} onCambio={cargar} />}
          </div>
        ))}
        {!visibles.length && <p className="tenue">No hay insumos que coincidan.</p>}
        <Paginador pagina={hoja.pagina} paginas={hoja.paginas} onCambio={setPagina} />
      </div>
    </main>
  );
}

function Detalle({ insumo, onCambio }) {
  const [modo, setModo] = useState(null); // 'compra' | 'merma' | 'ajuste'
  const [movs, setMovs] = useState([]);

  const cargarMovs = useCallback(async () => {
    setMovs((await api.get('/inventario/movimientos', { params: { insumo_id: insumo.id } })).data);
  }, [insumo.id]);
  useEffect(() => {
    cargarMovs().catch(() => {});
  }, [cargarMovs, insumo.stock_actual]);

  return (
    <section className="tarjeta detalle" aria-label={`Movimientos de ${insumo.nombre}`}>
      {puede('admin') && (
        <div className="acciones">
          {[['compra', 'Registrar compra'], ['merma', 'Merma'], ['ajuste', 'Ajuste / conteo']].map(([m, t]) => (
            <button key={m} className={modo === m ? 'boton principal chico' : 'boton borde chico'} onClick={() => setModo(modo === m ? null : m)}>
              {t}
            </button>
          ))}
        </div>
      )}
      {modo && <Formulario key={modo} modo={modo} insumo={insumo} onListo={() => { setModo(null); onCambio(); }} />}

      <div className="negrita receta-titulo">Historial</div>
      {!movs.length && <p className="tenue pequeno">Sin movimientos.</p>}
      {movs.map((m) => (
        <div key={m.id} className="movimiento">
          <div className="crece">
            <div>
              {TIPOS[m.tipo]}
              {m.motivo && <span className="tenue"> · {m.motivo}</span>}
            </div>
            <div className="tenue pequeno">
              {new Date(m.creado_en).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
              {m.usuario && ` · ${m.usuario}`}
              {m.costo_total != null && ` · ${dinero(m.costo_total)}`}
            </div>
          </div>
          <span className={m.cantidad < 0 ? 'rojo negrita' : 'verde negrita'}>
            {m.cantidad > 0 ? '+' : ''}
            {existencias(m.cantidad, m.unidad, insumo.contenido)}
          </span>
        </div>
      ))}
    </section>
  );
}


// Si el insumo es una botella (tiene contenido), todo se escribe en botellas + ml sueltos
function Formulario({ modo, insumo, onListo }) {
  const c = insumo.contenido; // ml por botella, o null
  const enStock = Math.max(insumo.stock_actual, 0);
  const [f, setF] = useState({
    botellas: modo === 'ajuste' && c ? String(Math.trunc(enStock / c)) : '',
    ml: modo === 'ajuste' && c ? String(Math.round((enStock % c) * 100) / 100) : '',
    precio: '',
    cantidad: modo === 'ajuste' && !c ? String(enStock) : '',
    porCaja: '1',
    costoTotal: '',
    motivo: modo === 'ajuste' ? (insumo.stock_actual === 0 ? 'Inventario inicial' : 'Conteo físico') : '',
  });
  const [error, setError] = useState('');
  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const u = insumo.unidad === 'unidad' ? 'unidades' : insumo.unidad;
  const ver = (n) => existencias(n, insumo.unidad, c);

  // Cantidad en la unidad del sistema (ml para botellas)
  const porCajas = modo === 'compra' && insumo.unidad === 'unidad'; // cerveza, agua…: se compra por cajas o canastas
  const total = c ? (Number(f.botellas) || 0) * c + (Number(f.ml) || 0) : Number(f.cantidad) * (porCajas ? Number(f.porCaja) : 1);
  const costo = c ? (Number(f.botellas) || 0) * (Number(f.precio) || 0) : Number(f.costoTotal);

  async function guardar(e) {
    e.preventDefault();
    const cuerpo =
      modo === 'compra'
        ? { cantidad: total, costo_total: c ? (f.precio === '' ? '' : costo) : f.costoTotal, ...(f.motivo && { motivo: f.motivo }) }
        : modo === 'merma'
          ? { cantidad: total, motivo: f.motivo }
          : { stock_real: c || f.cantidad !== '' ? total : '', motivo: f.motivo };
    try {
      await api.post('/inventario/movimientos', { tipo: modo, insumo_id: insumo.id, ...cuerpo });
      onListo();
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  const num = { type: 'number', min: '0', step: 'any', inputMode: 'decimal', className: 'campo' };
  const id = (k) => `${modo}-${k}-${insumo.id}`;
  const textos = {
    compra: c ? ['Botellas compradas', null] : [`Cantidad comprada (${u})`],
    merma: c ? ['Botellas perdidas', 'ml sueltos perdidos'] : [`Cantidad perdida (${u})`],
    ajuste: c ? ['Botellas cerradas', 'ml en la botella abierta'] : [`Stock real contado (${u})`],
  }[modo];

  return (
    <form className="formulario" onSubmit={guardar}>
      {c ? (
        <div className="fila">
          <div className="crece">
            <label className="pequeno tenue" htmlFor={id('b')}>{textos[0]}</label>
            <input id={id('b')} {...num} {...campo('botellas')} autoFocus />
          </div>
          {modo === 'compra' ? (
            <div className="crece">
              <label className="pequeno tenue" htmlFor={id('p')}>Precio por botella</label>
              <input id={id('p')} {...num} {...campo('precio')} />
            </div>
          ) : (
            <div className="crece">
              <label className="pequeno tenue" htmlFor={id('ml')}>{textos[1]}</label>
              <input id={id('ml')} {...num} max={c} {...campo('ml')} />
            </div>
          )}
        </div>
      ) : (
        <>
          {porCajas ? (
            <div className="fila">
              <div className="crece">
                <label className="pequeno tenue" htmlFor={id('c')}>Cajas (o sueltas)</label>
                <input id={id('c')} {...num} {...campo('cantidad')} autoFocus />
              </div>
              <div className="crece">
                <label className="pequeno tenue" htmlFor={id('x')}>Unidades por caja</label>
                <input id={id('x')} {...num} min="1" step="1" {...campo('porCaja')} />
              </div>
            </div>
          ) : (
            <>
              <label className="pequeno tenue" htmlFor={id('c')}>{textos[0]}</label>
              <input id={id('c')} {...num} {...campo('cantidad')} autoFocus />
            </>
          )}
          {modo === 'compra' && (
            <>
              <label className="pequeno tenue" htmlFor={id('t')}>Costo total de la compra</label>
              <input id={id('t')} {...num} {...campo('costoTotal')} />
            </>
          )}
        </>
      )}

      {porCajas && total > 0 && (
        <p className="tenue pequeno">
          Entran {ver(total)}
          {costo > 0 && ` a ${dinero(costo / total)} cada una`}
        </p>
      )}
      {modo === 'compra' && c && total > 0 && (
        <p className="tenue pequeno">
          = {ver(total)} por {dinero(costo)}
        </p>
      )}
      {modo === 'ajuste' && (
        <p className="tenue pequeno">
          Hoy el sistema dice {ver(insumo.stock_actual)}
          {` → contado ${ver(total)} (diferencia ${total - insumo.stock_actual > 0 ? '+' : ''}${ver(total - insumo.stock_actual)})`}
        </p>
      )}

      <label className="pequeno tenue" htmlFor={id('m')}>Motivo{modo === 'compra' ? ' (opcional: proveedor, factura…)' : ''}</label>
      <input id={id('m')} className="campo" placeholder={modo === 'merma' ? 'Se rompió una botella, derrame…' : ''} {...campo('motivo')} />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="boton principal chico">{`Guardar ${modo}`}</button>
    </form>
  );
}
