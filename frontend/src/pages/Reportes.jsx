import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { getUsuario, puede } from '../sesion.js';
import { imprimir, inventario, netoPeriodo, ventasProducto } from '../imprimir.js';
import { dinero, existencias, fechaCorta, nocheDe, nombreMetodo, paginar, sumarDias } from '../formato.js';
import Paginador from '../Paginador.jsx';

const TIPO_DESCUENTO = { descuento: 'Descuentos a cuentas', cortesia: 'Cortesías', promo: 'Promociones y 2x1' };


function rango(periodo) {
  const hoy = nocheDe(Date.now());
  if (periodo === 'ayer') return [sumarDias(hoy, -1), sumarDias(hoy, -1)];
  if (periodo === 'semana') return [sumarDias(hoy, -6), hoy];
  if (periodo === 'mes') return [`${hoy.slice(0, 8)}01`, hoy];
  return [hoy, hoy];
}

// CSV con punto y coma y BOM: Excel en español lo abre bien, con tildes
function descargarCSV(nombre, filas, columnas) {
  const celda = (v) => (typeof v === 'string' && /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : (v ?? ''));
  const texto = [columnas.map(([t]) => t), ...filas.map((f) => columnas.map(([, fn]) => fn(f)))].map((l) => l.map(celda).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + texto], { type: 'text/csv;charset=utf-8' }));
  a.download = `${nombre}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000); // revocar enseguida cancela la descarga en algunos navegadores
}

export default function Reportes() {
  const [periodo, setPeriodo] = useState('semana');
  const [desde, setDesde] = useState(() => rango('semana')[0]);
  const [hasta, setHasta] = useState(() => rango('semana')[1]);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    if (!desde || !hasta) return;
    try {
      setDatos((await api.get('/reportes', { params: { desde, hasta } })).data);
      setError('');
    } catch (e) {
      setError(mensajeError(e));
    }
  }, [desde, hasta]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  function elegir(p) {
    setPeriodo(p);
    if (p !== 'rango') [setDesde, setHasta].forEach((f, i) => f(rango(p)[i]));
  }

  const sufijo = desde === hasta ? desde : `${desde}_a_${hasta}`;

  return (
    <main className="pantalla reportes">
      <header className="encabezado">
        <Link to={puede('admin') ? '/admin' : '/mesas'} className="redondo" aria-label="Volver">‹</Link>
        <div className="crece">
          <h1 className="titulo">Reportes</h1>
          <p className="subtitulo">
            {desde === hasta ? `Noche del ${fechaCorta(desde)}` : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`}
            {puede('cajero') && ' · tus turnos'}
          </p>
        </div>
      </header>

      <nav className="pestanas desliza" aria-label="Período">
        {[['hoy', 'Hoy'], ['ayer', 'Ayer'], ['semana', '7 días'], ['mes', 'Este mes'], ['rango', 'Rango']].map(([p, t]) => (
          <button key={p} className={periodo === p ? 'pestana activa' : 'pestana'} onClick={() => elegir(p)}>
            {t}
          </button>
        ))}
      </nav>
      {periodo === 'rango' && (
        <div className="fila">
          <label className="oculto" htmlFor="desde">Desde</label>
          <input id="desde" className="campo" type="date" value={desde} max={hasta} onChange={(e) => setDesde(e.target.value)} />
          <span className="tenue">a</span>
          <label className="oculto" htmlFor="hasta">Hasta</label>
          <input id="hasta" className="campo" type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />
        </div>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {datos?.neto.length > 0 && (
        <GananciaNoches
          noches={datos.neto}
          sufijo={sufijo}
          periodo={desde === hasta ? `Noche del ${fechaCorta(desde)}` : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`}
        />
      )}
      {datos?.ventas_producto.length > 0 && (
        <VentasProducto
          filas={datos.ventas_producto}
          sufijo={sufijo}
          periodo={desde === hasta ? `Noche del ${fechaCorta(desde)}` : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`}
        />
      )}
      {datos && !datos.turnos.length && <p className="aviso">No hay turnos en este período.</p>}
      {datos && datos.turnos.length > 0 && <Contenido d={datos} sufijo={sufijo} />}
      {datos && (
        <MovimientoInventario
          d={datos}
          sufijo={sufijo}
          periodo={desde === hasta ? `Noche del ${fechaCorta(desde)}` : `${fechaCorta(desde)} – ${fechaCorta(hasta)}`}
        />
      )}
    </main>
  );
}

