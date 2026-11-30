import { useEffect, useState } from 'react';
import api, { mensajeError } from '../api.js';
import { dinero, existencias } from '../formato.js';

const TRAGO_ML = 60; // para traducir el faltante de licor a tragos

// Conteo físico de un turno: botellas cerradas + ml de la abierta, o unidades.
// Lo que se deja en blanco no se cuenta.
export default function Conteo({ turnoId, onListo }) {
  const [insumos, setInsumos] = useState([]);
  const [contado, setContado] = useState({}); // { [id]: { b, ml } } o { [id]: { u } }
  const [vista, setVista] = useState('botellas');
  const [buscar, setBuscar] = useState('');
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api.get('/inventario').then(({ data }) => setInsumos(data), (e) => setError(mensajeError(e)));
  }, []);

  // Cantidad contada en la unidad del sistema (ml para botellas), o null si no se contó
  function fisico(i) {
    const c = contado[i.id];
    if (!c) return null;
    if (i.contenido) return c.b === '' && c.ml === '' ? null : (Number(c.b) || 0) * i.contenido + (Number(c.ml) || 0);
    return c.u === '' || c.u === undefined ? null : Number(c.u);
  }
  const cambiar = (id, k, v) => setContado({ ...contado, [id]: { b: '', ml: '', u: '', ...contado[id], [k]: v } });

  const texto = buscar.trim().toLowerCase();
  const visibles = insumos.filter((i) => (vista === 'botellas' ? i.contenido : !i.contenido) && i.nombre.toLowerCase().includes(texto));
  const contados = insumos.filter((i) => fisico(i) !== null);

  async function guardar() {
    setEnviando(true);
    try {
      const items = contados.map((i) => ({ insumo_id: i.id, fisico: fisico(i) }));
      setResultado((await api.post('/inventario/conteo', { turno_id: turnoId, items })).data);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
    setEnviando(false);
  }

  if (resultado) return <Resultado resultado={resultado} onListo={onListo} />;

  return (
    <section className="tarjeta formulario">
      <div className="negrita grande-texto">Contar botellas</div>
      <p className="tenue pequeno">
        Escribe lo que hay físicamente. En las botellas: las cerradas y los ml que quedan en la abierta. Lo que dejes en blanco no
        se cuenta.
      </p>
      <div className="pestanas">
        {[['botellas', 'Botellas'], ['unidades', 'Unidades']].map(([v, t]) => (
          <button key={v} className={vista === v ? 'pestana activa' : 'pestana'} onClick={() => setVista(v)}>
            {t}
          </button>
        ))}
      </div>
      <label className="oculto" htmlFor="buscar-conteo">Buscar</label>
      <input id="buscar-conteo" className="campo" placeholder="Buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} />

      {visibles.map((i) => {
        const f = fisico(i);
        const dif = f === null ? null : f - i.stock_actual;
        const c = contado[i.id] ?? {};
        return (
          <div key={i.id} className="conteo">
            <div className="crece">
              <div className="negrita">{i.nombre}</div>
              <div className="tenue pequeno">
                Sistema: {existencias(i.stock_actual, i.unidad, i.contenido)}
                {dif !== null && (
                  <span className={dif < 0 ? 'rojo negrita' : dif > 0 ? 'ambar negrita' : 'verde negrita'}>
                    {' · '}
                    {dif === 0 ? 'cuadra' : `${dif > 0 ? '+' : ''}${existencias(dif, i.unidad, i.contenido)}`}
                  </span>
                )}
              </div>
            </div>
            {i.contenido ? (
              <>
                <input
                  className="campo numero"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  placeholder="bot."
                  aria-label={`Botellas cerradas de ${i.nombre}`}
                  value={c.b ?? ''}
                  onChange={(e) => cambiar(i.id, 'b', e.target.value)}
                />
                <input
                  className="campo numero"
                  type="number"
                  min="0"
                  max={i.contenido}
                  inputMode="numeric"
                  placeholder="ml"
                  aria-label={`ml en la botella abierta de ${i.nombre}`}
                  value={c.ml ?? ''}
                  onChange={(e) => cambiar(i.id, 'ml', e.target.value)}
                />
              </>
            ) : (
              <input
                className="campo numero"
                type="number"
                min="0"
                inputMode="numeric"
                placeholder="unid."
                aria-label={`Unidades de ${i.nombre}`}
                value={c.u ?? ''}
                onChange={(e) => cambiar(i.id, 'u', e.target.value)}
              />
            )}
          </div>
        );
      })}

      {error && <p className="error" role="alert">{error}</p>}
      <button className="boton principal" disabled={!contados.length || enviando} onClick={guardar}>
        Guardar conteo ({contados.length} {contados.length === 1 ? 'producto' : 'productos'})
      </button>
      <button className="boton borde" onClick={onListo}>Ahora no</button>
    </section>
  );
}

function Resultado({ resultado, onListo }) {
  const conDiferencia = resultado.items.filter((f) => f.diferencia !== 0);
  return (
    <section className="tarjeta">
      <div className="negrita grande-texto">Resultado del conteo</div>
      <p className="tenue pequeno">
        {resultado.items.length - conDiferencia.length} de {resultado.items.length} cuadran. El inventario quedó igual a lo contado.
      </p>
      {conDiferencia.map((f) => (
        <div key={f.insumo_id} className="fila-precio pequeno">
          <span>
            <span className="negrita">{f.nombre}</span>
            <br />
            <span className={f.diferencia < 0 ? 'rojo' : 'ambar'}>
              {f.diferencia < 0 ? 'Faltan ' : 'Sobran '}
              {existencias(Math.abs(f.diferencia), f.unidad, f.contenido)}
              {f.unidad === 'ml' && ` ≈ ${Math.round(Math.abs(f.diferencia) / TRAGO_ML)} tragos de ${TRAGO_ML} ml`}
            </span>
          </span>
          <span className={f.valor < 0 ? 'rojo negrita' : 'negrita'}>{dinero(f.valor)}</span>
        </div>
      ))}
      <div className="fila-precio total">
        <span>
          {resultado.valor < 0 ? 'Pérdida' : resultado.valor > 0 ? 'Sobrante' : conDiferencia.length ? 'Sin costo registrado' : 'Todo cuadra'}
        </span>
        <span className={resultado.valor < 0 ? 'rojo' : ''}>{dinero(Math.abs(resultado.valor))}</span>
      </div>
      <button className="boton borde ancho" onClick={onListo}>Listo</button>
    </section>
  );
}
