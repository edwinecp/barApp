import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';

const ROLES = [
  ['mesero', 'Mesero'],
  ['bartender', 'Bartender'],
  ['cajero', 'Cajero'],
  ['admin', 'Administrador'],
];
const nombreRol = Object.fromEntries(ROLES);
const VACIO = { nombre: '', rol: 'mesero', pin: '' };

export default function Usuarios() {
  const [usuarios, setUsuarios] = useState([]);
  const [error, setError] = useState('');
  const [editando, setEditando] = useState(null); // id, 'nuevo' o null
  const [datos, setDatos] = useState(VACIO);

  const cargar = useCallback(async () => {
    try {
      setUsuarios((await api.get('/usuarios')).data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  function abrir(u) {
    setError('');
    setEditando(u ? u.id : 'nuevo');
    setDatos(u ? { nombre: u.nombre, rol: u.rol, pin: '', reactivar: !u.activo } : VACIO);
  }

  async function hacer(fn) {
    try {
      await fn();
      setError('');
      setEditando(null);
      cargar();
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  function guardar(e) {
    e.preventDefault();
    const { nombre, rol, pin, reactivar } = datos;
    if (editando === 'nuevo') return hacer(() => api.post('/usuarios', { nombre, rol, pin }));
    const cambios = { nombre, rol, ...(pin && { pin }), ...(reactivar && { activo: true }) };
    return hacer(() => api.patch(`/usuarios/${editando}`, cambios));
  }

  const formulario = (
    <form className="tarjeta" onSubmit={guardar}>
      <div className="negrita">
        {editando === 'nuevo' ? 'Nuevo usuario' : datos.reactivar ? `Reactivar a ${datos.nombre}` : 'Editar usuario'}
      </div>
      <label className="pequeno tenue" htmlFor="u-nombre">Nombre</label>
      <input id="u-nombre" className="campo" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} autoFocus />
      <label className="pequeno tenue" htmlFor="u-rol">Rol</label>
      <select id="u-rol" className="campo" value={datos.rol} onChange={(e) => setDatos({ ...datos, rol: e.target.value })}>
        {ROLES.map(([valor, texto]) => (
          <option key={valor} value={valor}>{texto}</option>
        ))}
      </select>
      <label className="pequeno tenue" htmlFor="u-pin">
        {editando === 'nuevo' || datos.reactivar ? 'PIN (4 dígitos)' : 'PIN nuevo (déjalo vacío para no cambiarlo)'}
      </label>
      <input
        id="u-pin"
        className="campo"
        type="password"
        inputMode="numeric"
        autoComplete="new-password"
        maxLength={4}
        value={datos.pin}
        onChange={(e) => setDatos({ ...datos, pin: e.target.value.replace(/\D/g, '') })}
      />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila">
        <button
          className="boton principal chico"
          disabled={!datos.nombre.trim() || ((editando === 'nuevo' || datos.reactivar) ? datos.pin.length !== 4 : datos.pin.length % 4 !== 0)}
        >
          {datos.reactivar ? 'Reactivar' : 'Guardar'}
        </button>
        <button type="button" className="enlace" onClick={() => { setEditando(null); setError(''); }}>Cancelar</button>
      </div>
    </form>
  );

  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to="/admin" className="redondo" aria-label="Volver al menú de admin">‹</Link>
        <div>
          <h1 className="titulo">Usuarios</h1>
          <p className="subtitulo">{usuarios.filter((u) => u.activo).length} activos</p>
        </div>
      </header>

      {error && !editando && <p className="error" role="alert">{error}</p>}

      <div className="lista">
        {usuarios.map((u) =>
          editando === u.id ? (
            <div key={u.id}>{formulario}</div>
          ) : (
            <div key={u.id} className={u.activo ? 'producto' : 'producto inactivo'}>
              <div className="crece">
                <div className="negrita">{u.nombre}</div>
                <div className="tenue pequeno">
                  {nombreRol[u.rol]}
                  {!u.activo && ' · desactivado'}
                </div>
              </div>
              {u.activo ? (
                <>
                  <button className="boton borde chico" onClick={() => abrir(u)}>Editar</button>
                  <button className="boton borde chico" onClick={() => hacer(() => api.patch(`/usuarios/${u.id}`, { activo: false }))}>
                    Desactivar
                  </button>
                </>
              ) : (
                <button className="boton principal chico" onClick={() => abrir(u)}>Activar</button>
              )}
            </div>
          ),
        )}
      </div>

      <div className="pie">
        {editando === 'nuevo' ? formulario : (
          <button className="boton principal ancho" onClick={() => abrir(null)}>+ Nuevo usuario</button>
        )}
      </div>
    </main>
  );
}