// Ganancia por noche: venta (sin propinas) − nómina pagada = neto recibido. La barra es la venta de la noche,
// partida en lo que quedó (neto, ámbar) y lo que se fue en nómina (gris)
function GananciaNoches({ noches, sufijo, periodo }) {
  const suma = (k) => noches.reduce((t, n) => t + n[k], 0);
  const neto = suma('neto');
  const max = Math.max(...noches.map((n) => n.ventas), 1);
  const titulo = (n) => fechaCorta(n.noche);
  return (
    <Seccion
      titulo="Ganancia por noche"
      csv={() => descargarCSV(`ganancia_${sufijo}`, noches, [
        ['Noche', (n) => n.noche], ['Cobrado', (n) => n.cobrado], ['Propinas', (n) => n.propinas],
        ['Venta', (n) => n.ventas], ['Nómina y otros gastos', (n) => n.nomina], ['Neto', (n) => n.neto],
        ['Datáfono (al dueño)', (n) => n.datafono], ['Entrega cajero', (n) => n.neto - n.datafono],
      ])}
      imprimir={() => imprimir(netoPeriodo({ periodo, quien: getUsuario()?.nombre, noches: noches.map((n) => ({ ...n, titulo: titulo(n) })) }))}
    >
      <section className="indicadores" aria-label="Resumen de ganancia">
        <Indicador titulo="Venta" valor={dinero(suma('ventas'))} detalle={`Sin ${dinero(suma('propinas'))} de propinas`} />
        <Indicador titulo="Nómina y otros gastos" valor={dinero(suma('nomina'))} detalle="Sin propinas" />
        <Indicador titulo="Neto del negocio" valor={dinero(neto)} detalle={`Venta − nómina y gastos · entrega cajero ${dinero(neto - suma('datafono'))}`} alerta={neto < 0} />
        <Indicador titulo="Promedio por noche" valor={dinero(Math.round(neto / noches.length))} detalle={`${noches.length} ${noches.length === 1 ? 'noche' : 'noches'}`} />
      </section>
      <div className="leyenda pequeno tenue" aria-hidden="true">
        <span><i className="muestra neto" /> Neto</span>
        <span><i className="muestra nomina" /> Nómina y gastos</span>
      </div>
      <div className="grafico">
        {noches.map((n) => (
          <div key={n.noche} className="grafico-fila" title={`${titulo(n)}: venta ${dinero(n.ventas)} − nómina y gastos ${dinero(n.nomina)} = ${dinero(n.neto)}`}>
            <div className="grafico-etiqueta">
              <span>{titulo(n)}</span>
              <span className={n.neto < 0 ? 'negrita rojo' : 'negrita'}>{dinero(n.neto)}</span>
            </div>
            <div className="grafico-pista ganancia">
              <div className="grafico-relleno" style={{ width: `${(Math.max(n.neto, 0) / max) * 100}%` }} />
              <div className="grafico-relleno nomina" style={{ width: `${(Math.min(n.nomina, Math.max(n.ventas, 0)) / max) * 100}%` }} />
            </div>
            <div className="tenue pequeno">
              Venta {dinero(n.ventas)} · Nómina y gastos {dinero(n.nomina)}
              {n.datafono > 0 && ` · Datáfono ${dinero(n.datafono)} · Entrega cajero ${dinero(n.neto - n.datafono)}`}
            </div>
          </div>
        ))}
      </div>
    </Seccion>
  );
}

