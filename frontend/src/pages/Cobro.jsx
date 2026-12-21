import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { getUsuario } from '../sesion.js';
import { dinero, METODOS, nombreMetodo } from '../formato.js';
import { comprobante, imprimir, imprimirCuenta } from '../imprimir.js';
import { abrirCajon } from '../cajon.js';
import { anularItem } from '../anular.js';
import Reabrir from '../Reabrir.jsx';

export default function Cobro() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [cuenta, setCuenta] = useState(null);
  const [propinaDada, setPropinaDada] = useState(''); // lo que de verdad dio el cliente; vacío = falta decirlo
  const [pagos, setPagos] = useState([{ metodo: 'efectivo', monto: '' }]);
  const [recibido, setRecibido] = useState('');
  const [error, setError] = useState('');
  const [cobrando, setCobrando] = useState(false);
  const [descuento, setDescuento] = useState(null); // formulario abierto: { tipo, valor, motivo }
  const [aparte, setAparte] = useState(null); // dividiendo por productos: { [item_id]: cantidad }
  const [devolucion, setDevolucion] = useState(null); // cuenta pagada: { item, cantidad, metodo, motivo }

  const cargar = useCallback(async () => {
    try {
      const { data } = await api.get(`/cuentas/${id}`);
      setCuenta(data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }, [id]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const subtotal = cuenta?.total ?? 0; // ya con descuentos y cortesías
  const sugerida = Math.round((subtotal * 0.1) / 100) * 100; // 10 % redondeado a $100
  const propina = Math.max(0, Math.round(Number(propinaDada) || 0));
  const totalPagar = subtotal + propina;
  const suma = pagos.reduce((s, p) => s + (Number(p.monto) || 0), 0);
  const pendiente = totalPagar - suma;
  const efectivo = pagos.filter((p) => p.metodo === 'efectivo').reduce((s, p) => s + (Number(p.monto) || 0), 0);
  const cambio = Number(recibido) - efectivo;

  // Si cambia lo consumido (descuento, cortesía, anulación), hay que volver a decir la propina
  useEffect(() => {
    setPropinaDada('');
  }, [subtotal]);

  // Con un solo medio de pago, el valor se llena solo con el total
  useEffect(() => {
    setPagos((prev) => (prev.length === 1 ? [{ ...prev[0], monto: String(totalPagar) }] : prev));
  }, [totalPagar]);

  function agregarMetodo(metodo) {
    // Si una sola línea ya cubre todo, elegir otro medio la cambia en vez de agregar una en $0
    setPagos((prev) =>
      prev.length === 1 && pendiente <= 0
        ? [{ ...prev[0], metodo }]
        : [...prev, { metodo, monto: String(Math.max(pendiente, 0)) }]
    );
  }

  function cambiarPago(i, campo, valor) {
    setPagos((prev) => prev.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)));
  }

  function quitarPago(i) {
    setPagos((prev) => prev.filter((_, j) => j !== i));
  }

  // Devuelven algo ya pagado (sellado): vuelve al inventario y la plata sale de la caja
  async function devolver(e) {
    e.preventDefault();
    const { item, cantidad, metodo, motivo } = devolucion;
    const valor = Number(cantidad) * item.precio_unit;
    if (!window.confirm(`¿Devolver ${cantidad} × ${item.nombre} y entregarle ${dinero(valor)} por ${nombreMetodo[metodo]}? Vuelve al inventario.`)) return;
    try {
      setCuenta((await api.post(`/cuentas/${id}/items/${item.id}/devolver`, { cantidad: Number(cantidad), metodo, motivo })).data);
      setDevolucion(null);
      setError('');
    } catch (err) {
      setError(mensajeError(err));
    }
  }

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

  async function cortesia(item) {
    const motivo = window.prompt(`¿Por qué "${item.nombre}" va de cortesía?`);
    if (!motivo?.trim()) return;
    try {
      setCuenta((await api.post(`/cuentas/${id}/items/${item.id}/cortesia`, { motivo })).data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  async function aplicarDescuento(e) {
    e.preventDefault();
    try {
      setCuenta((await api.put(`/cuentas/${id}/descuento`, descuento)).data);
      setDescuento(null);
      setError('');
    } catch (err) {
      setError(mensajeError(err));
    }
  }

  async function quitarDescuento() {
    try {
      setCuenta((await api.delete(`/cuentas/${id}/descuento`)).data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  // Partes iguales: N pagos del mismo valor (los pesos que sobran van en el primero)
  function partesIguales(n) {
    const parte = Math.floor(totalPagar / n);
    setPagos(Array.from({ length: n }, (_, i) => ({ metodo: 'efectivo', monto: String(i === 0 ? totalPagar - parte * (n - 1) : parte) })));
  }

  // Por productos: lo elegido pasa a una cuenta aparte, que se cobra primero
  async function pasarAparte() {
    const items = Object.entries(aparte).filter(([, k]) => k > 0).map(([item_id, cantidad]) => ({ item_id: Number(item_id), cantidad }));
    try {
      const { data } = await api.post(`/cuentas/${id}/dividir`, { items });
      setAparte(null);
      navigate(`/cobro/${data.id}`);
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  async function confirmar() {
    setCobrando(true);
    setError('');
    try {
      const validos = pagos.filter((p) => Number(p.monto) > 0).map((p) => ({ metodo: p.metodo, monto: Number(p.monto) }));
      const { data } = await api.post(`/cuentas/${id}/pagar`, { propina, pagos: validos });
      imprimir(comprobante(data, getUsuario()?.nombre));
      if (validos.some((p) => p.metodo === 'efectivo')) abrirCajon(); // con Nequi, tarjeta, etc. no se abre
      // Quedan otras cuentas en la mesa: se cobran en el orden que sea, y la mesa se libera con la última
      if (data.quedan?.length) {
        const faltan = data.quedan.map((c) => `${c.principal ? 'Mesa' : c.nombre_cliente} (${dinero(c.total)})`).join(', ');
        navigate(`/cuenta/${data.quedan[0].id}`, { replace: true, state: { aviso: `✓ Cobrado. Para cerrar la mesa falta cobrar: ${faltan}` } });
      } else navigate('/mesas', { replace: true });
    } catch (e) {
      setError(mensajeError(e));
      setCobrando(false);
    }
  }

  if (!cuenta) {
    return (
      <main className="pantalla">
        <p className={error ? 'error' : 'tenue'}>{error || 'Cargando…'}</p>
      </main>
    );
  }

  const destino = cuenta.mesa_nombre ? [`Mesa ${cuenta.mesa_nombre}`, cuenta.nombre_cliente].filter(Boolean).join(' · ') : cuenta.nombre_cliente;
  const items = cuenta.items.filter((i) => i.estado !== 'anulado');
  const cerrada = !['abierta', 'por_cobrar'].includes(cuenta.estado);
  const noAnula = getUsuario()?.rol === 'bartender'; // el auxiliar de barra hace todo lo de caja menos anular productos
  const devuelve = cuenta.estado === 'pagada' && !noAnula; // devoluciones: solo caja y admin

  return (
    <main className="pantalla">
      <header className="encabezado">
        <button className="redondo" aria-label="Volver" onClick={() => navigate(`/cuenta/${id}`)}>
          ‹
        </button>
        <div className="crece">
          <h1 className="titulo">Cobrar · {destino}</h1>
          <div className="tenue pequeno">
            {cuenta.salon_nombre} · {items.length} productos · Mesero: <b>{cuenta.mesero_nombre ?? '—'}</b>
          </div>
        </div>
      </header>

      <button className="boton borde chico izquierda" onClick={() => imprimirCuenta(cuenta, api)}>
        🖨 Imprimir cuenta
      </button>

      {error && <p className="error" role="alert">{error}</p>}
      {cerrada && <p className="aviso">Esta cuenta ya está cerrada ({cuenta.estado}).</p>}
      {cuenta.estado === 'por_cobrar' && <Reabrir cuenta={cuenta} alReabrir={() => navigate(`/cuenta/${id}`, { replace: true })} />}

      <section className="tarjeta">
        {items.map((i) => (
          <div key={i.id} className="fila-precio">
            <span>
              {i.cantidad} × {i.nombre}
              {i.cortesia_motivo && <span className="ambar pequeno"> · cortesía: {i.cortesia_motivo}</span>}
              {!i.cortesia_motivo && i.nota && <span className="tenue pequeno"> · {i.nota}</span>}
            </span>
            {devuelve && i.precio_unit > 0 && (
              <button className="boton borde chico" onClick={() => setDevolucion({ item: i, cantidad: '1', metodo: cuenta.pagos[0]?.metodo ?? 'efectivo', motivo: '' })}>
                Devolver
              </button>
            )}
            {aparte ? (
              <span className="fila" role="group" aria-label={`Cuántos ${i.nombre} pasan a la cuenta aparte`}>
                <button className="cantidad" aria-label="Uno menos" onClick={() => setAparte({ ...aparte, [i.id]: Math.max((aparte[i.id] ?? 0) - 1, 0) })}>
                  −
                </button>
                <span className={aparte[i.id] ? 'negrita ambar' : 'tenue'}>{aparte[i.id] ?? 0}</span>
                <button className="cantidad" aria-label="Uno más" onClick={() => setAparte({ ...aparte, [i.id]: Math.min((aparte[i.id] ?? 0) + 1, i.cantidad) })}>
                  +
                </button>
              </span>
            ) : (
              <span className="fila">
                {i.precio_unit === 0 && i.precio_lista > 0 && <s className="tenue pequeno">{dinero(i.cantidad * i.precio_lista)}</s>}
                {dinero(i.cantidad * i.precio_unit)}
                {!cerrada && i.precio_unit > 0 && (
                  <button className="enlace" aria-label={`Cortesía: ${i.nombre}`} title="Dar de cortesía" onClick={() => cortesia(i)}>
                    🎁
                  </button>
                )}
                {!cerrada && !noAnula && (
                  <button className="boton borde chico rojo" aria-label={`Anular ${i.nombre}`} onClick={() => anular(i)}>
                    Anular
                  </button>
                )}
              </span>
            )}
          </div>
        ))}
        {aparte && (
          <div className="fila">
            <button className="boton principal chico" disabled={!Object.values(aparte).some((k) => k > 0)} onClick={pasarAparte}>
              Pasar a cuenta aparte
              {Object.values(aparte).some((k) => k > 0) &&
                ` · ${dinero(items.reduce((s, i) => s + (aparte[i.id] ?? 0) * i.precio_unit, 0))}`}
            </button>
            <button className="enlace" onClick={() => setAparte(null)}>Cancelar</button>
          </div>
        )}
        {devolucion && (
          <form className="formulario" onSubmit={devolver} aria-label="Devolución">
            <span className="negrita">Devolver {devolucion.item.nombre}</span>
            <div className="fila">
              {devolucion.item.cantidad > 1 && (
                <>
                  <label htmlFor="dev-cantidad">Cuántos</label>
                  <input id="dev-cantidad" className="campo numero" type="number" min="1" max={devolucion.item.cantidad} inputMode="numeric"
                    value={devolucion.cantidad} onChange={(e) => setDevolucion({ ...devolucion, cantidad: e.target.value })} />
                </>
              )}
              <label className="oculto" htmlFor="dev-metodo">Cómo se le devuelve la plata</label>
              <select id="dev-metodo" className="campo" value={devolucion.metodo} onChange={(e) => setDevolucion({ ...devolucion, metodo: e.target.value })}>
                {METODOS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              </select>
            </div>
            <label className="oculto" htmlFor="dev-motivo">Motivo</label>
            <input id="dev-motivo" className="campo" placeholder="Motivo (la devolvieron sellada…)" value={devolucion.motivo}
              onChange={(e) => setDevolucion({ ...devolucion, motivo: e.target.value })} />
            <div className="fila">
              <button className="boton principal chico" disabled={!devolucion.motivo.trim() || !(Number(devolucion.cantidad) >= 1) || Number(devolucion.cantidad) > devolucion.item.cantidad}>
                Devolver {dinero(Number(devolucion.cantidad) * devolucion.item.precio_unit)}
              </button>
              <button type="button" className="enlace" onClick={() => setDevolucion(null)}>Cancelar</button>
            </div>
          </form>
        )}
        {cuenta.pagos.filter((p) => p.monto < 0).map((p, k) => (
          <div key={k} className="fila-precio ambar pequeno">
            <span>Devuelto por {nombreMetodo[p.metodo]}</span>
            <span>{dinero(p.monto)}</span>
          </div>
        ))}
        <hr />
        <div className="fila-precio tenue">
          <span>Consumo</span>
          <span>{dinero(cuenta.subtotal)}</span>
        </div>
        {cuenta.descuento > 0 && (
          <div className="fila-precio ambar">
            <span>
              Descuento {cuenta.descuento_tipo === 'porcentaje' && `${cuenta.descuento_valor}% `}· {cuenta.descuento_motivo}
              {!cerrada && (
                <button className="enlace" onClick={quitarDescuento}>
                  Quitar
                </button>
              )}
            </span>
            <span>−{dinero(cuenta.descuento)}</span>
          </div>
        )}
        {!cerrada && !cuenta.descuento && !descuento && (
          <button className="enlace izquierda" onClick={() => setDescuento({ tipo: 'porcentaje', valor: '', motivo: '' })}>
            + Descuento a la cuenta
          </button>
        )}
        {descuento && (
          <form className="formulario descuento" onSubmit={aplicarDescuento}>
            <div className="pestanas">
              {[['porcentaje', '%'], ['valor', '$ valor']].map(([v, t]) => (
                <button type="button" key={v} className={descuento.tipo === v ? 'chip activo' : 'chip'} onClick={() => setDescuento({ ...descuento, tipo: v })}>
                  {t}
                </button>
              ))}
            </div>
            <div className="fila">
              <label className="oculto" htmlFor="desc-valor">{descuento.tipo === 'porcentaje' ? 'Porcentaje' : 'Valor'}</label>
              <input
                id="desc-valor"
                className="campo numero"
                type="number"
                min="1"
                max={descuento.tipo === 'porcentaje' ? 100 : undefined}
                inputMode="numeric"
                placeholder={descuento.tipo === 'porcentaje' ? '%' : '$'}
                value={descuento.valor}
                onChange={(e) => setDescuento({ ...descuento, valor: e.target.value })}
                autoFocus
              />
              <label className="oculto" htmlFor="desc-motivo">Motivo</label>
              <input
                id="desc-motivo"
                className="campo"
                placeholder="Motivo (cliente frecuente, error…)"
                value={descuento.motivo}
                onChange={(e) => setDescuento({ ...descuento, motivo: e.target.value })}
              />
            </div>
            <div className="fila">
              <button className="boton principal chico" disabled={!(Number(descuento.valor) > 0) || !descuento.motivo.trim()}>
                Aplicar
              </button>
              <button type="button" className="enlace" onClick={() => setDescuento(null)}>
                Cancelar
              </button>
            </div>
          </form>
        )}
        <div className="fila-precio tenue">
          <span>Subtotal</span>
          <span>{dinero(subtotal)}</span>
        </div>
        {!cerrada && (
          <>
            <div className="fila-precio">
              <label htmlFor="propina" className="negrita">¿Cuánto dieron de propina?</label>
              <input
                id="propina"
                className="campo monto"
                type="number"
                inputMode="numeric"
                min="0"
                placeholder="$"
                value={propinaDada}
                onChange={(e) => setPropinaDada(e.target.value)}
              />
            </div>
            <div className="fila">
              {sugerida > 0 && (
                <button className={propinaDada === String(sugerida) ? 'chip activo' : 'chip'} onClick={() => setPropinaDada(String(sugerida))}>
                  10 % · {dinero(sugerida)}
                </button>
              )}
              <button className={propinaDada === '0' ? 'chip activo' : 'chip'} onClick={() => setPropinaDada('0')}>
                Sin propina
              </button>
            </div>
          </>
        )}
        <div className="fila-precio total">
          <span>Total</span>
          <span>{dinero(totalPagar)}</span>
        </div>
      </section>

      {!cerrada && (
        <>
          <div className="dividir">
            <span className="tenue pequeno">Dividir:</span>
            {[2, 3, 4].map((n) => (
              <button key={n} className="chip" onClick={() => partesIguales(n)} aria-label={`En ${n} partes iguales`}>
                ÷ {n}
              </button>
            ))}
            <button className="chip" onClick={() => setAparte(aparte ? null : {})} aria-pressed={Boolean(aparte)}>
              Por productos
            </button>
          </div>
          <h2 className="subtitulo">MEDIO DE PAGO</h2>
          <div className="metodos">
            {METODOS.map(([valor, nombre]) => (
              <button key={valor} className="boton borde" onClick={() => agregarMetodo(valor)}>
                + {nombre}
              </button>
            ))}
          </div>

          <section className="tarjeta">
            {pagos.map((p, i) => (
              <div key={i} className="fila-precio">
                <label htmlFor={`pago-${i}`}>{nombreMetodo[p.metodo]}</label>
                <span className="fila">
                  <input
                    id={`pago-${i}`}
                    className="campo monto"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    value={p.monto}
                    onChange={(e) => cambiarPago(i, 'monto', e.target.value)}
                  />
                  {pagos.length > 1 && (
                    <button className="enlace" aria-label="Quitar medio de pago" onClick={() => quitarPago(i)}>
                      ✕
                    </button>
                  )}
                </span>
              </div>
            ))}
            <div className={pendiente === 0 ? 'fila-precio ok' : 'fila-precio rojo'}>
              <span>{pendiente >= 0 ? 'Pendiente' : 'Sobra'}</span>
              <span>{dinero(Math.abs(pendiente))}</span>
            </div>
            {efectivo > 0 && (
              <div className="fila-precio tenue">
                <label htmlFor="recibido">Efectivo recibido (para calcular cambio)</label>
                <input
                  id="recibido"
                  className="campo monto"
                  type="number"
                  inputMode="numeric"
                  value={recibido}
                  onChange={(e) => setRecibido(e.target.value)}
                />
              </div>
            )}
            {efectivo > 0 && Number(recibido) > 0 && (
              <div className="fila-precio">
                <span>Cambio</span>
                <strong>{cambio >= 0 ? dinero(cambio) : 'Falta efectivo'}</strong>
              </div>
            )}
          </section>

          <div className="pie">
            <button className="boton principal ancho" onClick={confirmar} disabled={propinaDada === '' || pendiente !== 0 || cobrando || !items.length}>
              {cobrando ? 'Cobrando…' : propinaDada === '' ? 'Falta indicar la propina' : 'Confirmar pago y liberar mesa'}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
