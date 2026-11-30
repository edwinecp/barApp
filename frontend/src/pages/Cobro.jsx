import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { getUsuario } from '../sesion.js';
import { dinero } from '../formato.js';

const METODOS = [
  ['efectivo', 'Efectivo'],
  ['tarjeta', 'Tarjeta'],
  ['nequi', 'Nequi'],
  ['daviplata', 'Daviplata'],
  ['transferencia', 'Transferencia'],
];
const nombreMetodo = Object.fromEntries(METODOS);

export default function Cobro() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [cuenta, setCuenta] = useState(null);
  const [conPropina, setConPropina] = useState(true);
  const [pagos, setPagos] = useState([{ metodo: 'efectivo', monto: '' }]);
  const [recibido, setRecibido] = useState('');
  const [error, setError] = useState('');
  const [cobrando, setCobrando] = useState(false);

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

  const subtotal = cuenta?.total ?? 0;
  const propina = conPropina ? Math.round((subtotal * 0.1) / 100) * 100 : 0; // 10 % redondeado a $100
  const totalPagar = subtotal + propina;
  const suma = pagos.reduce((s, p) => s + (Number(p.monto) || 0), 0);
  const pendiente = totalPagar - suma;
  const efectivo = pagos.filter((p) => p.metodo === 'efectivo').reduce((s, p) => s + (Number(p.monto) || 0), 0);
  const cambio = Number(recibido) - efectivo;

  // Con un solo medio de pago, el valor se llena solo con el total
  useEffect(() => {
    setPagos((prev) => (prev.length === 1 ? [{ ...prev[0], monto: String(totalPagar) }] : prev));
  }, [totalPagar]);

  function agregarMetodo(metodo) {
    setPagos((prev) => [...prev, { metodo, monto: String(Math.max(pendiente, 0)) }]);
  }

  function cambiarPago(i, campo, valor) {
    setPagos((prev) => prev.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)));
  }

  function quitarPago(i) {
    setPagos((prev) => prev.filter((_, j) => j !== i));
  }

  async function anular(item) {
    const motivo = window.prompt(`¿Por qué se anula "${item.nombre}"?`);
    if (!motivo?.trim()) return;
    try {
      const { data } = await api.post(`/cuentas/${id}/items/${item.id}/anular`, { motivo });
      setCuenta(data);
    } catch (e) {
      setError(mensajeError(e));
    }
  }

  async function confirmar() {
    setCobrando(true);
    setError('');
    try {
      await api.post(`/cuentas/${id}/pagar`, {
        propina,
        pagos: pagos.filter((p) => Number(p.monto) > 0).map((p) => ({ metodo: p.metodo, monto: Number(p.monto) })),
      });
      navigate('/mesas', { replace: true });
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

  const destino = cuenta.mesa_nombre ? `Mesa ${cuenta.mesa_nombre}` : cuenta.nombre_cliente;
  const items = cuenta.items.filter((i) => i.estado !== 'anulado');
  const cerrada = !['abierta', 'por_cobrar'].includes(cuenta.estado);

  return (
    <main className="pantalla">
      <header className="encabezado">
        <button className="redondo" aria-label="Volver" onClick={() => navigate(`/cuenta/${id}`)}>
          ‹
        </button>
        <div className="crece">
          <h1 className="titulo">Cobrar · {destino}</h1>
          <div className="tenue pequeno">
            {cuenta.salon_nombre} · {items.length} productos · {getUsuario()?.nombre}
          </div>
        </div>
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {cerrada && <p className="aviso">Esta cuenta ya está cerrada ({cuenta.estado}).</p>}

      <section className="tarjeta">
        {items.map((i) => (
          <div key={i.id} className="fila-precio">
            <span>
              {i.cantidad} × {i.nombre}
            </span>
            <span className="fila">
              {dinero(i.cantidad * i.precio_unit)}
              {!cerrada && (
                <button className="enlace" aria-label={`Anular ${i.nombre}`} onClick={() => anular(i)}>
                  ✕
                </button>
              )}
            </span>
          </div>
        ))}
        <hr />
        <div className="fila-precio tenue">
          <span>Subtotal</span>
          <span>{dinero(subtotal)}</span>
        </div>
        <label className="fila-precio tenue">
          <span>
            <input type="checkbox" checked={conPropina} onChange={(e) => setConPropina(e.target.checked)} /> Propina
            sugerida 10 %
          </span>
          <span>{dinero(propina)}</span>
        </label>
        <div className="fila-precio total">
          <span>Total</span>
          <span>{dinero(totalPagar)}</span>
        </div>
      </section>

      {!cerrada && (
        <>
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
            <button className="boton principal ancho" onClick={confirmar} disabled={pendiente !== 0 || cobrando || subtotal <= 0}>
              {cobrando ? 'Cobrando…' : 'Confirmar pago y liberar mesa'}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
