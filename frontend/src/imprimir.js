// Tickets para impresora térmica de papel 80 mm, impresos desde el navegador.
// La DIG-E2001 imprime solo 72 mm de ancho (576 puntos): el ticket se arma a ese ancho para que no corte el borde.
// Se arman como HTML aparte (iframe oculto) para que no hereden el tema oscuro de la app.

import { BAR } from './bar.js';

const pesos = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const valor = (n) => `$${pesos.format(Number(n) || 0)}`;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fecha = (d = new Date()) => d.toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Bogota' });

// Ícono de Instagram en negro puro (la térmica no imprime grises)
const INSTAGRAM = '<svg class="ig" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="6" fill="none" stroke="#000" stroke-width="2.4"/><circle cx="12" cy="12" r="4.6" fill="none" stroke="#000" stroke-width="2.4"/><circle cx="17.6" cy="6.4" r="1.6" fill="#000"/></svg>';

const ENCABEZADO = `
  <div class="centro">
    <img class="logo" src="/logo-ticket.png" alt="${esc(BAR.nombre)} · ${esc(BAR.lema)}">
    <div class="peq">${esc(BAR.direccion)}</div>
    <div class="peq">${INSTAGRAM} @${esc(BAR.instagram)}</div>
    <div class="peq">Reservas ${esc(BAR.telefono)}</div>
  </div>`;

const fila = (izq, der, clase = '') => `<div class="fila ${clase}"><span>${izq}</span><span>${der}</span></div>`;

// Cuenta para el cliente (antes "precuenta"; no es factura). propina: la sugerida que se muestra (10 % si no se indica)
// Encabezado, mesa y detalle de productos: igual en la cuenta y en el comprobante de pago
function detalle(cuenta, titulo) {
  const destino = cuenta.mesa_nombre ? [`Mesa ${cuenta.mesa_nombre}`, cuenta.nombre_cliente].filter(Boolean).join(' · ') : cuenta.nombre_cliente;
  const items = cuenta.items.filter((i) => i.estado !== 'anulado');
  const lineas = items
    .map((i) => {
      const extra = i.cortesia_motivo ? ' (cortesía)' : i.nota === '2x1' || i.nota?.endsWith('· 2x1') ? ' (2x1)' : '';
      return `<span>${i.cantidad}</span><span>${esc(i.nombre)}${extra}</span><span>${valor(i.cantidad * i.precio_unit)}</span>`;
    })
    .join('');
  return `
    ${ENCABEZADO}
    <div class="centro titulo">${titulo}</div>
    <div class="fuerte">${esc(destino)} · ${esc(cuenta.salon_nombre)}</div>
    <div>Atendió: ${esc(cuenta.mesero_nombre ?? '')}</div>
    <div>${fecha()}</div>
    <hr>
    <div class="detalle"><b>Und</b><b>Descripción</b><b>Valor</b>${lineas}</div>
    <hr>
    ${cuenta.descuento ? fila('Consumo', valor(cuenta.subtotal)) + fila(`Descuento${cuenta.descuento_tipo === 'porcentaje' ? ` ${cuenta.descuento_valor}%` : ''}`, `-${valor(cuenta.descuento)}`) : ''}`;
}

const METODO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta (datáfono)', nequi: 'Nequi', daviplata: 'Daviplata', transferencia: 'Transferencia' };

// Comprobante después de cobrar: consumo, propina y cómo se pagó. cajero: quien cobró
export function comprobante(cuenta, cajero) {
  const propina = cuenta.pagos.reduce((s, p) => s + p.propina, 0);
  const pagado = cuenta.pagos.reduce((s, p) => s + p.monto, 0);
  return `
    ${detalle(cuenta, 'COMPROBANTE DE PAGO')}
    ${fila('Sub Total', valor(cuenta.total))}
    ${fila('Propina', valor(propina))}
    ${fila('TOTAL PAGADO', valor(pagado), 'total')}
    <hr>
    <div class="fuerte">Forma de pago</div>
    ${cuenta.pagos.map((p) => fila(METODO[p.metodo] ?? esc(p.metodo), valor(p.monto))).join('') || '<div>Sin pago (cortesía)</div>'}
    <div>Cobró: ${esc(cajero ?? '')}</div>
    <p class="centro peq">Este documento no es una factura.</p>
    <div class="centro gracias">¡Gracias por tu visita!</div>`;
}

