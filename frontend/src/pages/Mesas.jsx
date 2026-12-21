import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import { getUsuario, cerrarSesion, puede } from '../sesion.js';
import { dinero, minutosDesde, tiempo } from '../formato.js';
import { imprimirCuenta } from '../imprimir.js';

// '21:30' → '9:30 p. m.'
const hora12 = (h) => {
  const [hh, mm] = h.split(':').map(Number);
  return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
};

export default function Mesas() {
  const [salones, setSalones] = useState([]);
  const [salonId, setSalonId] = useState(() => Number(localStorage.getItem('salonId')) || null);
  const [error, setError] = useState('');
  const [nombreCliente, setNombreCliente] = useState('');
  const [mostrarNombre, setMostrarNombre] = useState(false);
  const [mesaNombre, setMesaNombre] = useState(''); // id de la mesa libre a la que va el nombre
  const [, setReloj] = useState(0);
  const [turno, setTurno] = useState(undefined); // undefined = cargando, null = caja cerrada
  const [alertas, setAlertas] = useState([]); // stock bajo el mínimo (solo admin y cajero)
  const [listos, setListos] = useState([]); // pedidos que la barra ya preparó y falta llevar
  const vistos = useRef(null);
  const navigate = useNavigate();
  const usuario = getUsuario();
  const esMesero = usuario?.rol === 'mesero';
  const esBarra = usuario?.rol === 'bartender'; // auxiliar de barra: vende solo en Mostrador e imprime cuentas
  const [misSalones, setMisSalones] = useState(() => (usuario?.salon_id ? [usuario.salon_id] : [])); // el mesero elige uno al entrar; caja le puede sumar otros
  const [meseros, setMeseros] = useState([]); // para que caja asigne salón

  const cargar = useCallback(async () => {
    try {
      const [s, t, a, m] = await Promise.all([
        api.get('/salones'),
        api.get('/turnos/actual'),
        puede('admin', 'cajero') ? api.get('/inventario/alertas') : { data: [] },
        puede('admin', 'cajero', 'bartender') ? api.get('/usuarios/meseros') : { data: [] },
      ]);
      setMeseros(m.data);
      setSalones(s.data);
      // Los salones del mesero los dice el servidor: si caja le suma o le libera uno, lo ve sin salir
      const yo = getUsuario();
      if (yo?.rol === 'mesero') setMisSalones(s.data.filter((x) => x.meseros_hoy.some((m) => m.id === yo.id)).map((x) => x.id));
      setTurno(t.data);
      setAlertas(a.data);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);

  useEffect(() => {
    cargar();
    const t = setInterval(() => setReloj((x) => x + 1), 60000); // refresca los tiempos
    return () => clearInterval(t);
  }, [cargar]);
  useEvento('mesas:update', cargar);

  const cargarListos = useCallback(async () => {
    try {
      const { data } = await api.get('/barra');
      // Cada quien ve solo lo que pidió (el que lo lleva a la mesa)
      const mios = data.listos
        .map((g) => ({ ...g, items: g.items.filter((i) => i.pedido_por === getUsuario()?.id) }))
        .filter((g) => g.items.length);
      const nuevos = mios.filter((g) => vistos.current && !vistos.current.has(g.cuenta_id));
      if (nuevos.length) navigator.vibrate?.([200, 100, 200]); // avisa en el celular del mesero
      vistos.current = new Set(mios.map((g) => g.cuenta_id));
      setListos(mios);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);
  useEffect(() => { cargarListos(); }, [cargarListos]);
  useEvento('barra:update', cargarListos);

  async function entregado(g) {
    try {
      await api.post('/barra/entregado', { ids: g.items.map((i) => i.id) });
      cargarListos();
    } catch (e) {
      setError(mensajeError(e));
    }
  }
  useEvento('turno:update', cargar);

  const visibles = salones.filter((s) =>
    s.activo && (esBarra ? s.solo_caja : (!esMesero || misSalones.includes(s.id)) && !(s.solo_caja && !puede('admin', 'cajero'))),
  );
  // Las que pidieron la cuenta, de todos los salones: el auxiliar de barra las imprime para que el mesero las lleve
  const porImprimir = esBarra
    ? salones.flatMap((s) =>
        [...s.mesas.map((m) => ({ ...m, mesa: m.nombre })), ...s.cuentasNombre.map((c) => ({ ...c, mesa: c.mesa_padre }))]
          .filter((c) => c.cuenta_id && c.cuenta_estado === 'por_cobrar')
          .map((c) => ({ ...c, salon: s.nombre })),
      )
    : [];
  const salon = visibles.find((s) => s.id === salonId) || visibles[0];
  const todas = visibles.flatMap((s) => s.mesas.filter((m) => m.activa));
  const ocupadas = todas.filter((m) => m.cuenta_id).length;
  const conListo = new Set(listos.map((g) => g.cuenta_id));
  const libres = salon?.mesas.filter((m) => m.activa && !m.cuenta_id) ?? [];

  function elegirSalon(id) {
    setSalonId(id);
    localStorage.setItem('salonId', id);
  }

  function irACuenta(cuentaId, estado) {
    if (estado === 'por_cobrar' && puede('admin', 'cajero', 'bartender')) navigate(`/cobro/${cuentaId}`);
    else navigate(`/cuenta/${cuentaId}`);
  }

  // La cuenta se crea al enviar el primer pedido: mirar la carta y volver no ocupa la mesa
  function cuentaNueva(destino) {
    if (turno === null) return setError('La caja no está abierta');
    navigate('/cuenta/nueva', { state: { ...destino, salon_id: salon.id, salon_nombre: salon.nombre } });
  }

  // El mesero no entra a las mesas que abrió otro
  const ajena = (c) => (esMesero || esBarra) && c.cuenta_id && c.mesero_id !== usuario.id;

  async function elegirMiSalon(s) {
    try {
      await api.put('/auth/salon', { salon_id: s.id });
      localStorage.setItem('usuario', JSON.stringify({ ...getUsuario(), salon_id: s.id }));
      setMisSalones([s.id]);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  // Sumado por caja: solo se le quita ese salón. El suyo: queda libre y elige de nuevo.
  async function liberarSalon(s, m) {
    const pregunta = m.extra ? `¿Quitarle ${s.nombre} a ${m.nombre}? Sigue en su salón.` : `¿Liberar a ${m.nombre}? Tendrá que elegir salón de nuevo.`;
    if (!window.confirm(pregunta)) return;
    try {
      await api.delete(`/usuarios/${m.id}/salon`, { params: m.extra ? { salon: s.id } : {} });
      cargar();
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  async function asignarSalon(s, id) {
    const m = meseros.find((x) => x.id === Number(id));
    if (!m || !window.confirm(`¿${m.nombre} también atiende ${s.nombre} esta noche?`)) return;
    try {
      await api.put(`/usuarios/${m.id}/salon`, { salon_id: s.id });
      cargar();
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  async function imprimirPedida(c) {
    try {
      imprimirCuenta((await api.get(`/cuentas/${c.cuenta_id}`)).data, api);
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  // Meseros del salón esta noche, con Quitar/Liberar y para asignar otro (caja y auxiliar de barra)
  const panelMeseros = (salon) => (
    <div className="tenue pequeno">
      {salon.meseros_hoy.length ? 'Meseros hoy: ' : 'Sin mesero hoy'}
      {salon.meseros_hoy.map((m) => (
        <span key={m.id}>
          {m.nombre}
          {m.extra && ' (de apoyo)'} ·{' '}
          <button className="enlace ambar" onClick={() => liberarSalon(salon, m)}>
            {m.extra ? 'Quitar' : 'Liberar'}
          </button>{' '}
        </span>
      ))}
      <label htmlFor={`asignar-mesero-${salon.id}`} className="asignar">Asignar otro mesero a {salon.nombre}</label>
      <select id={`asignar-mesero-${salon.id}`} className="campo" value="" onChange={(e) => asignarSalon(salon, e.target.value)}>
        <option value="">Elegir mesero…</option>
        {meseros
          .filter((m) => !salon.meseros_hoy.some((x) => x.id === m.id))
          .map((m) => (
            <option key={m.id} value={m.id}>{m.nombre}</option>
          ))}
      </select>
    </div>
  );

  function tocarMesa(mesa) {
    if (ajena(mesa)) return setError(`La mesa ${mesa.nombre} la atiende otro mesero`);
    if (mesa.cuenta_id) irACuenta(mesa.cuenta_id, mesa.cuenta_estado);
    else cuentaNueva({ mesa_id: mesa.id, mesa_nombre: mesa.nombre });
  }

  // El nombre del cliente siempre va en una mesa que ya existe: no se crean cuentas sueltas
  function abrirANombre(e) {
    e.preventDefault();
    const mesa = libres.find((m) => m.id === Number(mesaNombre));
    if (mesa) cuentaNueva({ mesa_id: mesa.id, mesa_nombre: mesa.nombre, nombre_cliente: nombreCliente.trim() });
  }

  function salir() {
    cerrarSesion();
    navigate('/login', { replace: true });
  }

  if (esMesero && !misSalones.length) {
    return (
      <main className="pantalla">
        <header className="encabezado">
          <div>
            <div className="tenue pequeno">
              {usuario?.nombre} ·{' '}
              <button className="enlace" onClick={salir}>
                Salir
              </button>
            </div>
            <h1 className="titulo">¿En qué salón trabajas hoy?</h1>
          </div>
        </header>
        <p className="tenue">Solo vas a ver y atender las mesas de ese salón. Queda fijo toda la noche: si te equivocas, pídele a caja que lo libere.</p>
        {error && <p className="error" role="alert">{error}</p>}
        {salones
          .filter((s) => s.activo && !s.solo_caja)
          .map((s) => (
            <button key={s.id} className="boton borde ancho" onClick={() => elegirMiSalon(s)} disabled={s.meseros_hoy.length > 0}>
              {s.nombre}
              {s.meseros_hoy.length > 0 && <span className="tenue pequeno"> · lo tiene {s.meseros_hoy.map((m) => m.nombre).join(', ')}</span>}
            </button>
          ))}
      </main>
    );
  }

  const clase = (estado, impresa) => (impresa ? 'mesa impresa' : estado === 'por_cobrar' ? 'mesa cobrar' : estado ? 'mesa ocupada' : 'mesa');

  return (
    <main className="pantalla inicio">
      <header className="encabezado">
        <div>
          <div className="tenue pequeno">
            {usuario?.nombre} · {usuario?.rol}{' '}
            <button className="enlace" onClick={salir}>
              Salir
            </button>
            {puede('admin', 'cajero') && (
              <button className="enlace ambar" onClick={() => navigate('/turno')}>
                Caja
              </button>
            )}
            {puede('admin', 'cajero') && (
              <button className="enlace ambar" onClick={() => navigate('/reservas')}>
                Reservas
              </button>
            )}
            {puede('cajero') && (
              <button className="enlace ambar" onClick={() => navigate('/admin/inventario')}>
                Inventario
              </button>
            )}
            {puede('cajero') && (
              <button className="enlace ambar" onClick={() => navigate('/admin/liquidacion')}>
                Liquidar
              </button>
            )}
            {puede('cajero') && (
              <button className="enlace ambar" onClick={() => navigate('/admin/reportes')}>
                Reportes
              </button>
            )}
            {esBarra && (
              <button className="enlace ambar" onClick={() => navigate('/barra')}>
                Barra
              </button>
            )}
            {puede('mesero') && (
              <button className="enlace ambar" onClick={() => navigate('/mis-propinas')}>
                Mis propinas
              </button>
            )}
            {puede('admin') && (
              <button className="enlace ambar" onClick={() => navigate('/admin')}>
                Admin
              </button>
            )}
          </div>
          <h1 className="titulo">Mesas</h1>
        </div>
        <div className="derecha">
          <div className="tenue pequeno">Ocupadas en total</div>
          <div className="cifra">
            {ocupadas} / {todas.length}
          </div>
        </div>
      </header>

      <nav className="pestanas" aria-label="Salones">
        {visibles.map((s) => {
          const activas = s.mesas.filter((m) => m.activa);
          return (
            <button
              key={s.id}
              className={s.id === salon?.id ? 'pestana activa' : 'pestana'}
              onClick={() => elegirSalon(s.id)}
            >
              {s.nombre}
              <span className="contador">
                {activas.filter((m) => m.cuenta_id).length}/{activas.length}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="leyenda tenue pequeno">
        <span><i className="dot libre" /> Libre</span>
        <span><i className="dot ocupada" /> Ocupada</span>
        <span><i className="dot cobrar" /> Pidió la cuenta</span>
        <span><i className="dot impresa" /> Cuenta impresa</span>
        <span><i className="dot reservada" /> Reservada</span>
      </div>

      {puede('admin', 'cajero') && salon && !salon.solo_caja && panelMeseros(salon)}
      {esBarra && (
        <details className="tarjeta">
          <summary className="negrita">Meseros por salón</summary>
          {salones.filter((s) => s.activo && !s.solo_caja).map((s) => (
            <div key={s.id} className="asignar">
              <div className="negrita">{s.nombre}</div>
              {panelMeseros(s)}
            </div>
          ))}
        </details>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {esBarra && (
        <section className="tarjeta" aria-label="Piden la cuenta">
          <span className="negrita">Piden la cuenta ({porImprimir.length})</span>
          {porImprimir.length === 0 && <p className="tenue pequeno">Ninguna mesa ha pedido la cuenta.</p>}
          {porImprimir.map((c) => (
            <div key={c.cuenta_id} className="fila-precio">
              <span>
                {c.mesa}
                {c.nombre_cliente && ` · ${c.nombre_cliente}`} <span className="tenue pequeno">{c.salon}{c.impresa_en && ' · ya impresa'}</span>
              </span>
              <span className="fila">
                <button className="boton borde chico" onClick={() => imprimirPedida(c)} aria-label={`Imprimir la cuenta de ${c.mesa}`}>
                  🖨
                </button>
                <button className="boton principal chico" onClick={() => navigate(`/cobro/${c.cuenta_id}`)}>
                  Cobrar {dinero(c.total)}
                </button>
              </span>
            </div>
          ))}
        </section>
      )}
      {turno === null && (
        <div className="aviso alerta" role="status">
          <span>La caja está cerrada: no se pueden abrir mesas.</span>
          {puede('admin', 'cajero') && (
            <button className="boton principal chico" onClick={() => navigate('/turno')}>
              Abrir caja
            </button>
          )}
        </div>
      )}

      {listos.length > 0 && (
        <div className="aviso aviso-listo" role="status">
          <strong>🔔 Listo para llevar</strong>
          <div className="listos">
            {listos.map((g) => (
              <button key={g.cuenta_id} className="chip verde" onClick={() => entregado(g)} title="Marcar como entregado">
                {g.destino} · {g.items.map((i) => `${i.cantidad}× ${i.producto}`).join(', ')} · Entregado ✓
              </button>
            ))}
          </div>
        </div>
      )}

      {alertas.length > 0 && (
        <div className="aviso aviso-stock" role="status">
          <span>
            <strong>
              {alertas.length} {alertas.length === 1 ? 'producto' : 'productos'} con stock bajo
            </strong>
            {alertas.some((a) => a.negativo) && <span className="rojo"> · {alertas.filter((a) => a.negativo).length} en negativo</span>}
            <br />
            <span className="tenue pequeno">
              {alertas.slice(0, 3).map((a) => a.nombre).join(', ')}
              {alertas.length > 3 && ` y ${alertas.length - 3} más`}
            </span>
          </span>
          <button className="boton borde chico" onClick={() => navigate('/admin/inventario?bajos')}>
            Ver
          </button>
        </div>
      )}

      <section className="cuadricula">
        {salon?.mesas
          .filter((m) => m.activa)
          .map((m) => (
            <button key={m.id} className={!m.cuenta_id && m.reserva_nombre ? 'mesa reservada' : `${clase(m.cuenta_estado, m.impresa_en)}${ajena(m) ? ' ajena' : ''}`} onClick={() => tocarMesa(m)}>
              <span className="mesa-nombre">
                {m.nombre}
                {m.impresa_en ? <em className="listo">IMPRESA</em> : m.cuenta_estado === 'por_cobrar' && <em>CUENTA</em>}
                {conListo.has(m.cuenta_id) && <em className="listo">LISTO</em>}
              </span>
              {m.cuenta_id ? (
                <span>
                  {ajena(m) && <small className="cliente">🔒 Otro mesero</small>}
                  {m.nombre_cliente && <small className="cliente">{m.nombre_cliente}</small>}
                  {m.clientes > 0 && <small className="cliente">+{m.clientes} {m.clientes === 1 ? 'cliente' : 'clientes'} aparte</small>}
                  <strong>{dinero(m.total)}</strong>
                  <small>{tiempo(minutosDesde(m.abierta_en))}</small>
                </span>
              ) : m.reserva_nombre ? (
                <span className="reserva">
                  <small className="negrita">Reserva {hora12(m.reserva_hora)}</small>
                  <small>
                    {m.reserva_nombre} · {m.reserva_personas}p
                  </small>
                </span>
              ) : (
                <small className="tenue">Libre · {m.capacidad} pers.</small>
              )}
            </button>
          ))}
        {salon?.cuentasNombre.map((c) => (
          <button key={`c${c.cuenta_id}`} className={`${clase(c.cuenta_estado, c.impresa_en)}${ajena(c) ? ' ajena' : ''}`} onClick={() => (ajena(c) ? setError(`La cuenta de ${c.nombre_cliente} la atiende otro mesero`) : irACuenta(c.cuenta_id, c.cuenta_estado))}>
            <span className="mesa-nombre pequeno">{c.mesa_padre && !c.nombre_cliente.startsWith('Mesa ') ? `Mesa ${c.mesa_padre} · ${c.nombre_cliente}` : c.nombre_cliente}</span>
            <span>
              <strong>{dinero(c.total)}</strong>
              <small>{tiempo(minutosDesde(c.abierta_en))}</small>
            </span>
          </button>
        ))}
      </section>

      <div className="pie">
        {mostrarNombre ? (
          <form className="fila" onSubmit={abrirANombre}>
            <label className="oculto" htmlFor="mesa-cliente">Mesa</label>
            <select id="mesa-cliente" className="campo" value={mesaNombre} onChange={(e) => setMesaNombre(e.target.value)}>
              <option value="">Mesa…</option>
              {libres.map((m) => (
                <option key={m.id} value={m.id}>{m.nombre}</option>
              ))}
            </select>
            <label className="oculto" htmlFor="cliente">Nombre del cliente</label>
            <input
              id="cliente"
              className="campo"
              placeholder="Nombre del cliente"
              value={nombreCliente}
              onChange={(e) => setNombreCliente(e.target.value)}
              autoFocus
            />
            <button className="boton principal" disabled={!nombreCliente.trim() || !mesaNombre}>
              Abrir
            </button>
          </form>
        ) : (
          <button className="boton borde ancho" onClick={() => setMostrarNombre(true)} disabled={!libres.length}>
            + Mesa a nombre de un cliente ({salon?.nombre})
          </button>
        )}
        {puede('admin', 'cajero') && (
          <button className="boton borde ancho" onClick={() => navigate('/barra')}>
            Ver pantalla de barra
          </button>
        )}
      </div>
    </main>
  );
}