function Contenido({ d, sufijo }) {
  const [verPor, setVerPor] = useState('valor');
  const ventas = d.turnos.reduce((s, t) => s + t.ventas, 0);
  const cuentas = d.turnos.reduce((s, t) => s + t.cuentas, 0);
  const propinas = d.turnos.reduce((s, t) => s + t.propinas, 0);
  const difCaja = d.turnos.reduce((s, t) => s + (t.dif_caja ?? 0), 0);
  const difInv = d.turnos.reduce((s, t) => s + (t.dif_inventario ?? 0), 0);
  const conCosto = d.productos.filter((p) => p.con_costo);
  const ventasConCosto = conCosto.reduce((s, p) => s + p.valor, 0);
  // Margen después de los descuentos a cuentas (las cortesías y promos ya vienen a menor precio en cada venta)
  const descuentosCuenta = d.turnos.reduce((s, t) => s + t.descuentos, 0);
  const margen = ventasConCosto - conCosto.reduce((s, p) => s + p.costo, 0) - descuentosCuenta;
  const pct = (m, v) => (v ? Math.round((m / v) * 100) : 0);
  const margenes = conCosto.map((p) => ({ ...p, margen: p.valor - p.costo, pct: pct(p.valor - p.costo, p.valor) })).sort((a, b) => b.pct - a.pct);

  // Horas en orden de la noche: 6 p. m. → 5 a. m.
  const horas = [...d.por_hora].sort((a, b) => ((a.hora + 18) % 24) - ((b.hora + 18) % 24));
  const etiquetaHora = (h) => `${h % 12 || 12} ${h < 12 ? 'a. m.' : 'p. m.'}`;

  return (
    <>
      <section className="indicadores" aria-label="Resumen">
        <Indicador titulo="Ventas" valor={dinero(ventas)} detalle={`${d.turnos.length} ${d.turnos.length === 1 ? 'noche' : 'noches'} · ${cuentas} cuentas`} />
        <Indicador titulo="Ticket promedio" valor={dinero(cuentas ? ventas / cuentas : 0)} detalle={`Propinas ${dinero(propinas)}${descuentosCuenta ? ` · descuentos ${dinero(descuentosCuenta)}` : ""}`} />
        <Indicador
          titulo="Margen bruto"
          valor={dinero(margen)}
          detalle={ventasConCosto < ventas ? `${pct(margen, ventasConCosto)}% · sobre lo que tiene costo` : `${pct(margen, ventas)}% de las ventas`}
        />
        <Indicador
          titulo="Fugas"
          valor={dinero(Math.max(-difCaja, 0) + Math.max(-difInv, 0))}
          detalle={`Caja ${dinero(difCaja)} · Inventario ${dinero(difInv)}`}
          alerta={difCaja < 0 || difInv < 0}
        />
      </section>

      <Seccion
        titulo="Ventas por noche"
        csv={() => descargarCSV(`ventas_por_noche_${sufijo}`, d.turnos, [
          ['Noche', (t) => t.noche], ['Turno', (t) => t.id], ['Cajero', (t) => t.cajero], ['Ventas', (t) => t.ventas], ['Cuentas', (t) => t.cuentas],
          ['Propinas', (t) => t.propinas], ['Diferencia caja', (t) => t.dif_caja ?? ''], ['Diferencia inventario', (t) => t.dif_inventario ?? ''],
        ])}
      >
        <Barras
          items={[...d.turnos].reverse().map((t) => ({
            clave: t.id,
            etiqueta: fechaCorta(t.noche),
            valor: t.ventas,
            detalle: `${t.cuentas} cuentas${t.dif_caja ? ` · caja ${dinero(t.dif_caja)}` : ''}${t.cerrado_en ? '' : ' · abierto'}`,
          }))}
        />
      </Seccion>

      <Seccion
        titulo="Ventas por hora"
        csv={() => descargarCSV(`ventas_por_hora_${sufijo}`, horas, [['Hora', (h) => `${h.hora}:00`], ['Ventas', (h) => h.ventas]])}
      >
        <Barras items={horas.map((h) => ({ clave: h.hora, etiqueta: etiquetaHora(h.hora), valor: h.ventas }))} />
      </Seccion>

      <div className="dos-columnas">
        <Seccion titulo="Por salón" csv={() => descargarCSV(`ventas_por_salon_${sufijo}`, d.por_salon, [['Salón', (s) => s.nombre], ['Ventas', (s) => s.ventas]])}>
          <Barras items={d.por_salon.map((s) => ({ clave: s.nombre, etiqueta: s.nombre, valor: s.ventas }))} />
        </Seccion>
        <Seccion
          titulo="Por medio de pago"
          csv={() => descargarCSV(`medios_de_pago_${sufijo}`, d.por_medio, [['Medio', (m) => nombreMetodo[m.metodo]], ['Cobrado', (m) => m.cobrado], ['Propinas', (m) => m.propinas]])}
        >
          <Barras
            items={d.por_medio.map((m) => ({
              clave: m.metodo,
              etiqueta: nombreMetodo[m.metodo],
              valor: m.cobrado,
              detalle: m.propinas ? `incluye ${dinero(m.propinas)} de propinas` : '',
            }))}
          />
        </Seccion>
      </div>

      <Seccion
        titulo="Productos más vendidos"
        csv={() => descargarCSV(`productos_${sufijo}`, d.productos, [
          ['Producto', (p) => p.nombre], ['Cantidad', (p) => p.cantidad], ['Ventas', (p) => p.valor], ['Costo', (p) => p.costo ?? ''],
          ['Margen', (p) => (p.con_costo ? p.valor - p.costo : '')],
        ])}
        extra={
          <div className="pestanas">
            {[['valor', 'Por plata'], ['cantidad', 'Por cantidad']].map(([v, t]) => (
              <button key={v} className={verPor === v ? 'chip activo' : 'chip'} onClick={() => setVerPor(v)}>{t}</button>
            ))}
          </div>
        }
      >
        <Barras
          formato={verPor === 'valor' ? dinero : (n) => `${n} und.`}
          items={[...d.productos].sort((a, b) => b[verPor] - a[verPor]).slice(0, 10).map((p) => ({
            clave: p.nombre,
            etiqueta: p.nombre,
            valor: p[verPor],
            detalle: verPor === 'valor' ? `${p.cantidad} vendidos` : dinero(p.valor),
          }))}
        />
      </Seccion>

      {margenes.length > 0 && (
        <div className="dos-columnas">
          <Seccion titulo="Mayor margen">
            <ListaMargen items={margenes.slice(0, 5)} />
          </Seccion>
          <Seccion titulo="Menor margen">
            <ListaMargen items={margenes.slice(-5).reverse()} />
          </Seccion>
        </div>
      )}

      <Seccion
        titulo="Meseros"
        csv={() => descargarCSV(`meseros_${sufijo}`, d.meseros, [['Mesero', (m) => m.nombre], ['Ventas', (m) => m.ventas], ['Cuentas', (m) => m.cuentas], ['Propinas', (m) => m.propinas]])}
      >
        <Barras
          items={d.meseros.map((m) => ({
            clave: m.nombre,
            etiqueta: m.nombre,
            valor: m.ventas,
            detalle: `${m.cuentas} cuentas · propinas ${dinero(m.propinas)}`,
          }))}
        />
      </Seccion>

      <Seccion
        titulo="Nómina"
        csv={() => descargarCSV(`nomina_${sufijo}`, d.nomina, [
          ['Persona', (n) => n.nombre], ['Cargo', (n) => n.cargo ?? n.rol], ['Noches', (n) => n.noches], ['Pago', (n) => n.pago],
          ['Propinas', (n) => n.propinas], ['Total', (n) => n.total],
        ])}
      >
        {d.nomina.length > 0 && (
          <p className="tenue pequeno">Total pagado {dinero(d.nomina.reduce((s, n) => s + n.total, 0))}</p>
        )}
        {!d.nomina.length && <p className="tenue pequeno">No se ha liquidado a nadie en estas fechas.</p>}
        {d.nomina.length > 0 && (
          <Barras
            items={d.nomina.map((n) => ({
              clave: n.id,
              etiqueta: n.nombre,
              valor: n.total,
              detalle: `${n.noches} ${n.noches === 1 ? 'noche' : 'noches'}${n.propinas ? ` · incluye ${dinero(n.propinas)} de propinas` : ''}`,
            }))}
          />
        )}
      </Seccion>

      <Seccion
        titulo="Diferencias de caja"
        csv={() => descargarCSV(`diferencias_caja_${sufijo}`, d.caja, [
          ['Noche', (c) => c.noche], ['Turno', (c) => c.turno_id], ['Medio', (c) => nombreMetodo[c.metodo]], ['Esperado', (c) => c.esperado],
          ['Contado', (c) => c.contado], ['Diferencia', (c) => c.diferencia],
        ])}
      >
        {!d.caja.length && <p className="tenue pequeno">Todas las cajas cuadraron.</p>}
        {d.caja.map((c) => (
          <div key={`${c.turno_id}-${c.metodo}`} className="fila-precio pequeno renglon">
            <span>
              {fechaCorta(c.noche)} · {nombreMetodo[c.metodo]}
              <br />
              <span className="tenue">esperado {dinero(c.esperado)} · contado {dinero(c.contado)}</span>
            </span>
            <span className={c.diferencia < 0 ? 'rojo negrita' : 'ambar negrita'}>{dinero(c.diferencia)}</span>
          </div>
        ))}
      </Seccion>

      <Seccion
        titulo="Diferencias de inventario (conteos)"
        csv={() => descargarCSV(`diferencias_inventario_${sufijo}`, d.inventario, [
          ['Noche', (i) => i.noche], ['Turno', (i) => i.turno_id], ['Producto', (i) => i.nombre], ['Diferencia', (i) => i.diferencia],
          ['Unidad', (i) => i.unidad], ['Valor', (i) => i.valor],
        ])}
      >
        {!d.inventario.length && <p className="tenue pequeno">Los conteos cuadraron (o no se contó).</p>}
        {d.inventario.map((i) => (
          <div key={`${i.turno_id}-${i.nombre}`} className="fila-precio pequeno renglon">
            <span>
              {i.nombre}
              <br />
              <span className="tenue">
                {fechaCorta(i.noche)} · {i.diferencia < 0 ? 'faltan' : 'sobran'} {existencias(Math.abs(i.diferencia), i.unidad, i.contenido)}
              </span>
            </span>
            <span className={i.valor < 0 ? 'rojo negrita' : 'ambar negrita'}>{dinero(i.valor)}</span>
          </div>
        ))}
      </Seccion>

      <Seccion
        titulo="Descuentos y cortesías"
        csv={() => descargarCSV(`descuentos_${sufijo}`, d.descuentos, [
          ['Fecha', (x) => (x.fecha ? new Date(x.fecha).toLocaleString('es-CO') : '')], ['Turno', (x) => x.turno_id], ['Tipo', (x) => TIPO_DESCUENTO[x.tipo]],
          ['Producto', (x) => x.producto ?? ''], ['Cantidad', (x) => x.cantidad ?? ''], ['Valor', (x) => x.valor], ['Motivo / promo', (x) => x.motivo], ['Quién', (x) => x.por ?? ''],
        ])}
      >
        {!d.descuentos.length && <p className="tenue pequeno">No hubo descuentos, cortesías ni promociones.</p>}
        {d.descuentos.length > 0 && (
          <div className="grafico">
            <Barras
              items={Object.entries(TIPO_DESCUENTO)
                .map(([tipo, nombre]) => ({ clave: tipo, etiqueta: nombre, valor: d.descuentos.filter((x) => x.tipo === tipo).reduce((s, x) => s + x.valor, 0) }))
                .filter((b) => b.valor > 0)}
            />
          </div>
        )}
        {d.descuentos.slice(0, 30).map((x, i) => (
          <div key={i} className="fila-precio pequeno renglon">
            <span>
              {x.producto ? `${x.cantidad} × ${x.producto}` : 'Descuento a la cuenta'} · <span className="tenue">{x.motivo}</span>
              <br />
              <span className="tenue">
                {TIPO_DESCUENTO[x.tipo]}
                {x.fecha && ` · ${new Date(x.fecha).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}`}
                {x.por && ` · ${x.por}`}
              </span>
            </span>
            <span className="negrita">{dinero(x.valor)}</span>
          </div>
        ))}
        {d.descuentos.length > 30 && <p className="tenue pequeno">… y {d.descuentos.length - 30} más (descarga el CSV para verlos todos).</p>}
      </Seccion>

      <Seccion
        titulo="Anulaciones"
        csv={() => descargarCSV(`anulaciones_${sufijo}`, d.anulaciones, [
          ['Fecha', (a) => (a.anulado_en ? new Date(a.anulado_en).toLocaleString('es-CO') : '')], ['Turno', (a) => a.turno_id], ['Producto', (a) => a.nombre],
          ['Cantidad', (a) => a.cantidad], ['Valor', (a) => a.valor], ['Motivo', (a) => a.motivo], ['Anuló', (a) => a.anulado_por ?? ''], ['Pidió', (a) => a.pedido_por ?? ''],
        ])}
      >
        {!d.anulaciones.length && <p className="tenue pequeno">No hubo anulaciones.</p>}
        {d.anulaciones.length > 0 && (
          <p className="tenue pequeno">
            {d.anulaciones.length} anulaciones por {dinero(d.anulaciones.reduce((s, a) => s + a.valor, 0))}
          </p>
        )}
        {d.anulaciones.slice(0, 30).map((a) => (
          <div key={a.id} className="fila-precio pequeno renglon">
            <span>
              {a.cantidad} × {a.nombre} · <span className="tenue">{a.motivo}</span>
              <br />
              <span className="tenue">
                {a.anulado_en && new Date(a.anulado_en).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
                {a.anulado_por && ` · anuló ${a.anulado_por}`}
                {a.pedido_por && ` · pidió ${a.pedido_por}`}
              </span>
            </span>
            <span className="negrita">{dinero(a.valor)}</span>
          </div>
        ))}
        {d.anulaciones.length > 30 && <p className="tenue pequeno">… y {d.anulaciones.length - 30} más (descarga el CSV para verlas todas).</p>}
      </Seccion>
    </>
  );
}

function Indicador({ titulo, valor, detalle, alerta }) {
  return (
    <div className="indicador">
      <div className="tenue pequeno">{titulo}</div>
      <div className={alerta ? 'cifra rojo' : 'cifra'}>{valor}</div>
      <div className="tenue pequeno">{detalle}</div>
    </div>
  );
}

// Como el cuaderno del bar: por producto, cuánto había, entró, se vendió y quedó (aunque no haya habido turnos).
// Tabla compacta y paginada: por defecto solo lo que se movió en el período, para no tapar los demás reportes.
function MovimientoInventario({ d, sufijo, periodo }) {
  const [ver, setVer] = useState('movidos');
  const [pagina, setPagina] = useState(0);
  const conStock = d.movimiento.filter((i) => i.inicial || i.entradas || i.vendido || i.mermas || i.ajustes || i.final);
  const movidos = conStock.filter((i) => i.entradas || i.vendido || i.mermas || i.ajustes);
  const lista = ver === 'movidos' ? [...movidos].sort((a, b) => b.vendido / (b.contenido || 1) - a.vendido / (a.contenido || 1)) : conStock;
  const hoja = paginar(lista, pagina);
  // Botellas (con decimales si hay abiertas) para licores; unidades tal cual
  const cant = (i, n) => (i.contenido ? Math.round((n / i.contenido) * 100) / 100 : n);
  const num = (i, n) => (n ? cant(i, n).toLocaleString('es-CO') : '·');
  return (
    <Seccion
      titulo="Movimiento de inventario"
      csv={() => descargarCSV(`movimiento_inventario_${sufijo}`, conStock, [
        ['Producto', (i) => i.nombre], ['Inicial', (i) => cant(i, i.inicial)], ['Entradas', (i) => cant(i, i.entradas)],
        ['Vendido', (i) => cant(i, i.vendido)], ['Mermas', (i) => cant(i, i.mermas)], ['Ajustes', (i) => cant(i, i.ajustes)],
        ['Final', (i) => cant(i, i.final)], ['Unidad', (i) => (i.contenido ? 'botellas' : i.unidad)],
      ])}
      // La tirilla siempre lleva todos los productos (en orden alfabético), sin importar la pestaña: es para cuadrar
      imprimir={
        d.movimiento.length
          ? () =>
              imprimir(
                inventario({
                  periodo,
                  quien: getUsuario()?.nombre,
                  filas: d.movimiento.map((i) => ({
                    nombre: i.nombre,
                    botellas: !!i.contenido,
                    inicial: cant(i, i.inicial),
                    entradas: cant(i, i.entradas),
                    vendido: cant(i, i.vendido),
                    ajustes: cant(i, i.ajustes - i.mermas),
                    final: cant(i, i.final),
                  })),
                }),
              )
          : null
      }
      extra={
        <div className="pestanas">
          {[['movidos', `Con movimiento (${movidos.length})`], ['todos', `Todo (${conStock.length})`]].map(([v, t]) => (
            <button key={v} className={ver === v ? 'chip activo' : 'chip'} aria-pressed={ver === v} onClick={() => { setVer(v); setPagina(0); }}>{t}</button>
          ))}
        </div>
      }
    >
      {!lista.length ? (
        <p className="tenue pequeno">{ver === 'movidos' ? 'Nada se movió en estas fechas.' : 'No hay inventario.'}</p>
      ) : (
        <table className="kardex">
          <thead>
            <tr>
              <th scope="col">Producto</th>
              <th scope="col"><abbr title="Inicial">Ini.</abbr></th>
              <th scope="col">Entró</th>
              <th scope="col"><abbr title="Vendido">Vend.</abbr></th>
              <th scope="col"><abbr title="Ajustes y mermas">Aj.</abbr></th>
              <th scope="col">Final</th>
            </tr>
          </thead>
          <tbody>
            {hoja.items.map((i) => (
              <tr key={i.id}>
                <th scope="row">{i.nombre}{i.contenido && <span className="tenue"> (bot.)</span>}</th>
                <td>{num(i, i.inicial)}</td>
                <td>{num(i, i.entradas)}</td>
                <td className={i.vendido ? 'ambar' : ''}>{num(i, i.vendido)}</td>
                <td>{i.ajustes - i.mermas > 0 ? '+' : ''}{num(i, i.ajustes - i.mermas)}</td>
                <td className="negrita">{num(i, i.final)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Paginador pagina={hoja.pagina} paginas={hoja.paginas} onCambio={setPagina} />
    </Seccion>
  );
}

// Ventas por producto: todo el período o una noche. Los cubetazos ya vienen sumados a su cerveza (ver reportes.js).
// Final = existencias al cierre del período, no de la noche elegida.
function VentasProducto({ filas, sufijo, periodo }) {
  const [noche, setNoche] = useState('todas');
  const [pagina, setPagina] = useState(0);
  const noches = [...new Set(filas.map((f) => f.noche))];
  const elegidas = noche === 'todas' ? filas : filas.filter((f) => f.noche === noche);
  const porProducto = Object.values(
    elegidas.reduce((acc, f) => {
      const p = (acc[f.id] ??= { ...f, cantidad: 0, valor: 0, cortesia: 0, valor_cortesia: 0 });
      for (const k of ['cantidad', 'valor', 'cortesia', 'valor_cortesia']) p[k] += f[k];
      return acc;
    }, {}),
  ).sort((a, b) => b.valor - a.valor || b.cortesia - a.cortesia);
  const total = (k) => porProducto.reduce((t, p) => t + p[k], 0);
  const n = (x) => (x ? Number(x).toLocaleString('es-CO', { maximumFractionDigits: 2 }) : '·');
  const hoja = paginar(porProducto, pagina, 15);
  const titulo = noche === 'todas' ? periodo : `Noche del ${fechaCorta(noche)}`;
  return (
    <Seccion
      titulo="Ventas por producto"
      csv={() => descargarCSV(`ventas_por_producto_${sufijo}`, filas, [
        ['Noche', (f) => f.noche], ['Categoría', (f) => f.categoria ?? ''], ['Producto', (f) => f.nombre],
        ['Vendidas', (f) => f.cantidad], ['Venta', (f) => f.valor], ['Cortesía', (f) => f.cortesia],
        ['Cortesía (precio carta)', (f) => f.valor_cortesia], ['Inventario final', (f) => f.final ?? ''],
      ])}
      imprimir={() => imprimir(ventasProducto({ periodo: titulo, quien: getUsuario()?.nombre, filas: porProducto, total: total('valor'), cortesia: total('valor_cortesia') }))}
      extra={
        noches.length > 1 && (
          <div className="pestanas desliza">
            {['todas', ...noches].map((v) => (
              <button key={v} className={noche === v ? 'chip activo' : 'chip'} aria-pressed={noche === v} onClick={() => { setNoche(v); setPagina(0); }}>
                {v === 'todas' ? 'Todas' : fechaCorta(v)}
              </button>
            ))}
          </div>
        )
      }
    >
      <p className="tenue pequeno">Los cubetazos van sumados a cada cerveza. Final = inventario al cierre del período.</p>
      <table className="kardex">
        <thead>
          <tr>
            <th scope="col">Producto</th>
            <th scope="col"><abbr title="Unidades vendidas">Vend.</abbr></th>
            <th scope="col">Venta</th>
            <th scope="col"><abbr title="Cortesías">Cort.</abbr></th>
            <th scope="col">Final</th>
          </tr>
        </thead>
        <tbody>
          {hoja.items.map((p) => (
            <tr key={p.id}>
              <th scope="row">{p.nombre}</th>
              <td>{n(p.cantidad)}</td>
              <td className="ambar">{dinero(p.valor)}</td>
              <td>{n(p.cortesia)}</td>
              <td className="negrita">{p.final == null ? '—' : n(p.final)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="negrita">Total</th>
            <td>{n(total('cantidad'))}</td>
            <td className="negrita">{dinero(total('valor'))}</td>
            <td>{n(total('cortesia'))}</td>
            <td />
          </tr>
        </tfoot>
      </table>
      {total('valor_cortesia') > 0 && <p className="tenue pequeno">Cortesías a precio de carta: {dinero(total('valor_cortesia'))} (no suman en la venta)</p>}
      <Paginador pagina={hoja.pagina} paginas={hoja.paginas} onCambio={setPagina} />
    </Seccion>
  );
}

function Seccion({ titulo, csv, imprimir, extra, children }) {
  return (
    <section className="tarjeta" aria-label={titulo}>
      <div className="fila-precio">
        <h2 className="seccion-titulo crece">{titulo}</h2>
        {imprimir && (
          <button className="enlace" onClick={imprimir} aria-label={`Imprimir ${titulo} en la tirilla`}>
            🖨 Imprimir
          </button>
        )}
        {csv && (
          <button className="enlace" onClick={csv} aria-label={`Descargar ${titulo} en CSV`}>
            CSV
          </button>
        )}
      </div>
      {extra}
      {children}
    </section>
  );
}

// Barras horizontales de una sola serie: el largo es la magnitud, el valor va escrito al lado
function Barras({ items, formato = dinero }) {
  if (!items.length) return <p className="tenue pequeno">Sin datos.</p>;
  const max = Math.max(...items.map((i) => i.valor), 1);
  return (
    <div className="grafico">
      {items.map((i) => (
        <div key={i.clave} className="grafico-fila" title={`${i.etiqueta}: ${formato(i.valor)}${i.detalle ? ` · ${i.detalle}` : ''}`}>
          <div className="grafico-etiqueta">
            <span>{i.etiqueta}</span>
            <span className="negrita">{formato(i.valor)}</span>
          </div>
          <div className="grafico-pista">
            <div className="grafico-relleno" style={{ width: `${(i.valor / max) * 100}%` }} />
          </div>
          {i.detalle && <div className="tenue pequeno">{i.detalle}</div>}
        </div>
      ))}
    </div>
  );
}

function ListaMargen({ items }) {
  return items.map((p) => (
    <div key={p.nombre} className="fila-precio pequeno renglon">
      <span>
        {p.nombre}
        <br />
        <span className="tenue">
          {p.cantidad} vendidos · deja {dinero(p.margen)}
        </span>
      </span>
      <span className={p.pct < 0 ? 'rojo negrita' : 'negrita'}>{p.pct}%</span>
    </div>
  ));
}
