import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';

const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const sumarDias = (f, d) => new Date(new Date(`${f}T12:00:00-05:00`).getTime() + d * 86400000).toISOString().slice(0, 10);
const fechaLarga = (f) => new Date(`${f}T12:00:00-05:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const hora12 = (h) => {
  const [hh, mm] = h.split(':').map(Number);
  return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'a. m.' : 'p. m.'}`;
};
const ESTADOS = { pendiente: ['Pendiente', 'ambar'], llego: ['Llegó', 'verde'], no_vino: ['No vino', 'rojo'], cancelada: ['Cancelada', 'tenue'] };

export default function Reservas() {
  const [fecha, setFecha] = useState(hoy);
  const [reservas, setReservas] = useState([]);
  const [salones, setSalones] = useState([]);
  const [editando, setEditando] = useState(null); // id, 'nueva' o null
  const [f, setF] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const cargar = useCallback(async () => {
    try {
      const [r, s] = await Promise.all([api.get('/reservas', { params: { desde: fecha } }), api.get('/salones')]);
      setReservas(r.data);
      setSalones(s.data.filter((x) => x.activo));
    } catch (e) {
      setError(mensajeError(e));
    }
  }, [fecha]);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEvento('reservas:update', cargar);
  useEvento('mesas:update', cargar);

  function abrir(r) {
    setError('');
    setEditando(r ? r.id : 'nueva');
    setF(
      r
        ? { nombre: r.nombre, telefono: r.telefono ?? '', personas: String(r.personas), fecha: r.fecha, hora: r.hora, salon_id: String(r.salon_id), mesa_id: r.mesa_id ? String(r.mesa_id) : '', notas: r.notas ?? '' }
        : { nombre: '', telefono: '', personas: '2', fecha, hora: '21:00', salon_id: String(salones[0]?.id ?? ''), mesa_id: '', notas: '' },
    );
  }

  async function guardar(e) {
    e.preventDefault();
    const cuerpo = { ...f, salon_id: Number(f.salon_id), mesa_id: f.mesa_id ? Number(f.mesa_id) : null, personas: Number(f.personas) };
    try {
      if (editando === 'nueva') await api.post('/reservas', cuerpo);
      else await api.patch(`/reservas/${editando}`, cuerpo);
      setEditando(null);
      if (f.fecha !== fecha) setFecha(f.fecha);
      else cargar();
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  async function estado(r, nuevo) {
    try {
      await api.patch(`/reservas/${r.id}`, { estado: nuevo });
      cargar();
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  const campo = (k) => ({ value: f?.[k] ?? '', onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const mesasDelSalon = salones.find((s) => s.id === Number(f?.salon_id))?.mesas.filter((m) => m.activa) ?? [];
  const pendientes = reservas.filter((r) => r.estado === 'pendiente');
  const personas = pendientes.reduce((s, r) => s + r.personas, 0);

  const formulario = f && (
    <form className="tarjeta formulario" onSubmit={guardar}>
      <div className="negrita grande-texto">{editando === 'nueva' ? 'Nueva reserva' : 'Editar reserva'}</div>
      <label className="pequeno tenue" htmlFor="r-nombre">Nombre</label>
      <input id="r-nombre" className="campo" {...campo('nombre')} autoFocus />
      <div className="fila">
        <div className="crece">
          <label className="pequeno tenue" htmlFor="r-tel">Teléfono</label>
          <input id="r-tel" className="campo" type="tel" inputMode="tel" {...campo('telefono')} />
        </div>
        <div>
          <label className="pequeno tenue" htmlFor="r-pers">Personas</label>
          <input id="r-pers" className="campo numero" type="number" min="1" inputMode="numeric" {...campo('personas')} />
        </div>
      </div>
      <div className="fila">
        <div className="crece">
          <label className="pequeno tenue" htmlFor="r-fecha">Fecha</label>
          <input id="r-fecha" className="campo" type="date" {...campo('fecha')} />
        </div>
        <div className="crece">
          <label className="pequeno tenue" htmlFor="r-hora">Hora</label>
          <input id="r-hora" className="campo" type="time" {...campo('hora')} />
        </div>
      </div>
      <div className="fila">
        <div className="crece">
          <label className="pequeno tenue" htmlFor="r-salon">Salón</label>
          <select id="r-salon" className="campo" value={f.salon_id} onChange={(e) => setF({ ...f, salon_id: e.target.value, mesa_id: '' })}>
            {salones.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </div>
        <div className="crece">
          <label className="pequeno tenue" htmlFor="r-mesa">Mesa (opcional)</label>
          <select id="r-mesa" className="campo" {...campo('mesa_id')}>
            <option value="">Sin asignar</option>
            {mesasDelSalon.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nombre} · {m.capacidad} pers.{m.capacidad < Number(f.personas) ? ' (pequeña)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label className="pequeno tenue" htmlFor="r-notas">Notas</label>
      <input id="r-notas" className="campo" placeholder="Cumpleaños, botella reservada…" {...campo('notas')} />
      {error && <p className="error" role="alert">{error}</p>}
      <div className="fila">
        <button className="boton principal chico" disabled={!f.nombre.trim() || !f.fecha || !f.hora}>Guardar</button>
        <button type="button" className="enlace" onClick={() => setEditando(null)}>Cancelar</button>
      </div>
    </form>
  );

  return (
    <main className="pantalla">
      <header className="encabezado">
        <button className="redondo" aria-label="Volver a mesas" onClick={() => navigate('/mesas')}>‹</button>
        <div className="crece">
          <h1 className="titulo">Reservas</h1>
          <p className="subtitulo">
            {fechaLarga(fecha)} · {pendientes.length} pendientes · {personas} personas
          </p>
        </div>
      </header>

      <div className="fila">
        <button className="redondo" aria-label="Día anterior" onClick={() => setFecha(sumarDias(fecha, -1))}>‹</button>
        <label className="oculto" htmlFor="fecha">Fecha</label>
        <input id="fecha" className="campo" type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} />
        <button className="redondo" aria-label="Día siguiente" onClick={() => setFecha(sumarDias(fecha, 1))}>›</button>
        {fecha !== hoy() && <button className="chip" onClick={() => setFecha(hoy())}>Hoy</button>}
      </div>

      {error && !editando && <p className="error" role="alert">{error}</p>}
      {!reservas.length && editando !== 'nueva' && <p className="tenue">No hay reservas para este día.</p>}

      <div className="lista">
        {reservas.map((r) =>
          editando === r.id ? (
            <div key={r.id}>{formulario}</div>
          ) : (
            <article key={r.id} className={r.estado === 'pendiente' ? 'tarjeta' : 'tarjeta inactiva'}>
              <div className="fila-precio">
                <span className="negrita grande-texto">
                  {hora12(r.hora)} · {r.nombre}
                </span>
                <span className={`pequeno negrita ${ESTADOS[r.estado][1]}`}>{ESTADOS[r.estado][0]}</span>
              </div>
              <div className="tenue pequeno">
                {r.personas} personas · {r.salon}
                {r.mesa ? ` · mesa ${r.mesa}` : ' · sin mesa asignada'}
                {r.telefono && (
                  <>
                    {' · '}
                    <a className="enlace" href={`tel:${r.telefono}`}>{r.telefono}</a>
                  </>
                )}
              </div>
              {r.notas && <div className="pequeno">{r.notas}</div>}
              {r.estado === 'pendiente' && (
                <div className="acciones">
                  <button className="boton borde chico" onClick={() => estado(r, 'llego')}>Llegó</button>
                  <button className="boton borde chico" onClick={() => estado(r, 'no_vino')}>No vino</button>
                  <button className="boton borde chico" onClick={() => estado(r, 'cancelada')}>Cancelar</button>
                  <button className="boton borde chico" onClick={() => abrir(r)}>Editar</button>
                </div>
              )}
            </article>
          ),
        )}
      </div>

      <div className="pie">{editando === 'nueva' ? formulario : <button className="boton principal ancho" onClick={() => abrir(null)}>+ Nueva reserva</button>}</div>
    </main>
  );
}
