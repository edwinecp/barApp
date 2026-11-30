import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { dinero } from '../formato.js';

const DIAS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const NOMBRE_DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const VACIA = { nombre: 'Happy hour', objetivo: 'producto', producto_id: '', categoria_id: '', descuento: 'precio', precio_promo: '', porcentaje: '', dias: [4, 5, 6], hora_inicio: '18:00', hora_fin: '20:00' };

const textoDias = (dias) => (dias.length === 7 ? 'Todos los días' : dias.map((d) => NOMBRE_DIAS[d]).join(', '));
const hora12 = (h) => {
  const [hh, mm] = h.split(':').map(Number);
  return `${hh % 12 || 12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
};

export default function Promociones() {
  const [promos, setPromos] = useState([]);
  const [carta, setCarta] = useState([]);
  const [editando, setEditando] = useState(null); // id, 'nueva' o null
  const [f, setF] = useState(VACIA);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([api.get('/promociones'), api.get('/carta')]);
      setPromos(p.data);
      setCarta(c.data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  function abrir(p) {
    setError('');
    setEditando(p ? p.id : 'nueva');
    setF(
      p
        ? {
            ...p,
            objetivo: p.producto_id ? 'producto' : 'categoria',
            descuento: p.dos_por_uno ? 'dos' : p.precio_promo != null ? 'precio' : 'porcentaje',
            producto_id: p.producto_id ?? '',
            categoria_id: p.categoria_id ?? '',
            precio_promo: p.precio_promo ?? '',
            porcentaje: p.porcentaje ?? '',
          }
        : VACIA,
    );
  }

  async function guardar(e) {
    e.preventDefault();
    const cuerpo = {
      nombre: f.nombre,
      producto_id: f.objetivo === 'producto' ? Number(f.producto_id) || null : null,
      categoria_id: f.objetivo === 'categoria' ? Number(f.categoria_id) || null : null,
      precio_promo: f.descuento === 'precio' ? f.precio_promo : null,
      porcentaje: f.descuento === 'porcentaje' ? f.porcentaje : null,
      dos_por_uno: f.descuento === 'dos',
      dias: f.dias,
      hora_inicio: f.hora_inicio,
      hora_fin: f.hora_fin,
    };
    try {
      if (editando === 'nueva') await api.post('/promociones', cuerpo);
      else await api.patch(`/promociones/${editando}`, cuerpo);
      setEditando(null);
      cargar();
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  async function activar(p) {
    try {
      await api.patch(`/promociones/${p.id}`, { activa: !p.activa });
      cargar();
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  const campo = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const producto = carta.flatMap((c) => c.productos).find((p) => p.id === Number(f.producto_id));
  const cruza = f.hora_fin <= f.hora_inicio;

  const formulario = (
    <form className="tarjeta formulario" onSubmit={guardar}>
      <div className="negrita grande-texto">{editando === 'nueva' ? 'Nueva promoción' : 'Editar promoción'}</div>
      <label className="pequeno tenue" htmlFor="pr-nombre">Nombre (se ve en la toma de pedido)</label>
      <input id="pr-nombre" className="campo" {...campo('nombre')} autoFocus />

      <div className="pestanas">
        {[['producto', 'Un producto'], ['categoria', 'Una categoría']].map(([v, t]) => (
          <button type="button" key={v} className={f.objetivo === v ? 'chip activo' : 'chip'} onClick={() => setF({ ...f, objetivo: v })}>{t}</button>
        ))}
      </div>
      {f.objetivo === 'producto' ? (
        <>
          <label className="oculto" htmlFor="pr-producto">Producto</label>
          <select id="pr-producto" className="campo" {...campo('producto_id')}>
            <option value="">Elige el producto…</option>
            {carta.map((c) => (
              <optgroup key={c.id} label={c.nombre}>
                {c.productos.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {dinero(p.precio)}</option>)}
              </optgroup>
            ))}
          </select>
        </>
      ) : (
        <>
          <label className="oculto" htmlFor="pr-categoria">Categoría</label>
          <select id="pr-categoria" className="campo" {...campo('categoria_id')}>
            <option value="">Elige la categoría…</option>
            {carta.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </>
      )}

      <div className="pestanas">
        {[['precio', 'Precio especial'], ['porcentaje', '% de descuento'], ['dos', '2x1']].map(([v, t]) => (
          <button type="button" key={v} className={f.descuento === v ? 'chip activo' : 'chip'} onClick={() => setF({ ...f, descuento: v })}>{t}</button>
        ))}
      </div>
      {f.descuento === 'dos' ? (
        <p className="tenue pequeno">Lleva dos, paga uno: de cada par pedido junto se cobra uno. Si piden 3, se cobran 2.</p>
      ) : f.descuento === 'precio' ? (
        <>
          <label className="pequeno tenue" htmlFor="pr-precio">Precio durante la promo{producto && ` (normal ${dinero(producto.precio)})`}</label>
          <input id="pr-precio" className="campo" type="number" min="0" step="500" inputMode="numeric" {...campo('precio_promo')} />
        </>
      ) : (
        <>
          <label className="pequeno tenue" htmlFor="pr-pct">Descuento en %</label>
          <input id="pr-pct" className="campo" type="number" min="1" max="100" inputMode="numeric" {...campo('porcentaje')} />
        </>
      )}

      <span className="pequeno tenue" id="pr-dias">Días (el día en que empieza la noche)</span>
      <div className="dias" role="group" aria-labelledby="pr-dias">
        {DIAS.map((d, i) => (
          <button
            type="button"
            key={i}
            className={f.dias.includes(i) ? 'dia activo' : 'dia'}
            aria-pressed={f.dias.includes(i)}
            aria-label={NOMBRE_DIAS[i]}
            onClick={() => setF({ ...f, dias: f.dias.includes(i) ? f.dias.filter((x) => x !== i) : [...f.dias, i] })}
          >
            {d}
          </button>
        ))}
      </div>
      <div className="fila">
        <div className="crece">
          <label className="pequeno tenue" htmlFor="pr-ini">Desde</label>
          <input id="pr-ini" className="campo" type="time" {...campo('hora_inicio')} />
        </div>
        <div className="crece">
          <label className="pequeno tenue" htmlFor="pr-fin">Hasta</label>
          <input id="pr-fin" className="campo" type="time" {...campo('hora_fin')} />
        </div>
      </div>
      {cruza && f.hora_fin !== f.hora_inicio && <p className="tenue pequeno">Cruza la medianoche: termina al día siguiente a las {hora12(f.hora_fin)}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila">
        <button className="boton principal chico">Guardar</button>
        <button type="button" className="enlace" onClick={() => setEditando(null)}>Cancelar</button>
      </div>
    </form>
  );

  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to="/admin" className="redondo" aria-label="Volver al menú de admin">‹</Link>
        <div>
          <h1 className="titulo">Promociones</h1>
          <p className="subtitulo">{promos.filter((p) => p.vigente).length} activas ahora</p>
        </div>
      </header>

      {error && !editando && <p className="error" role="alert">{error}</p>}
      {!promos.length && editando !== 'nueva' && <p className="aviso">Aún no hay promociones. Crea un happy hour con precio especial o un % de descuento.</p>}

      <div className="lista">
        {promos.map((p) =>
          editando === p.id ? (
            <div key={p.id}>{formulario}</div>
          ) : (
            <div key={p.id} className={p.activa ? 'producto' : 'producto inactivo'}>
              <div className="crece">
                <div className="negrita">
                  {p.nombre} {p.vigente && <span className="etiqueta promo">AHORA</span>}
                </div>
                <div className="pequeno">
                  {p.producto ?? `Toda la categoría ${p.categoria}`} ·{' '}
                  <span className="ambar">{p.dos_por_uno ? '2x1' : p.precio_promo != null ? dinero(p.precio_promo) : `−${p.porcentaje}%`}</span>
                </div>
                <div className="tenue pequeno">
                  {textoDias(p.dias)} · {hora12(p.hora_inicio)} a {hora12(p.hora_fin)}
                </div>
              </div>
              <button className="boton borde chico" onClick={() => abrir(p)}>Editar</button>
              <button className={p.activa ? 'boton borde chico' : 'boton principal chico'} onClick={() => activar(p)}>
                {p.activa ? 'Pausar' : 'Activar'}
              </button>
            </div>
          ),
        )}
      </div>

      <div className="pie">{editando === 'nueva' ? formulario : <button className="boton principal ancho" onClick={() => abrir(null)}>+ Nueva promoción</button>}</div>
    </main>
  );
}