export function precuenta(cuenta, propina = Math.round((cuenta.total * 0.1) / 100) * 100) {
  return `
    ${detalle(cuenta, 'CONSUMO')}
    ${propina ? `
    ${fila('Sub Total', valor(cuenta.total))}
    ${fila('Propina voluntaria 10%', valor(propina))}
    ${fila('TOTAL', valor(cuenta.total + propina), 'total')}
    <p class="legal">Por disposición de la Superintendencia de Industria y Comercio se informa que en este establecimiento la propina es voluntaria y sugerida en el 10% del valor de la cuenta. Usted puede aceptarla, rechazarla o modificarla según su valoración del servicio. Si no desea pagarla o quiere dejar otro valor, indíqueselo a quien lo atiende.</p>` : fila('TOTAL', valor(cuenta.total), 'total')}
    <p class="centro fuerte">El pago con datáfono genera un 6% adicional.</p>
    <p class="centro peq">Este documento no es una factura.</p>
    <div class="centro gracias">¡Gracias por tu visita!</div>`;
}

// Ticket para calibrar la impresora sin crear ventas: ancho, márgenes, tildes y corte
export function prueba() {
  return `
    ${ENCABEZADO}
    <div class="centro titulo">PRUEBA DE IMPRESIÓN</div>
    <div>${fecha()}</div>
    <hr>
    <div class="regla">ANCHO DEL PAPEL</div>
    <div class="peq">El recuadro debe verse con sus 4 bordes</div>
    <hr>
    ${fila('2 Águila Light', valor(12000))}
    ${fila('1 Buchanan’s Deluxe 750 con nombre largo', valor(300000))}
    ${fila('Ñ á é í ó ú ü ¿? ¡!', valor(0))}
    <hr>
    ${fila('TOTAL', valor(312000), 'total')}
    <p class="centro peq">Si esta línea sale completa y el papel<br>se corta debajo, la impresora quedó bien.</p>`;
}

// Comanda para la barra: grande y sin precios
export function comanda(grupo) {
  const lineas = grupo.items
    .map((i) => `<div class="item"><b>${i.cantidad} ×</b> ${esc(i.producto)}${i.nota ? `<div class="nota">» ${esc(i.nota)}</div>` : ''}</div>`)
    .join('');
  return `
    <div class="centro titulo">COMANDA</div>
    <div class="grande">${esc(grupo.destino)}</div>
    <div>${esc(grupo.salon)} · ${esc(grupo.mesero ?? '')}</div>
    <div>${fecha(new Date(grupo.desde))}</div>
    <hr>
    ${lineas}
    <hr>`;
}

// Movimiento de inventario en la tirilla: por producto lo que había, entró, se vendió, ajustes y lo que quedó.
// filas: [{ nombre, botellas, inicial, entradas, vendido, ajustes, final }] ya en botellas o unidades
export function inventario({ periodo, filas, quien }) {
  const n = (x) => (x ? Number(x).toLocaleString('es-CO', { maximumFractionDigits: 2 }) : '·');
  const lineas = filas
    .map(
      (i) => `<div class="inv-prod">${esc(i.nombre)}${i.botellas ? ' <span class="peq">(bot.)</span>' : ''}</div>
      <div class="inv"><span>${n(i.inicial)}</span><span>${n(i.entradas)}</span><span class="fuerte">${n(i.vendido)}</span><span>${i.ajustes > 0 ? '+' : ''}${n(i.ajustes)}</span><span class="fuerte">${n(i.final)}</span></div>`,
    )
    .join('');
  const botellas = filas.reduce((t, i) => t + (i.botellas ? i.vendido : 0), 0);
  return `
    ${ENCABEZADO}
    <div class="centro titulo">MOVIMIENTO DE INVENTARIO</div>
    <div class="centro fuerte">${esc(periodo)}</div>
    <div class="centro peq">Impreso ${fecha()} · ${esc(quien ?? '')}</div>
    <hr>
    <div class="inv inv-cab"><span>Inicial</span><span>Entró</span><span>Vend.</span><span>Ajuste</span><span>Final</span></div>
    ${lineas}
    <hr>
    ${fila('Productos', filas.length)}
    ${botellas ? fila('Botellas vendidas', n(Math.round(botellas * 100) / 100)) : ''}
    <p class="centro peq">Bot. = botellas (0,5 = media botella abierta)</p>
    <p class="centro peq">Revisó: ______________________</p>`;
}

