import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import { dinero, existencias } from '../formato.js';
import FotoProducto, { urlFoto } from '../FotoProducto.jsx';

const NUEVO = { nombre: '', precio: '', tipo: null, contenido: '750' };

export default function Carta() {
  const [carta, setCarta] = useState([]);
  const [categoriaId, setCategoriaId] = useState(null);
  const [error, setError] = useState('');
  const [nuevaCategoria, setNuevaCategoria] = useState('');
  const [renombrando, setRenombrando] = useState('');
  const [producto, setProducto] = useState(NUEVO);

  const cargar = useCallback(async () => {
    try {
      const { data } = await api.get('/carta', { params: { todos: 1 } });
      setCarta(data);
      setCategoriaId((actual) => actual ?? data[0]?.id ?? null);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEvento('carta:update', cargar);

  const categoria = carta.find((c) => c.id === categoriaId);

  // Ejecuta un cambio, muestra el error del servidor si lo hay y recarga
  async function hacer(fn) {
    try {
      const r = await fn();
      setError('');
      cargar();
      return r ?? true;
    } catch (e) {
      setError(mensajeError(e));
      return false;
    }
  }

  async function crearCategoria(e) {
    e.preventDefault();
    const r = await hacer(() => api.post('/carta/categorias', { nombre: nuevaCategoria }));
    if (r) {
      setNuevaCategoria('');
      setCategoriaId(r.data.id);
    }
  }

  async function renombrarCategoria(e) {
    e.preventDefault();
    if (await hacer(() => api.patch(`/carta/categorias/${categoria.id}`, { nombre: renombrando }))) setRenombrando('');
  }

  // Por defecto, el tipo que más se usa en la categoría (en Whisky, botella; en Cervezas, unidad)
  const botellas = categoria?.productos.filter((p) => p.contenido).length ?? 0;
  const tipoNuevo = producto.tipo ?? (botellas * 2 > (categoria?.productos.length ?? 0) ? 'botella' : 'unidad');

  async function crearProducto(e) {
    e.preventDefault();
    const { nombre, precio, contenido } = producto;
    const cuerpo = {
      nombre,
      precio,
      categoria_id: categoria.id,
      tipo: tipoNuevo === 'preparado' ? 'preparado' : 'directo',
      ...(tipoNuevo === 'botella' && { contenido }),
    };
    if (await hacer(() => api.post('/carta/productos', cuerpo))) setProducto(NUEVO);
  }

  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to="/admin" className="redondo" aria-label="Volver al menú de admin">‹</Link>
        <div>
          <h1 className="titulo">Carta</h1>
          <p className="subtitulo">{carta.reduce((n, c) => n + c.productos.filter((p) => p.activo).length, 0)} productos activos</p>
        </div>
      </header>

      <nav className="pestanas desliza" aria-label="Categorías">
        {carta.map((c) => (
          <button
            key={c.id}
            className={c.id === categoriaId ? 'pestana activa' : 'pestana'}
            onClick={() => { setCategoriaId(c.id); setRenombrando(''); setProducto(NUEVO); }}
          >
            {c.nombre}
          </button>
        ))}
      </nav>

      {error && <p className="error" role="alert">{error}</p>}

      {categoria && (
        <>
          {renombrando ? (
            <form className="fila" onSubmit={renombrarCategoria}>
              <label className="oculto" htmlFor="renombrar-cat">Nombre de la categoría</label>
              <input id="renombrar-cat" className="campo" value={renombrando} onChange={(e) => setRenombrando(e.target.value)} autoFocus />
              <button className="boton principal chico" disabled={!renombrando.trim()}>Guardar</button>
              <button type="button" className="enlace" onClick={() => setRenombrando('')}>Cancelar</button>
            </form>
          ) : (
            <div className="fila-precio">
              <span className="negrita grande-texto">{categoria.nombre}</span>
              <button className="boton borde chico" onClick={() => setRenombrando(categoria.nombre)}>Renombrar categoría</button>
            </div>
          )}

          <div className="lista">
            {categoria.productos.map((p) => (
              <Producto key={p.id} producto={p} carta={carta} hacer={hacer} onPaquete={setCategoriaId} />
            ))}
            {!categoria.productos.length && <p className="tenue">Esta categoría no tiene productos.</p>}
          </div>

          <form className="tarjeta formulario" onSubmit={crearProducto}>
            <div className="negrita">Nuevo producto en {categoria.nombre}</div>
            <div className="fila">
              <label className="oculto" htmlFor="prod-nombre">Nombre del producto nuevo</label>
              <input
                id="prod-nombre"
                className="campo"
                placeholder="Nombre"
                value={producto.nombre}
                onChange={(e) => setProducto({ ...producto, nombre: e.target.value })}
              />
              <label className="oculto" htmlFor="prod-precio">Precio</label>
              <input
                id="prod-precio"
                className="campo precio"
                type="number"
                min="0"
                step="100"
                inputMode="numeric"
                placeholder="Precio"
                value={producto.precio}
                onChange={(e) => setProducto({ ...producto, precio: e.target.value })}
              />
            </div>
            <div className="fila">
              <label className="oculto" htmlFor="prod-tipo">Cómo se vende</label>
              <select id="prod-tipo" className="campo" value={tipoNuevo} onChange={(e) => setProducto({ ...producto, tipo: e.target.value })}>
                <option value="botella">Botella (stock en botellas)</option>
                <option value="unidad">Unidad (cerveza, agua, dulce…)</option>
                <option value="preparado">Preparado o combo (con receta)</option>
              </select>
              {tipoNuevo === 'botella' && (
                <>
                  <label className="oculto" htmlFor="prod-ml">ml por botella</label>
                  <input
                    id="prod-ml"
                    className="campo numero"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    value={producto.contenido}
                    onChange={(e) => setProducto({ ...producto, contenido: e.target.value })}
                  />
                  <span className="tenue pequeno unidad">ml</span>
                </>
              )}
            </div>
            <button
              className="boton principal chico"
              disabled={!producto.nombre.trim() || producto.precio === '' || (tipoNuevo === 'botella' && !(Number(producto.contenido) > 0))}
            >
              Agregar
            </button>
          </form>
        </>
      )}

      <div className="pie">
        <form className="fila" onSubmit={crearCategoria}>
          <label className="oculto" htmlFor="nueva-cat">Nombre de la categoría nueva</label>
          <input
            id="nueva-cat"
            className="campo"
            placeholder="Nueva categoría (ej. Cócteles)"
            value={nuevaCategoria}
            onChange={(e) => setNuevaCategoria(e.target.value)}
          />
          <button className="boton borde chico" disabled={!nuevaCategoria.trim()}>Crear</button>
        </form>
      </div>
    </main>
  );
}

// Recorta la imagen al centro en un cuadrado de 200 px y la devuelve como JPEG en base64
async function miniatura(archivo) {
  const img = await createImageBitmap(archivo);
  const lado = Math.min(img.width, img.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 200;
  canvas.getContext('2d').drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 200, 200);
  return canvas.toDataURL('image/jpeg', 0.8);
}

// "Costo $5.400 · margen $22.600 (81%)". En productos directos el costo sale de las compras.
function Margen({ precio, costo, directo }) {
  if (costo == null) return <div className="tenue pequeno">Sin receta</div>;
  if (!costo) return <div className="tenue pequeno">{directo ? 'Sin costo: registra una compra' : 'Falta el costo en Insumos'}</div>;
  const margen = precio - costo;
  const porcentaje = precio > 0 ? Math.round((margen / precio) * 100) : 0;
  return (
    <div className="tenue pequeno">
      Costo {dinero(costo)} · margen{' '}
      <span className={margen < 0 ? 'rojo' : 'verde'}>
        {dinero(margen)} ({porcentaje}%)
      </span>
    </div>
  );
}


// Cubetazo o caja de un producto: se vende como uno y descuenta N de su stock
function NuevoPaquete({ producto, hacer, onCreado, onCancelar }) {
  const [f, setF] = useState({ unidades: '6', precio: '', nombre: null }); // nombre null = el sugerido
  const n = Number(f.unidades) || 0;
  const nombre = f.nombre ?? `${producto.contenido || n >= 24 ? 'Caja' : 'Cubetazo'} x${n} ${producto.nombre}`;
  const id = (k) => `paq-${k}-${producto.id}`;

  async function crear(e) {
    e.preventDefault();
    const r = await hacer(() => api.post(`/carta/productos/${producto.id}/paquete`, { nombre, unidades: n, precio: f.precio }));
    if (r) onCreado(r.data.categoria_id);
  }

  return (
    <form className="tarjeta formulario" onSubmit={crear}>
      <div className="negrita">Cubetazo o caja de {producto.nombre}</div>
      <div className="fila">
        <div className="crece">
          <label className="pequeno tenue" htmlFor={id('u')}>{producto.contenido ? 'Botellas' : 'Unidades'} que trae</label>
          <input id={id('u')} className="campo" type="number" min="2" step="1" inputMode="numeric" value={f.unidades} onChange={(e) => setF({ ...f, unidades: e.target.value })} autoFocus />
        </div>
        <div className="crece">
          <label className="pequeno tenue" htmlFor={id('p')}>Precio de venta</label>
          <input id={id('p')} className="campo" type="number" min="0" step="100" inputMode="numeric" value={f.precio} onChange={(e) => setF({ ...f, precio: e.target.value })} />
        </div>
      </div>
      <label className="pequeno tenue" htmlFor={id('n')}>Nombre en la carta</label>
      <input id={id('n')} className="campo" value={nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
      <p className="tenue pequeno">
        Por separado valen {dinero(n * producto.precio)}. Cada venta descuenta {n} del stock de {producto.nombre}.
      </p>
      <div className="fila">
        <button className="boton principal chico" disabled={n < 2 || f.precio === '' || !nombre.trim()}>Crear</button>
        <button type="button" className="enlace" onClick={onCancelar}>Cancelar</button>
      </div>
    </form>
  );
}

function Producto({ producto, carta, hacer, onPaquete }) {
  const [armando, setArmando] = useState(false);
  const [precio, setPrecio] = useState(String(producto.precio));
  const [editando, setEditando] = useState(false);
  const [datos, setDatos] = useState({ nombre: producto.nombre, categoria_id: producto.categoria_id });
  const [receta, setReceta] = useState(null); // [{ insumo_id, cantidad }] o null mientras carga
  const [insumos, setInsumos] = useState([]);

  // Si el precio cambia desde otra pantalla, mostrar el nuevo
  useEffect(() => setPrecio(String(producto.precio)), [producto.precio]);

  async function guardarPrecio() {
    if (precio === '' || Number(precio) === producto.precio) return setPrecio(String(producto.precio));
    if (!(await hacer(() => api.patch(`/carta/productos/${producto.id}`, { precio: Number(precio) })))) {
      setPrecio(String(producto.precio));
    }
  }

  async function subirFoto(e) {
    const archivo = e.target.files[0];
    e.target.value = ''; // permite volver a elegir el mismo archivo
    if (!archivo) return;
    await hacer(async () => api.put(`/carta/productos/${producto.id}/foto`, { imagen: await miniatura(archivo) }));
  }

  const directo = producto.tipo === 'directo';
  const porUnidad = producto.contenido || 1; // ml por botella, o 1 si va por unidades
  const nombreUnidad = producto.contenido ? 'botella' : 'unidad';

  async function editar() {
    setDatos({
      nombre: producto.nombre,
      categoria_id: producto.categoria_id,
      ...(directo && {
        contenido: producto.contenido ? String(producto.contenido) : undefined,
        costo: String(Math.round(producto.costo_unidad * porUnidad)),
        stock_minimo: String(producto.stock_minimo / porUnidad),
      }),
    });
    setReceta(null);
    setEditando(true);
    try {
      const [r, i] = await Promise.all([api.get(`/carta/productos/${producto.id}/receta`), api.get('/insumos')]);
      // En un producto directo, lo editable son sus acompañantes (su propio stock va aparte)
      setInsumos(directo ? i.data.filter((x) => x.id !== producto.insumo_id) : i.data);
      setReceta(r.data.filter((x) => !directo || x.acompanante).map(({ insumo_id, cantidad }) => ({ insumo_id, cantidad: String(cantidad) })));
    } catch (err) {
      hacer(() => Promise.reject(err));
    }
  }

  async function guardar(e) {
    e.preventDefault();
    const items = receta.filter((r) => r.insumo_id);
    const ok = await hacer(async () => {
      await api.patch(`/carta/productos/${producto.id}`, { ...datos, categoria_id: Number(datos.categoria_id) });
      await api.put(`/carta/productos/${producto.id}/${directo ? 'acompanantes' : 'receta'}`, { items });
    });
    if (ok) setEditando(false);
  }

  const cambiarLinea = (i, cambio) => setReceta(receta.map((r, j) => (j === i ? { ...r, ...cambio } : r)));
  const insumo = (id) => insumos.find((x) => x.id === Number(id));
  const costoReceta = (receta ?? []).reduce((suma, r) => suma + (Number(r.cantidad) || 0) * (insumo(r.insumo_id)?.costo_unidad ?? 0), 0);

  const editorReceta = (
    <>
      {!receta ? (
      <p className="tenue pequeno">Cargando receta…</p>
    ) : (
      <>
        {receta.map((r, i) => (
          <div className="fila" key={i}>
            <label className="oculto" htmlFor={`ri-${producto.id}-${i}`}>Insumo</label>
            <select id={`ri-${producto.id}-${i}`} className="campo" value={r.insumo_id} onChange={(e) => cambiarLinea(i, { insumo_id: Number(e.target.value) })}>
              <option value="">Elige un insumo…</option>
              {insumos.map((x) => (
                <option key={x.id} value={x.id}>{x.nombre}</option>
              ))}
            </select>
            <label className="oculto" htmlFor={`rc-${producto.id}-${i}`}>Cantidad</label>
            <input
              id={`rc-${producto.id}-${i}`}
              className="campo numero"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={r.cantidad}
              onChange={(e) => cambiarLinea(i, { cantidad: e.target.value })}
            />
            <span className="tenue pequeno unidad">{insumo(r.insumo_id)?.unidad === 'unidad' ? 'unid.' : insumo(r.insumo_id)?.unidad}</span>
            <button type="button" className="enlace" onClick={() => setReceta(receta.filter((_, j) => j !== i))} aria-label={directo ? 'Quitar acompañante' : 'Quitar insumo'}>
              ✕
            </button>
          </div>
        ))}
        {!receta.length && <p className="tenue pequeno">{directo ? 'No incluye nada: se sirve sola.' : 'Sin receta: se vende sin descontar inventario.'}</p>}
        <button type="button" className="boton borde chico" onClick={() => setReceta([...receta, { insumo_id: '', cantidad: '' }])}>
          {directo ? '+ Agregar acompañante' : '+ Agregar insumo'}
        </button>
      </>
    )}
    </>
  );

  if (editando) {
    return (
      <form className="tarjeta" onSubmit={guardar}>
        <label className="pequeno tenue" htmlFor={`pn-${producto.id}`}>Nombre</label>
        <input id={`pn-${producto.id}`} className="campo" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} autoFocus />
        <label className="pequeno tenue" htmlFor={`pc-${producto.id}`}>Categoría</label>
        <select id={`pc-${producto.id}`} className="campo" value={datos.categoria_id} onChange={(e) => setDatos({ ...datos, categoria_id: e.target.value })}>
          {carta.map((c) => (
            <option key={c.id} value={c.id}>{c.nombre}</option>
          ))}
        </select>

        {directo ? (
          <>
            <div className="negrita receta-titulo">Stock por {nombreUnidad}</div>
            {producto.contenido && (
              <>
                <label className="pequeno tenue" htmlFor={`pml-${producto.id}`}>ml que trae cada botella</label>
                <input id={`pml-${producto.id}`} className="campo" type="number" min="1" inputMode="numeric" value={datos.contenido} onChange={(e) => setDatos({ ...datos, contenido: e.target.value })} />
              </>
            )}
            <label className="pequeno tenue" htmlFor={`pco-${producto.id}`}>Costo por {nombreUnidad} (lo que te cuesta comprarla)</label>
            <input id={`pco-${producto.id}`} className="campo" type="number" min="0" step="100" inputMode="numeric" value={datos.costo} onChange={(e) => setDatos({ ...datos, costo: e.target.value })} />
            <label className="pequeno tenue" htmlFor={`pmi-${producto.id}`}>Avisar cuando queden menos de ({nombreUnidad === 'botella' ? 'botellas' : 'unidades'})</label>
            <input id={`pmi-${producto.id}`} className="campo" type="number" min="0" step="any" inputMode="decimal" value={datos.stock_minimo} onChange={(e) => setDatos({ ...datos, stock_minimo: e.target.value })} />
            <p className="tenue pequeno">El stock se carga y se corrige en Admin → Inventario (compras y conteos).</p>
            <div className="negrita receta-titulo">Incluye (se sirve con cada {nombreUnidad}, sin cobrarlo)</div>
            <p className="tenue pequeno">Ej.: 2 Gatorade con cada botella. Se descuentan del inventario al venderla.</p>
            {editorReceta}
          </>
        ) : (
          <>
            <div className="fila-precio negrita receta-titulo">
              <span>Receta (por cada unidad vendida)</span>
              {receta && <span className="tenue pequeno">costo {dinero(costoReceta)}</span>}
            </div>
            {editorReceta}
          </>
        )}

        <div className="fila">
          <button
            className="boton principal chico"
            disabled={!datos.nombre.trim() || !receta || receta.some((r) => r.insumo_id && !(Number(r.cantidad) > 0))}
          >
            Guardar
          </button>
          <button type="button" className="enlace" onClick={() => setEditando(false)}>Cancelar</button>
          {producto.foto_v && (
            <button
              type="button"
              className="enlace rojo derecha"
              onClick={() => hacer(() => api.delete(`/carta/productos/${producto.id}/foto`))}
            >
              Quitar foto
            </button>
          )}
        </div>
      </form>
    );
  }

  if (armando) {
    return <NuevoPaquete producto={producto} hacer={hacer} onCreado={onPaquete} onCancelar={() => setArmando(false)} />;
  }

  return (
    <div className={producto.activo ? 'producto' : 'producto inactivo'}>
      <label className="miniatura" title="Cambiar foto">
        <FotoProducto producto={producto} />
        {!urlFoto(producto) && <span className="camara" aria-hidden="true">📷</span>}
        <span className="oculto">{urlFoto(producto) ? 'Cambiar' : 'Agregar'} foto de {producto.nombre}</span>
        <input type="file" accept="image/*" className="oculto" onChange={subirFoto} />
      </label>
      <div className="crece">
        <div className="negrita">
          {producto.nombre}
          {!producto.activo && <span className="tenue pequeno"> · desactivado</span>}
        </div>
        <label className="oculto" htmlFor={`precio-${producto.id}`}>Precio de {producto.nombre}</label>
        <input
          id={`precio-${producto.id}`}
          className="campo precio en-fila"
          type="number"
          min="0"
          step="100"
          inputMode="numeric"
          value={precio}
          onChange={(e) => setPrecio(e.target.value)}
          onBlur={guardarPrecio}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        {directo && (
          <div className={producto.stock_actual < producto.stock_minimo ? 'pequeno rojo' : 'pequeno ambar'}>
            Stock {existencias(producto.stock_actual, producto.unidad, producto.contenido)}
          </div>
        )}
        {producto.contiene && (
          <div className={producto.alcanza ? 'pequeno ambar' : 'pequeno rojo'}>
            {producto.contiene} · {producto.alcanza ? `alcanza para ${producto.alcanza}` : 'sin stock para armar uno'}
          </div>
        )}
        {producto.incluye && <div className="pequeno tenue">Incluye {producto.incluye}</div>}
        <Margen precio={producto.precio} costo={producto.costo} directo={directo || Boolean(producto.contiene)} />
        {directo && (
          <button className="enlace izquierda pequeno" onClick={editar} aria-label={`Qué se sirve con ${producto.nombre}`}>
            + Acompañantes (Gatorade, agua…)
          </button>
        )}
        {directo && (
          <button className="enlace izquierda pequeno" onClick={() => setArmando(true)} aria-label={`Crear cubetazo o caja de ${producto.nombre}`}>
            + Cubetazo o caja
          </button>
        )}
      </div>
      <button className="boton borde chico" onClick={editar} aria-label={`Editar ${producto.nombre}`}>
        ✎
      </button>
      <button
        className={producto.activo ? 'boton borde chico' : 'boton principal chico'}
        onClick={() => hacer(() => api.patch(`/carta/productos/${producto.id}`, { activo: !producto.activo }))}
      >
        {producto.activo ? 'Ocultar' : 'Activar'}
      </button>
    </div>
  );
}
