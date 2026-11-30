import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { cantidad, costoUnidad } from '../formato.js';

const UNIDADES = [
  ['ml', 'Mililitros (ml)'],
  ['unidad', 'Unidades'],
  ['g', 'Gramos (g)'],
];
const VACIO = { nombre: '', unidad: 'ml', stock_minimo: '', costo_unidad: '' };

export default function Insumos() {
  const [insumos, setInsumos] = useState([]);
  const [error, setError] = useState('');
  const [editando, setEditando] = useState(null); // id, 'nuevo' o null
  const [datos, setDatos] = useState(VACIO);

  const cargar = useCallback(async () => {
    try {
      setInsumos((await api.get('/insumos')).data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  function abrir(i) {
    setError('');
    setEditando(i ? i.id : 'nuevo');
    setDatos(i ? { nombre: i.nombre, unidad: i.unidad, stock_minimo: String(i.stock_minimo), costo_unidad: String(i.costo_unidad) } : VACIO);
  }

  async function guardar(e) {
    e.preventDefault();
    const cuerpo = { ...datos, stock_minimo: datos.stock_minimo || 0, costo_unidad: datos.costo_unidad || 0 };
    try {
      if (editando === 'nuevo') await api.post('/insumos', cuerpo);
      else await api.patch(`/insumos/${editando}`, cuerpo);
      setEditando(null);
      setError('');
      cargar();
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  const sueltos = insumos.filter((i) => !i.de_producto); // los de productos directos se manejan en la Carta

  const formulario = (
    <form className="tarjeta" onSubmit={guardar}>
      <div className="negrita">{editando === 'nuevo' ? 'Nuevo insumo' : 'Editar insumo'}</div>
      <label className="pequeno tenue" htmlFor="i-nombre">Nombre</label>
      <input id="i-nombre" className="campo" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} autoFocus />
      <label className="pequeno tenue" htmlFor="i-unidad">Se mide en</label>
      <select id="i-unidad" className="campo" value={datos.unidad} onChange={(e) => setDatos({ ...datos, unidad: e.target.value })}>
        {UNIDADES.map(([valor, texto]) => (
          <option key={valor} value={valor}>{texto}</option>
        ))}
      </select>
      <label className="pequeno tenue" htmlFor="i-costo">
        Costo por {datos.unidad} {datos.unidad === 'ml' && '(ej. botella de 750 ml a $45.000 → 60)'}
      </label>
      <input id="i-costo" className="campo" type="number" min="0" step="any" inputMode="decimal" value={datos.costo_unidad} onChange={(e) => setDatos({ ...datos, costo_unidad: e.target.value })} />
      <label className="pequeno tenue" htmlFor="i-minimo">Stock mínimo (avisa cuando quede menos)</label>
      <input id="i-minimo" className="campo" type="number" min="0" step="any" inputMode="decimal" value={datos.stock_minimo} onChange={(e) => setDatos({ ...datos, stock_minimo: e.target.value })} />
      {editando === 'nuevo' && <p className="tenue pequeno">El stock empieza en 0 y sube al registrar compras.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila">
        <button className="boton principal chico" disabled={!datos.nombre.trim()}>Guardar</button>
        <button type="button" className="enlace" onClick={() => { setEditando(null); setError(''); }}>Cancelar</button>
      </div>
    </form>
  );

  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to="/admin" className="redondo" aria-label="Volver al menú de admin">‹</Link>
        <div>
          <h1 className="titulo">Insumos</h1>
          <p className="subtitulo">Lo que se usa en preparados (limón, hielo, jarabe…)</p>
        </div>
      </header>

      {error && !editando && <p className="error" role="alert">{error}</p>}

      <div className="lista">
        {!sueltos.length && (
          <p className="aviso pequeno">
            Las botellas, cervezas y demás productos que se venden tal cual tienen su stock en la Carta y en Inventario.
            Aquí se agregan solo los insumos de los tragos preparados.
          </p>
        )}
        {sueltos.map((i) =>
          editando === i.id ? (
            <div key={i.id}>{formulario}</div>
          ) : (
            <div key={i.id} className="producto">
              <div className="crece">
                <div className="negrita">{i.nombre}</div>
                <div className="tenue pequeno">
                  <span className={i.stock_actual < i.stock_minimo ? 'rojo' : ''}>
                    Stock {cantidad(i.stock_actual, i.unidad)}
                  </span>{' '}
                  · mín. {cantidad(i.stock_minimo, i.unidad)}
                </div>
                <div className="tenue pequeno">
                  {costoUnidad(i.costo_unidad, i.unidad)} · en {i.en_recetas} {i.en_recetas === 1 ? 'receta' : 'recetas'}
                </div>
              </div>
              <button className="boton borde chico" onClick={() => abrir(i)}>Editar</button>
            </div>
          ),
        )}
      </div>

      <div className="pie">
        {editando === 'nuevo' ? formulario : (
          <button className="boton principal ancho" onClick={() => abrir(null)}>+ Nuevo insumo</button>
        )}
      </div>
    </main>
  );
}