// Ventas por producto (cubetazos ya sumados a su cerveza): vendidas, venta, cortesías e inventario final
export function ventasProducto({ periodo, filas, total, cortesia, quien }) {
  const n = (x) => (x ? Number(x).toLocaleString('es-CO', { maximumFractionDigits: 2 }) : '·');
  const lineas = filas
    .map(
      (p) => `<div class="inv-prod">${esc(p.nombre)}</div>
      <div class="inv cuatro"><span>${n(p.cantidad)}</span><span class="fuerte">${valor(p.valor)}</span><span>${n(p.cortesia)}</span><span class="fuerte">${p.final == null ? '—' : n(p.final)}</span></div>`,
    )
    .join('');
  return `
    ${ENCABEZADO}
    <div class="centro titulo">VENTAS POR PRODUCTO</div>
    <div class="centro fuerte">${esc(periodo)}</div>
    <div class="centro peq">Impreso ${fecha()} · ${esc(quien ?? '')}</div>
    <hr>
    <div class="inv cuatro inv-cab"><span>Vend.</span><span>Venta</span><span>Cort.</span><span>Final</span></div>
    ${lineas}
    <hr>
    ${fila('TOTAL VENTA', valor(total), 'total')}
    ${cortesia ? fila('Cortesías (precio carta)', valor(cortesia)) : ''}
    <p class="centro peq">Cubetazos sumados a cada cerveza. Final = inventario al cierre.</p>
    <p class="centro peq">Revisó: ______________________</p>`;
}

// Ventas de la noche para el cajero: por medio de pago, propinas, venta, nómina y neto
export function cierreNoche(r) {
  return `
    ${ENCABEZADO}
    <div class="centro titulo">VENTAS DE LA NOCHE</div>
    <div class="centro fuerte">${esc(r.noche)}</div>
    <div class="centro peq">Impreso ${fecha()} · ${esc(r.quien ?? '')}</div>
    ${r.abierta ? '<div class="centro fuerte">CAJA ABIERTA: cifras parciales</div>' : ''}
    <hr>
    ${r.metodos.map((m) => fila(esc(m.nombre), valor(m.monto))).join('')}
    <hr>
    ${fila('Total cobrado', valor(r.cobrado), 'fuerte')}
    ${fila('Propinas', `-${valor(r.propinas)}`)}
    ${fila('VENTA', valor(r.ventas), 'fuerte')}
    ${fila('Nómina y otros gastos', `-${valor(r.nomina)}`)}
    <hr>
    ${fila('NETO', valor(r.neto), 'total')}
    ${r.alDueno ? fila('Datáfono (al dueño)', `-${valor(r.alDueno)}`) : ''}
    ${fila('ENTREGA CAJERO', valor(r.entrega), 'total')}
    <p class="centro peq">Nómina y gastos sin propinas: las propinas no salen de la venta. El datáfono le llega directo al dueño.</p>
    <p class="centro peq">Revisó: ______________________</p>`;
}

