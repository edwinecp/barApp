import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import Paginador from '../Paginador.jsx';
import { dinero, paginar } from '../formato.js';

const ROLES = [
  ['mesero', 'Mesero'],
  ['bartender', 'Auxiliar de barra'],
  ['cajero', 'Cajero'],
  ['admin', 'Administrador'],
  ['personal', 'Personal por día (sin acceso a la app)'],
];
// Se les paga un valor por noche trabajada (en la nómina); el personal por día no entra a la app
const PAGO_DIA = ['bartender', 'personal'];
const nombreRol = Object.fromEntries(ROLES);
const cuando = (f) => new Date(f).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });
const equipo = (n) => ['iPhone', 'iPad', 'Android', 'Windows', 'Mac'].find((e) => n?.includes(e)) ?? 'Otro';
const VACIO = { nombre: '', rol: 'mesero', pin: '', cargo: '', pago_dia: '' };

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
    setDatos(u ? { nombre: u.nombre, rol: u.rol, pin: '', cargo: u.cargo ?? '', pago_dia: u.pago_dia ?? '', reactivar: !u.activo, rolAntes: u.rol } : VACIO);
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
    const { nombre, rol, pin, reactivar, cargo, pago_dia } = datos;
    const extra = rol === 'personal' ? { cargo, pago_dia } : PAGO_DIA.includes(rol) ? { pago_dia } : {};
    if (editando === 'nuevo') return hacer(() => api.post('/usuarios', { nombre, rol, pin, ...extra }));
    const cambios = { nombre, rol, ...extra, ...(pin && { pin }), ...(reactivar && { activo: true }) };
    return hacer(() => api.patch(`/usuarios/${editando}`, cambios));
  }

  // PIN obligatorio: usuario nuevo, reactivado, o personal que pasa a entrar a la app
  const pideClave = editando === 'nuevo' || datos.reactivar || (datos.rolAntes === 'personal' && datos.rol !== 'personal');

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
      {datos.rol === 'personal' && (
        <>
          <label className="pequeno tenue" htmlFor="u-cargo">Cargo</label>
          <input id="u-cargo" className="campo" placeholder="DJ, seguridad, aseo…" value={datos.cargo} onChange={(e) => setDatos({ ...datos, cargo: e.target.value })} />
        </>
      )}
      {PAGO_DIA.includes(datos.rol) && (
        <>
          <label className="pequeno tenue" htmlFor="u-pago">Valor por noche trabajada</label>
          <input id="u-pago" className="campo" type="number" min="0" step="1000" inputMode="numeric" placeholder="$" value={datos.pago_dia} onChange={(e) => setDatos({ ...datos, pago_dia: e.target.value })} />
        </>
      )}
      {datos.rol !== 'personal' && (
        <>
          <label className="pequeno tenue" htmlFor="u-pin">
            {pideClave ? 'PIN (6 dígitos)' : 'PIN nuevo (déjalo vacío para no cambiarlo)'}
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
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila">
        <button
          className="boton principal chico"
          disabled={!datos.nombre.trim() || (datos.rol !== 'personal' && (pideClave ? datos.pin.length !== 6 : datos.pin.length % 6 !== 0))}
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
                  {u.rol === 'personal' ? u.cargo || 'Personal por día' : nombreRol[u.rol]}
                  {u.pago_dia != null && ` · ${dinero(u.pago_dia)} por noche`}
                  {!u.activo && ' · desactivado'}
                </div>
                {u.salon_hoy && (
                  <div className="pequeno">
                    Hoy en {u.salon_hoy} ·{' '}
                    <button className="enlace ambar" onClick={() => hacer(() => api.delete(`/usuarios/${u.id}/salon`))}>
                      Liberar salón
                    </button>
                  </div>
                )}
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
