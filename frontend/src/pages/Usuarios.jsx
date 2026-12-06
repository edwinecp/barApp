import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import Paginador from '../Paginador.jsx';
import { paginar } from '../formato.js';

const ROLES = [
  ['mesero', 'Mesero'],
  ['bartender', 'Bartender'],
  ['cajero', 'Cajero'],
  ['admin', 'Administrador'],
];
const nombreRol = Object.fromEntries(ROLES);
const cuando = (f) => new Date(f).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });
const equipo = (n) => ['iPhone', 'iPad', 'Android', 'Windows', 'Mac'].find((e) => n?.includes(e)) ?? 'Otro';
const VACIO = { nombre: '', rol: 'mesero', pin: '' };

export default function Usuarios() {
  const [usuarios, setUsuarios] = useState([]);
  const [accesos, setAccesos] = useState([]);
  const [paginaAccesos, setPaginaAccesos] = useState(0);
  const [error, setError] = useState('');
  const [editando, setEditando] = useState(null); // id, 'nuevo' o null
  const [datos, setDatos] = useState(VACIO);

  const cargar = useCallback(async () => {
    try {
      const [u, a] = await Promise.all([api.get('/usuarios'), api.get('/usuarios/accesos')]);
      setUsuarios(u.data);
      setAccesos(a.data);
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
        {editando === 'nuevo' || datos.reactivar ? 'PIN (6 dígitos)' : 'PIN nuevo (déjalo vacío para no cambiarlo)'}
      </label>
      <input
        id="u-pin"
        className="campo"
        type="password"
        inputMode="numeric"
        autoComplete="new-password"
        maxLength={6}
        value={datos.pin}
        onChange={(e) => setDatos({ ...datos, pin: e.target.value.replace(/\D/g, '') })}
      />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila">
        <button
          className="boton principal chico"
          disabled={!datos.nombre.trim() || ((editando === 'nuevo' || datos.reactivar) ? datos.pin.length !== 6 : datos.pin.length % 6 !== 0)}
        >
          {datos.reactivar ? 'Reactivar' : 'Guardar'}
        </button>
        <button type="button" className="enlace" onClick={() => { setEditando(null); setError(''); }}>Cancelar</button>
      </div>
    </form>
  );

  const ingresos = paginar(accesos, paginaAccesos);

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
                {u.activo && u.pin_viejo && <div className="ambar pequeno">No puede entrar: asígnale un PIN de 6 dígitos</div>}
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

      <section className="tarjeta">
        <div className="negrita">Últimos ingresos</div>
        <p className="tenue pequeno">Si ves un ingreso que no reconoces, cámbiale el PIN a ese usuario: se cierran sus sesiones al instante.</p>
        {ingresos.items.map((a) => (
          <div key={a.id} className="fila-precio pequeno">
            <span className={a.usuario ? '' : 'error'}>{a.usuario ?? 'PIN incorrecto'}</span>
            <span className="tenue derecha">
              {cuando(a.creado_en)} · {equipo(a.navegador)}
              <br />
              {a.ip}
            </span>
          </div>
        ))}
        <Paginador pagina={ingresos.pagina} paginas={ingresos.paginas} onCambio={setPaginaAccesos} />
      </section>

      <div className="pie">
        {editando === 'nuevo' ? formulario : (
          <button className="boton principal ancho" onClick={() => abrir(null)}>+ Nuevo usuario</button>
        )}
      </div>
    </main>
  );
}