// Neto por noche de un período, con el desglose de cada noche y el total
export function netoPeriodo({ periodo, noches, quien }) {
  const suma = (k) => noches.reduce((s, n) => s + n[k], 0);
  const bloque = (n) => `
    <div class="inv-prod">${esc(n.titulo)}</div>
    ${fila('Cobrado', valor(n.cobrado))}
    ${fila('Propinas', `-${valor(n.propinas)}`)}
    ${fila('Venta', valor(n.ventas))}
    ${fila('Nómina y gastos', `-${valor(n.nomina)}`)}
    ${fila('Neto', valor(n.neto), 'fuerte')}
    ${n.datafono ? fila('Datáfono (al dueño)', `-${valor(n.datafono)}`) : ''}
    ${fila('Entrega cajero', valor(n.neto - n.datafono))}`;
  return `
    ${ENCABEZADO}
    <div class="centro titulo">NETO POR NOCHE</div>
    <div class="centro fuerte">${esc(periodo)}</div>
    <div class="centro peq">Impreso ${fecha()} · ${esc(quien ?? '')}</div>
    <hr>
    ${noches.map(bloque).join('')}
    <hr>
    <div class="centro fuerte">TOTAL (${noches.length} ${noches.length === 1 ? 'noche' : 'noches'})</div>
    ${fila('Cobrado', valor(suma('cobrado')))}
    ${fila('Propinas', `-${valor(suma('propinas'))}`)}
    ${fila('Venta', valor(suma('ventas')), 'fuerte')}
    ${fila('Nómina y gastos', `-${valor(suma('nomina'))}`)}
    ${fila('NETO', valor(suma('neto')), 'total')}
    ${fila('Datáfono (al dueño)', `-${valor(suma('datafono'))}`)}
    ${fila('Entrega cajero', valor(suma('neto') - suma('datafono')), 'fuerte')}
    ${noches.length > 1 ? fila('Promedio por noche', valor(Math.round(suma('neto') / noches.length))) : ''}
    <p class="centro peq">Neto = venta (sin propinas) − nómina y otros gastos</p>
    <p class="centro peq">Revisó: ______________________</p>`;
}

const FIRMA = `
    <p>Recibí conforme:</p>
    <p>_____________________________</p>
    <p>C.C. _________________________</p>`;

// Comprobante de pago de nómina de una persona (para que firme al recibir)
export function comprobanteNomina({ titulo = 'PAGO DE NÓMINA', noche, nombre, cargo, detalle, pago, propinas, fondo, total, quien }) {
  return `
    ${ENCABEZADO}
    <div class="centro titulo">${esc(titulo)}</div>
    <div class="centro fuerte">Noche del ${esc(noche)}</div>
    <hr>
    <div class="grande">${esc(nombre)}</div>
    ${cargo ? `<div>${esc(cargo)}</div>` : ''}
    <hr>
    ${fila(esc(detalle), valor(pago))}
    ${propinas ? fila('Propinas (su parte)', valor(propinas)) : ''}
    ${fondo ? `<div class="peq">${fila('Al fondo del personal', valor(fondo))}</div>` : ''}
    ${fila('TOTAL PAGADO', valor(total), 'total')}
    <div class="peq">Imprimió: ${esc(quien ?? '')} · ${fecha()}</div>
    ${FIRMA}`;
}

// Comprobante de lo entregado del fondo de propinas del personal (el 15 %)
export function comprobanteFondo({ nombre, monto, nota, creado_en, quien }) {
  return `
    ${ENCABEZADO}
    <div class="centro titulo">FONDO DE PROPINAS</div>
    <div class="centro peq">Propinas del personal</div>
    <hr>
    <div class="grande">${esc(nombre)}</div>
    ${nota ? `<div>${esc(nota)}</div>` : ''}
    <hr>
    ${fila('RECIBE', valor(monto), 'total')}
    <div class="peq">Entregado: ${fecha(new Date(creado_en))}</div>
    <div class="peq">Imprimió: ${esc(quien ?? '')}</div>
    ${FIRMA}`;
}

// Varios tickets en una sola impresión, con corte entre cada uno
export const juntos = (tickets) => tickets.join('<div class="corte"></div>');

