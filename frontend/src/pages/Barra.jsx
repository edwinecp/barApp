import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import { cerrarSesion, getUsuario } from '../sesion.js';
import { minutosDesde } from '../formato.js';
import { comanda, imprimir } from '../imprimir.js';
import { BAR } from '../bar.js';

export default function Barra() {
  const [datos, setDatos] = useState({ pendientes: [], listos: [] });
  const [error, setError] = useState('');
  const [ahora, setAhora] = useState(new Date());
  const navigate = useNavigate();
  const usuario = getUsuario();

  const cargar = useCallback(async () => {
    try {
      const { data } = await api.get('/barra');
      setDatos(data);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }, []);

  useEffect(() => {
    cargar();
    const t = setInterval(() => setAhora(new Date()), 30000);
    return () => clearInterval(t);
  }, [cargar]);
  useEvento('barra:update', cargar);
  useEvento('mesas:update', cargar); // pidieron o cobraron una cuenta

  async function marcar(ruta, grupo) {
    try {
      await api.post(`/barra/${ruta}`, { ids: grupo.items.map((i) => i.id) });
      cargar();
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  async function cambiarAcompanante(item, de, a) {
    try {
      await api.post(`/barra/items/${item.id}/acompanante`, { de, a: Number(a) });
      cargar();
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  function salir() {
    cerrarSesion();
    navigate('/login', { replace: true });
  }

  const color = (min) => (min >= 10 ? 'rojo' : min >= 5 ? 'amarillo' : '');

  return (
    <main className="barra">
      <header className="encabezado">
        <img src="/logo.png" alt={BAR.nombre} className="barra-logo" />
        <h1 className="titulo grande crece">Barra</h1>
        <span className="chip">
          Pendientes <b className="ambar">{datos.pendientes.length}</b>
        </span>
        <span className="chip">
          Listos <b className="verde">{datos.listos.length}</b>
        </span>
        <span className="cifra">{ahora.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}</span>
        {/* Caja y admin solo vienen a mirar: vuelven a mesas sin cerrar sesión */}
        {usuario?.rol === 'bartender' ? (
          <>
            <button className="boton borde" onClick={() => navigate('/mesas')}>
              Mostrador y cuentas
            </button>
            <button className="boton borde" onClick={salir}>
              Salir
            </button>
          </>
        ) : (
          <button className="boton borde" onClick={() => navigate('/mesas')}>
            Volver a mesas
          </button>
        )}
      </header>

      {error && <p className="error" role="alert">{error}</p>}

      {datos.cuentas?.length > 0 && (
        <section className="piden-cuenta" role="status" aria-live="polite">
          <span className="negrita">🧾 PIDEN LA CUENTA</span>
          {datos.cuentas.map((c) => (
            <button key={c.id} className="chip" onClick={() => navigate(`/cobro/${c.id}`)} title="Ir a cobrar">
              <b>{[c.mesa && `Mesa ${c.mesa}`, c.nombre_cliente].filter(Boolean).join(' · ')}</b>
              <span className="pequeno"> {c.salon} · {c.mesero}{c.pedida_en && (minutosDesde(c.pedida_en) < 1 ? " · ahora" : ` · hace ${minutosDesde(c.pedida_en)} min`)}</span>
            </button>
          ))}
        </section>
      )}

      {datos.pendientes.length === 0 && (
        <div className="barra-vacia">
          <img src="/logo.png" alt="" />
          <p className="tenue">No hay pedidos pendientes.</p>
        </div>
      )}
      <section className="comandas">
        {datos.pendientes.map((g) => {
          const min = minutosDesde(g.desde);
          return (
            <article key={g.cuenta_id} className={`comanda ${color(min)}`}>
              <div className="fila-precio">
                <span className="mesa-nombre">{g.destino}</span>
                <span className={`negrita ${color(min)}`}>
                  {min} min{' '}
                  <button className="enlace" aria-label={`Imprimir comanda de ${g.destino}`} title="Imprimir comanda" onClick={() => imprimir(comanda(g))}>
                    🖨
                  </button>
                </span>
              </div>
              <div className="tenue pequeno">
                {g.salon} · {g.mesero}
              </div>
              <ul>
                {g.items.map((i) => (
                  <li key={i.id}>
                    <b>{i.cantidad}×</b> {i.producto}
                    {i.nota && <div className="nota-barra">{i.nota}</div>}
                    {i.acompanantes.map((ac) => (
                      <label key={ac.insumo_id} className="acompanante-barra">
                        <span>+ {ac.cantidad} {ac.nombre}</span>
                        <select
                          className="campo"
                          value=""
                          aria-label={`Cambiar ${ac.nombre} de ${i.producto}`}
                          onChange={(e) => cambiarAcompanante(i, ac.insumo_id, e.target.value)}
                        >
                          <option value="">Cambiar por…</option>
                          {datos.opciones
                            ?.filter((o) => o.id !== ac.insumo_id && ac.categorias?.includes(o.categoria_id))
                            .filter((o, k, todas) => todas.findIndex((x) => x.id === o.id) === k)
                            .map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.nombre}
                              </option>
                            ))}
                        </select>
                      </label>
                    ))}
                  </li>
                ))}
              </ul>
              <button className="boton listo" onClick={() => marcar('listo', g)}>
                Listo
              </button>
            </article>
          );
        })}
      </section>

      {datos.listos.length > 0 && (
        <footer className="listos">
          <span className="tenue negrita">LISTOS PARA ENTREGAR</span>
          {datos.listos.map((g) => (
            <button key={g.cuenta_id} className="chip verde" onClick={() => marcar('entregado', g)} title="Marcar como entregado">
              {g.destino} · {g.items.reduce((s, i) => s + i.cantidad, 0)} prod. ✓
            </button>
          ))}
        </footer>
      )}
    </main>
  );
}
