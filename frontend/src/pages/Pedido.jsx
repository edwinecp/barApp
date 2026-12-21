import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { useEvento } from '../tiempoReal.js';
import FotoProducto from '../FotoProducto.jsx';
import { imprimirCuenta, imprimirCuentas } from '../imprimir.js';
import { anularItem } from '../anular.js';
import Reabrir, { quienPidio } from '../Reabrir.jsx';
import { puede } from '../sesion.js';
import { buscarProductos, dinero, minutosDesde, tiempo } from '../formato.js';

const ESTADOS = { pendiente: 'En barra', listo: 'Listo', entregado: 'Entregado', anulado: 'Anulado' };
let siguienteClave = 1;

export default function Pedido() {
  return <PedidoCuenta key={useLocation().key} />;
}

function PedidoCuenta() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { state: destinoNuevo } = useLocation(); // en /cuenta/nueva: la mesa o el nombre que se tocó en Mesas
  const nueva = id === 'nueva'; // aún no existe: se crea al enviar el primer pedido
  const [cuenta, setCuenta] = useState(nueva ? { ...destinoNuevo, estado: 'abierta', items: [], total: 0 } : null);
  const [carta, setCarta] = useState([]);
  const [categoriaId, setCategoriaId] = useState(null);
  const [buscar, setBuscar] = useState('');
  const [nuevos, setNuevos] = useState([]); // productos de la ronda que aún no se envían
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const cargarCuenta = useCallback(async () => {
    if (nueva) return;
    try {
      const { data } = await api.get(`/cuentas/${id}`);
      setCuenta(data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, [id, nueva]);

  const cargarCarta = useCallback(() => {
    api
      .get('/carta')
      .then(({ data }) => {
        setCarta(data);
        setCategoriaId((actual) => actual ?? data[0]?.id ?? null);
      })
      .catch((e) => setError(mensajeError(e)));
  }, []);

  useEffect(() => {
    cargarCuenta();
    cargarCarta();
    const t = setInterval(cargarCarta, 60000); // las promos empiezan y terminan con la hora
    return () => clearInterval(t);
  }, [cargarCuenta, cargarCarta]);
  useEvento('carta:update', cargarCarta);
  useEvento('mesas:update', cargarCuenta);
  useEvento('barra:update', cargarCuenta);

  function agregar(p) {
    setNuevos((prev) => {
      const i = prev.findIndex((x) => x.producto_id === p.id && !x.nota);
      if (i >= 0) return prev.map((x, j) => (j === i ? { ...x, cantidad: x.cantidad + 1 } : x));
      // Precio de referencia para el total en pantalla; el servidor decide el precio final al enviar
      const precio = p.promo?.precio ?? p.precio;
      const dos = Boolean(p.promo?.dos_por_uno);
      return [...prev, { clave: siguienteClave++, producto_id: p.id, nombre: p.nombre, precio, dos, cantidad: 1, nota: '' }];
    });
  }

  function quitar(clave) {
    setNuevos((prev) =>
      prev.flatMap((x) => (x.clave !== clave ? [x] : x.cantidad > 1 ? [{ ...x, cantidad: x.cantidad - 1 }] : [])),
    );
  }

  function sumar(clave) {
    setNuevos((prev) => prev.map((x) => (x.clave === clave ? { ...x, cantidad: x.cantidad + 1 } : x)));
  }

  // Cambios después de enviar (se equivocaron, lo cambió por otro, ya entregado): se anula con motivo y queda registrado
  async function anular(item) {
    try {
      const data = await anularItem(id, item);
      if (!data) return;
      if (data.estado === 'anulada') return navigate('/mesas'); // era lo último: la mesa quedó libre
      setCuenta(data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  function cambiarNota(clave, nota) {
    setNuevos((prev) => prev.map((x) => (x.clave === clave ? { ...x, nota } : x)));
  }

  async function enviar() {
    setEnviando(true);
    setError('');
    try {
      const items = nuevos.map(({ producto_id, cantidad, nota }) => ({ producto_id, cantidad, nota }));
      const { mesa_id, salon_id, nombre_cliente, cuenta_padre_id } = cuenta;
      const { data } = nueva
        ? await api.post('/cuentas', { mesa_id, salon_id, nombre_cliente, cuenta_padre_id, items })
        : await api.post(`/cuentas/${id}/items`, { items });
      setCuenta(data);
      if (nueva) navigate(`/cuenta/${data.id}`, { replace: true });
      setNuevos([]);
      setBuscar('');
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setEnviando(false);
    }
  }

  // El nombre va en la misma mesa (no abre otra). En una cuenta nueva se guarda al enviar el primer pedido.
  async function ponerNombre() {
    const nombre = window.prompt('Nombre del cliente (vacío para quitarlo)', cuenta.nombre_cliente ?? '');
    if (nombre === null) return;
    if (nueva) return setCuenta({ ...cuenta, nombre_cliente: nombre.trim() || null });
    try {
      const { data } = await api.put(`/cuentas/${id}/nombre`, { nombre_cliente: nombre });
      setCuenta(data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  // Otro cliente en la misma mesa: su propia cuenta, que nace con su primer pedido
  function nuevoCliente() {
    const nombre = window.prompt('Nombre del cliente')?.trim();
    if (!nombre) return;
    const padre = cuenta.cuenta_padre_id ?? cuenta.id;
    navigate('/cuenta/nueva', {
      state: { cuenta_padre_id: padre, nombre_cliente: nombre, mesa_nombre: cuenta.mesa_nombre, salon_id: cuenta.salon_id, salon_nombre: cuenta.salon_nombre },
    });
  }

  // Una cuenta impresa por cliente, una debajo de otra (la térmica corta entre cada una)
  async function imprimirTodas() {
    try {
      const todas = await Promise.all(cuenta.clientes.map((c) => api.get(`/cuentas/${c.id}`).then((r) => r.data)));
      imprimirCuentas(todas.filter((c) => c.total > 0), api);
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  async function pedirCuenta() {
    try {
      await api.post(`/cuentas/${id}/pedir-cuenta`);
      navigate(puede('admin', 'cajero', 'bartender') ? `/cobro/${id}` : '/mesas');
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  if (nueva && !destinoNuevo) return <Navigate to="/mesas" replace />;
  if (!cuenta) {
    return (
      <main className="pantalla">
        <p className={error ? 'error' : 'tenue'}>{error || 'Cargando…'}</p>
      </main>
    );
  }

  // Pedida la cuenta, el mesero ya no puede agregar (el servidor también lo impide)
  const cerrada = cuenta.estado === 'por_cobrar' ? !puede('admin', 'cajero') : cuenta.estado !== 'abierta';
  const buscando = buscar.trim() !== '';
  const productos = buscando ? buscarProductos(carta, buscar) : (carta.find((c) => c.id === categoriaId)?.productos ?? []);
  const hayPromo = carta.some((c) => c.productos.some((p) => p.promo));
  // En 2x1 se cobra la mitad (redondeando hacia arriba), igual que hace el servidor
  const totalLinea = (x) => (x.dos ? Math.ceil(x.cantidad / 2) : x.cantidad) * x.precio;
  const totalNuevos = nuevos.reduce((s, x) => s + totalLinea(x), 0);
  const destino = cuenta.mesa_nombre ? [`Mesa ${cuenta.mesa_nombre}`, cuenta.nombre_cliente].filter(Boolean).join(' · ') : cuenta.nombre_cliente;

  return (
    <main className="pantalla">
      <header className="encabezado">
        <button className="redondo" aria-label="Volver a mesas" onClick={() => navigate('/mesas')}>
          ‹
        </button>
        <div className="crece">
          <h1 className="titulo">{destino}</h1>
          <div className="tenue pequeno">
            {cuenta.salon_nombre} ·{' '}
            {nueva ? 'se abre al enviar el pedido' : `abierta hace ${tiempo(minutosDesde(cuenta.abierta_en))} · ${cuenta.mesero_nombre}`}
            {cuenta.mesa_id && !cerrada && (
              <>
                {' · '}
                <button className="enlace ambar" onClick={ponerNombre}>
                  {cuenta.nombre_cliente ? 'Cambiar nombre' : '+ Nombre del cliente'}
                </button>
              </>
            )}
          </div>
        </div>
        {hayPromo && <span className="etiqueta promo">HAPPY HOUR</span>}
        {cuenta.estado === 'por_cobrar' && <span className="etiqueta roja">CUENTA</span>}
        {/* Imprime caja: el mesero no */}
        {cuenta.total > 0 && puede('admin', 'cajero', 'bartender') && (
          <button className="redondo" aria-label="Imprimir cuenta" title="Imprimir cuenta" onClick={() => imprimirCuenta(cuenta, api)}>
            🖨
          </button>
        )}
      </header>

      {!nueva && cuenta.mesa_nombre && (cuenta.clientes.length > 1 || !cerrada) && (
        <nav className="pestanas" aria-label="Clientes de la mesa">
          {cuenta.clientes.map((c) => (
            <button
              key={c.id}
              className={c.id === cuenta.id ? 'pestana activa' : 'pestana'}
              aria-current={c.id === cuenta.id}
              onClick={() => c.id !== cuenta.id && navigate(`/cuenta/${c.id}`, { replace: true })}
            >
              {c.nombre_cliente || 'Mesa'}
              <span className="contador">{dinero(c.total)}</span>
            </button>
          ))}
          <button className="pestana" onClick={nuevoCliente}>+ Cliente</button>
          {cuenta.clientes.length > 1 && puede('admin', 'cajero', 'bartender') && (
            <button className="pestana" onClick={imprimirTodas}>🖨 Todas</button>
          )}
        </nav>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {!nueva && destinoNuevo?.aviso && <p className="aviso aviso-stock" role="status">{destinoNuevo.aviso}</p>}
      {cerrada && (
        <p className="aviso">
          {cuenta.estado === 'por_cobrar'
            ? `Ya pidieron la cuenta: la mesa está bloqueada hasta que caja cobre. ${quienPidio(cuenta)}`
            : `Esta cuenta ya está cerrada (${cuenta.estado}).`}
        </p>
      )}
      {cuenta.estado === 'por_cobrar' && <Reabrir cuenta={cuenta} alReabrir={cargarCuenta} />}

      {!cerrada && (
        <>
          {/* Enter solo esconde el teclado del celular */}
          <form
            className="buscador"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              document.activeElement.blur();
            }}
          >
            <label className="oculto" htmlFor="buscar-producto">Buscar producto</label>
            <input
              id="buscar-producto"
              className="campo"
              placeholder="🔍 Buscar producto…"
              autoComplete="off"
              autoCorrect="off"
              enterKeyHint="search"
              value={buscar}
              onChange={(e) => setBuscar(e.target.value)}
              onFocus={(e) => e.target.select()} // al volver a tocarlo, lo nuevo reemplaza lo anterior
            />
            {buscar && (
              <button type="button" aria-label="Borrar búsqueda" onClick={() => { setBuscar(''); document.getElementById('buscar-producto').focus(); }}>
                ✕
              </button>
            )}
          </form>
          <nav className="pestanas desliza" aria-label="Categorías">
            {carta.map((c) => (
              <button
                key={c.id}
                className={!buscando && c.id === categoriaId ? 'pestana activa' : 'pestana'}
                onClick={() => { setCategoriaId(c.id); setBuscar(''); }}
              >
                {c.nombre}
              </button>
            ))}
          </nav>

          <section className="lista">
            {buscando && !productos.length && <p className="tenue">No hay productos con “{buscar.trim()}”.</p>}
            {productos.map((p) => (
              <div key={p.id} className="producto">
                <FotoProducto producto={p} />
                <div className="crece">
                  <div className="negrita">{p.nombre}</div>
                  {p.promo?.dos_por_uno ? (
                    <div className="pequeno">
                      {dinero(p.precio)} <span className="ambar negrita">2x1</span>
                      <span className="tenue"> · {p.promo.nombre}</span>
                    </div>
                  ) : p.promo ? (
                    <div className="pequeno">
                      <s className="tenue">{dinero(p.precio)}</s> <span className="ambar negrita">{dinero(p.promo.precio)}</span>
                      <span className="tenue"> · {p.promo.nombre}</span>
                    </div>
                  ) : (
                    <div className="tenue pequeno">{dinero(p.precio)}</div>
                  )}
                </div>
                <button className="mas" aria-label={`Agregar ${p.nombre}`} onClick={() => agregar(p)}>
                  +
                </button>
              </div>
            ))}
          </section>
        </>
      )}

      <section className="hoja">
        {nuevos.length > 0 && (
          <>
            <div className="hoja-titulo">
              <span>NUEVO EN ESTA RONDA</span>
              <span>{dinero(totalNuevos)}</span>
            </div>
            {nuevos.map((x) => (
              <div key={x.clave} className="linea">
                <span className="contador-linea" role="group" aria-label={`Cantidad de ${x.nombre}`}>
                  <button className="cantidad" aria-label={`Quitar uno de ${x.nombre}`} onClick={() => quitar(x.clave)}>
                    {x.cantidad > 1 ? '−' : '🗑'}
                  </button>
                  <b>{x.cantidad}</b>
                  <button className="cantidad" aria-label={`Agregar otro ${x.nombre}`} onClick={() => sumar(x.clave)}>
                    +
                  </button>
                </span>
                <div className="crece">
                  <div>{x.nombre}</div>
                  <input
                    className="nota"
                    placeholder="Nota (sin hielo, doble…)"
                    aria-label={`Nota para ${x.nombre}`}
                    value={x.nota}
                    onChange={(e) => cambiarNota(x.clave, e.target.value)}
                  />
                </div>
                <span>{x.dos && x.cantidad > 1 && <span className="ambar pequeno">2x1 </span>}{dinero(totalLinea(x))}</span>
              </div>
            ))}
          </>
        )}

        <details className="enviados">
          <summary>
            Ya enviado · {cuenta.items.filter((i) => i.estado !== 'anulado').length} productos ·{' '}
            <strong>{dinero(cuenta.total)}</strong>
          </summary>
          {cuenta.items.map((i) => (
            <div key={i.id} className={i.estado === 'anulado' ? 'linea tachada' : 'linea'}>
              <span className="cantidad">{i.cantidad}</span>
              <div className="crece">
                {i.nombre}
                {i.nota && <div className="tenue pequeno">{i.nota}</div>}
              </div>
              <span className={`estado ${i.estado}`}>{ESTADOS[i.estado]}</span>
              {!puede('bartender') && (i.estado === 'pendiente' || (i.estado !== 'anulado' && puede('admin', 'cajero'))) && ['abierta', 'por_cobrar'].includes(cuenta.estado) && (
                <button className="boton borde chico rojo" aria-label={`Anular ${i.nombre}`} onClick={() => anular(i)}>
                  Anular
                </button>
              )}
            </div>
          ))}
        </details>

        {!cerrada && (
          <div className="fila">
            <button className="boton borde" onClick={pedirCuenta} disabled={nuevos.length > 0 || cuenta.total <= 0}>
              {puede('admin', 'cajero', 'bartender') ? 'Cobrar' : 'Pedir cuenta'}
            </button>
            <button className="boton principal crece" onClick={enviar} disabled={!nuevos.length || enviando}>
              {enviando ? 'Enviando…' : `Enviar a barra · ${dinero(totalNuevos)}`}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
