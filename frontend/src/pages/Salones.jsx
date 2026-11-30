import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';

export default function Salones() {
  const [salones, setSalones] = useState([]);
  const [error, setError] = useState('');
  const [nuevo, setNuevo] = useState('');

  const cargar = useCallback(async () => {
    try {
      setSalones((await api.get('/salones')).data);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEvento('mesas:update', cargar);

  async function crear(e) {
    e.preventDefault();
    try {
      await api.post('/salones', { nombre: nuevo });
      setNuevo('');
      cargar();
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  // Mueve un salón una posición y renumera el orden (1, 2, 3…) de los que cambian
  async function mover(i, paso) {
    const lista = [...salones];
    [lista[i], lista[i + paso]] = [lista[i + paso], lista[i]];
    try {
      await Promise.all(
        lista.map((s, j) => (s.orden !== j + 1 ? api.patch(`/salones/${s.id}`, { orden: j + 1 }) : null)),
      );
    } catch (err) {
      setError(mensajeError(err));
    }
    cargar();
  }

  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to="/admin" className="redondo" aria-label="Volver al menú de admin">‹</Link>
        <div>
          <h1 className="titulo">Salones y mesas</h1>
          <p className="subtitulo">{salones.length} salones</p>
        </div>
      </header>

      {error && <p className="error" role="alert">{error}</p>}

      {salones.map((s, i) => (
        <Salon
          key={s.id}
          salon={s}
          primero={i === 0}
          ultimo={i === salones.length - 1}
          onMover={(paso) => mover(i, paso)}
          onCambio={cargar}
        />
      ))}

      <form className="fila" onSubmit={crear}>
        <label className="oculto" htmlFor="nuevo-salon">Nombre del nuevo salón</label>
        <input
          id="nuevo-salon"
          className="campo"
          placeholder="Nuevo salón (ej. Terraza)"
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
        />
        <button className="boton principal" disabled={!nuevo.trim()}>Crear</button>
      </form>
    </main>
  );
}

function Salon({ salon, primero, ultimo, onMover, onCambio }) {
  const [abierto, setAbierto] = useState(false);
  const [renombrando, setRenombrando] = useState(false);
  const [nombre, setNombre] = useState(salon.nombre);
  const [mesa, setMesa] = useState({ nombre: '', capacidad: 4 });
  const [error, setError] = useState('');

  const activas = salon.mesas.filter((m) => m.activa);
  const capacidad = activas.reduce((suma, m) => suma + m.capacidad, 0);

  // Ejecuta un cambio, muestra el error del servidor si lo hay y recarga
  async function hacer(fn) {
    try {
      await fn();
      setError('');
      onCambio();
      return true;
    } catch (e) {
      setError(mensajeError(e));
      return false;
    }
  }

  async function renombrar(e) {
    e.preventDefault();
    if (await hacer(() => api.patch(`/salones/${salon.id}`, { nombre }))) setRenombrando(false);
  }

  async function agregarMesa(e) {
    e.preventDefault();
    const ok = await hacer(() =>
      api.post(`/salones/${salon.id}/mesas`, { nombre: mesa.nombre, capacidad: Number(mesa.capacidad) || 4 }),
    );
    if (ok) setMesa({ nombre: '', capacidad: mesa.capacidad });
  }

  return (
    <section className="tarjeta" aria-label={salon.nombre}>
      <div className="fila-precio">
        {renombrando ? (
          <form className="fila crece" onSubmit={renombrar}>
            <label className="oculto" htmlFor={`nombre-${salon.id}`}>Nombre del salón</label>
            <input id={`nombre-${salon.id}`} className="campo" value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus />
            <button className="boton principal chico" disabled={!nombre.trim()}>Guardar</button>
          </form>
        ) : (
          <div className="crece">
            <div className="negrita grande-texto">{salon.nombre}</div>
            <div className="tenue pequeno">
              {activas.length} mesas · {capacidad} personas
            </div>
          </div>
        )}
        <span className={salon.activo ? 'chip verde' : 'etiqueta roja'}>{salon.activo ? 'Abierto' : 'Cerrado'}</span>
      </div>

      <div className="acciones">
        <button className="boton borde chico" onClick={() => onMover(-1)} disabled={primero} aria-label={`Subir ${salon.nombre}`}>↑</button>
        <button className="boton borde chico" onClick={() => onMover(1)} disabled={ultimo} aria-label={`Bajar ${salon.nombre}`}>↓</button>
        {!renombrando && (
          <button className="boton borde chico" onClick={() => { setNombre(salon.nombre); setRenombrando(true); }}>Renombrar</button>
        )}
        <button className="boton borde chico" onClick={() => hacer(() => api.patch(`/salones/${salon.id}`, { activo: !salon.activo }))}>
          {salon.activo ? 'Cerrar' : 'Abrir'}
        </button>
        <button className="boton borde chico" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
          {abierto ? 'Ocultar mesas' : 'Mesas'}
        </button>
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      {abierto && (
        <div className="lista">
          {salon.mesas.map((m) => (
            <Mesa key={m.id} mesa={m} hacer={hacer} />
          ))}
          <form className="fila" onSubmit={agregarMesa}>
            <label className="oculto" htmlFor={`mesa-${salon.id}`}>Nombre de la mesa nueva</label>
            <input
              id={`mesa-${salon.id}`}
              className="campo"
              placeholder="Mesa nueva (ej. M10)"
              value={mesa.nombre}
              onChange={(e) => setMesa({ ...mesa, nombre: e.target.value })}
            />
            <label className="oculto" htmlFor={`cap-${salon.id}`}>Capacidad</label>
            <input
              id={`cap-${salon.id}`}
              className="campo numero"
              type="number"
              min="1"
              value={mesa.capacidad}
              onChange={(e) => setMesa({ ...mesa, capacidad: e.target.value })}
            />
            <button className="boton principal chico" disabled={!mesa.nombre.trim()}>Agregar</button>
          </form>
        </div>
      )}
    </section>
  );
}

function Mesa({ mesa, hacer }) {
  const [editando, setEditando] = useState(false);
  const [datos, setDatos] = useState({ nombre: mesa.nombre, capacidad: mesa.capacidad });

  async function guardar(e) {
    e.preventDefault();
    const ok = await hacer(() =>
      api.patch(`/salones/mesas/${mesa.id}`, { nombre: datos.nombre, capacidad: Number(datos.capacidad) || 1 }),
    );
    if (ok) setEditando(false);
  }

  if (editando) {
    return (
      <form className="fila" onSubmit={guardar}>
        <label className="oculto" htmlFor={`m-${mesa.id}`}>Nombre de la mesa</label>
        <input id={`m-${mesa.id}`} className="campo" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} autoFocus />
        <label className="oculto" htmlFor={`mc-${mesa.id}`}>Capacidad</label>
        <input
          id={`mc-${mesa.id}`}
          className="campo numero"
          type="number"
          min="1"
          value={datos.capacidad}
          onChange={(e) => setDatos({ ...datos, capacidad: e.target.value })}
        />
        <button className="boton principal chico" disabled={!datos.nombre.trim()}>Guardar</button>
        <button type="button" className="enlace" onClick={() => setEditando(false)}>Cancelar</button>
      </form>
    );
  }

  return (
    <div className={mesa.activa ? 'producto' : 'producto inactivo'}>
      <div className="crece">
        <div className="negrita">{mesa.nombre}</div>
        <div className="tenue pequeno">
          {mesa.capacidad} pers.{!mesa.activa && ' · desactivada'}{mesa.cuenta_id && ' · ocupada'}
        </div>
      </div>
      <button className="boton borde chico" onClick={() => { setDatos({ nombre: mesa.nombre, capacidad: mesa.capacidad }); setEditando(true); }}>
        Editar
      </button>
      <button className="boton borde chico" onClick={() => hacer(() => api.patch(`/salones/mesas/${mesa.id}`, { activa: !mesa.activa }))}>
        {mesa.activa ? 'Desactivar' : 'Activar'}
      </button>
    </div>
  );
}