const ESTILO = `
  @page { size: 72mm auto; margin: 0; }
  * { box-sizing: border-box; }
  /* Consolas: fina como la letra propia de la impresora pero sin los trazos de 1 punto de Courier, que salían casi invisibles.
     Solo lo importante va en negrita. */
  body { width: 72mm; margin: 0; padding: 2mm 1.5mm 8mm; font: 400 13px/1.35 Consolas, 'Lucida Console', monospace; color: #000; background: #fff; }
  b, .fuerte { font-weight: 700; }
  .centro { text-align: center; }
  .logo { display: block; width: 58mm; margin: 0 auto 4px; } /* logo-ticket.png: negro puro, sin grises para la térmica */
  .gracias { font-size: 16px; font-weight: 700; margin-top: 6px; }
  .titulo { font-weight: 700; font-size: 14px; margin: 6px 0 4px; letter-spacing: 2px; }
  .peq { font-size: 11px; }
  .ig { width: 11px; height: 11px; vertical-align: -1px; }
  /* Aviso de la SIC: con sangría y más pequeño, pero legible en la térmica */
  .legal { font-size: 10px; line-height: 1.3; margin: 8px 3mm 0; }
  .grande { font-size: 22px; font-weight: 700; }
  .fila { display: flex; justify-content: space-between; gap: 8px; }
  .fila span:last-child { white-space: nowrap; }
  /* Detalle de la cuenta en columnas: Und | Descripción | Valor */
  .detalle { display: grid; grid-template-columns: 4ch 1fr auto; column-gap: 6px; row-gap: 2px; }
  .detalle b { border-bottom: 1px solid #000; padding-bottom: 2px; margin-bottom: 2px; }
  .detalle > :nth-child(3n) { text-align: right; white-space: nowrap; }
  .total { font-size: 18px; font-weight: 700; margin-top: 4px; }
  .item { font-size: 16px; margin: 4px 0; }
  .nota { font-size: 13px; padding-left: 14px; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  p { margin: 8px 0 0; }
  .corte { break-after: page; }
  /* Inventario: nombre del producto y debajo sus 5 cifras en columnas */
  .inv-prod { font-weight: 700; margin-top: 5px; border-top: 1px dotted #000; padding-top: 3px; }
  .inv { display: grid; grid-template-columns: repeat(5, 1fr); text-align: right; }
  .inv.cuatro { grid-template-columns: 1fr 2.2fr 1fr 1fr; }
  .inv-cab { font-size: 11px; font-weight: 700; border-bottom: 1px solid #000; padding-bottom: 2px; }
  .regla { border: 2px solid #000; padding: 6px 0; text-align: center; font-weight: 700; }`;

// Imprime la cuenta y la marca como impresa (la mesa se ve en verde)
export function imprimirCuenta(cuenta, api) {
  imprimir(precuenta(cuenta));
  api.post(`/cuentas/${cuenta.id}/impresa`).catch(() => {}); // si falla, solo no se pinta en verde
}

// Varias cuentas (una por cliente de la mesa) en una sola impresión, con corte entre cada una
export function imprimirCuentas(cuentas, api) {
  if (!cuentas.length) return;
  imprimir(cuentas.map((c) => precuenta(c)).join('<div class="corte"></div>'));
  for (const c of cuentas) api.post(`/cuentas/${c.id}/impresa`).catch(() => {});
}

// Imprime un ticket con el diálogo del navegador (ahí se elige la impresora térmica)
export function imprimir(cuerpo) {
  const marco = document.createElement('iframe');
  marco.setAttribute('aria-hidden', 'true');
  marco.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(marco);
  const doc = marco.contentDocument;
  doc.open();
  doc.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ticket</title><style>${ESTILO}</style></head><body>${cuerpo}</body></html>`);
  doc.close();
  const quitar = () => setTimeout(() => marco.remove(), 500);
  marco.contentWindow.addEventListener('afterprint', quitar);
  // Imprime cuando el logo ya cargó; si falla o tarda más de 3 s, imprime igual
  const listas = [...doc.images].map((img) => (img.complete ? null : new Promise((ok) => { img.onload = img.onerror = ok; })));
  Promise.race([Promise.all(listas), new Promise((ok) => setTimeout(ok, 3000))]).then(() => {
    if (!marco.contentWindow) return; // ya lo quitaron
    marco.contentWindow.focus();
    marco.contentWindow.print();
    setTimeout(() => marco.isConnected && marco.remove(), 60000); // por si el navegador no avisa afterprint
  });
}
