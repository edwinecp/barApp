import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';

export default function Carta() {
  const [carta, setCarta] = useState([]);
  const [categoriaId, setCategoriaId] = useState(null);
  const [error, setError] = useState('');
  const [nuevaCategoria, setNuevaCategoria] = useState('');
  const [renombrando, setRenombrando] = useState('');
  const [producto, setProducto] = useState({ nombre: '', precio: '' });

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

  async function crearProducto(e) {
    e.preventDefault();
    const ok = await hacer(() => api.post('/carta/productos', { ...producto, categoria_id: categoria.id }));
    if (ok) setProducto({ nombre: '', precio: '' });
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
            onClick={() => { setCategoriaId(c.id); setRenombrando(''); }}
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
              <Producto key={p.id} producto={p} carta={carta} hacer={hacer} />
            ))}
            {!categoria.productos.length && <p className="tenue">Esta categoría no tiene productos.</p>}
          </div>

          <form className="fila" onSubmit={crearProducto}>
            <label className="oculto" htmlFor="prod-nombre">Nombre del producto nuevo</label>
            <input
              id="prod-nombre"
              className="campo"
              placeholder={`Nuevo en ${categoria.nombre}`}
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
            <button className="boton principal chico" disabled={!producto.nombre.trim() || producto.precio === ''}>Agregar</button>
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

const urlFoto = (p) => (p.foto_v ? `/api/carta/productos/${p.id}/foto?v=${p.foto_v}` : null);

function Producto({ producto, carta, hacer }) {
  const [precio, setPrecio] = useState(String(producto.precio));
  const [editando, setEditando] = useState(false);
  const [datos, setDatos] = useState({ nombre: producto.nombre, categoria_id: producto.categoria_id });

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

  async function guardar(e) {
    e.preventDefault();
    if (await hacer(() => api.patch(`/carta/productos/${producto.id}`, { ...datos, categoria_id: Number(datos.categoria_id) }))) {
      setEditando(false);
    }
  }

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
        <div className="fila">
          <button className="boton principal chico" disabled={!datos.nombre.trim()}>Guardar</button>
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

  return (
    <div className={producto.activo ? 'producto' : 'producto inactivo'}>
      <label className="miniatura" title="Cambiar foto">
        {urlFoto(producto) ? <img src={urlFoto(producto)} alt="" /> : <span aria-hidden="true">📷</span>}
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
      </div>
      <button
        className="boton borde chico"
        onClick={() => { setDatos({ nombre: producto.nombre, categoria_id: producto.categoria_id }); setEditando(true); }}
        aria-label={`Editar ${producto.nombre}`}
      >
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
