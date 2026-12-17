const pesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });

export const dinero = (n) => pesos.format(Number(n) || 0);

export const minutosDesde = (fecha) => Math.max(0, Math.floor((Date.now() - new Date(fecha).getTime()) / 60000));

export function tiempo(min) {
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

const numero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const pesosFino = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 2 });

// 4500, 'ml' → "4.500 ml";  3, 'unidad' → "3 unid."
export const cantidad = (n, unidad) => `${numero.format(Number(n) || 0)} ${unidad === 'unidad' ? 'unid.' : unidad}`;

// Costo por ml / unidad / g, con centavos si los tiene ($106,67)
export const costoUnidad = (n, unidad) => `${pesosFino.format(Number(n) || 0)} / ${unidad === 'unidad' ? 'unid.' : unidad}`;

// Stock de una botella guardado en ml → "12 bot." o "11 bot. + 690 ml". Sin contenido: "24 unid." / "3.000 ml"
export function existencias(stock, unidad, contenido) {
  if (!contenido) return cantidad(stock, unidad);
  const n = Number(stock) || 0;
  const botellas = Math.trunc(n / contenido);
  const resto = Math.round((n - botellas * contenido) * 100) / 100;
  if (!resto) return `${numero.format(botellas)} bot.`;
  if (!botellas) return `${numero.format(resto)} ml`;
  return `${numero.format(botellas)} bot. ${resto < 0 ? "−" : "+"} ${numero.format(Math.abs(resto))} ml`;
}

// Costo de una botella o unidad: "$ 45.000 / bot."; sin contenido, por ml / unid. / g
export const costoPor = (costoUnidadValor, unidad, contenido) =>
  contenido ? `${dinero(costoUnidadValor * contenido)} / bot.` : costoUnidad(costoUnidadValor, unidad);

// La noche va hasta las 6 a. m.: a la 1 a. m. "hoy" sigue siendo la noche anterior
export const nocheDe = (ms) => new Date(ms - 6 * 3600000).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
export const sumarDias = (fecha, d) => new Date(new Date(`${fecha}T12:00:00-05:00`).getTime() + d * 86400000).toISOString().slice(0, 10);
export const fechaCorta = (f) => new Date(`${f}T12:00:00-05:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });

export const METODOS = [
  ['efectivo', 'Efectivo'],
  ['tarjeta', 'Tarjeta'],
  ['nequi', 'Nequi'],
  ['daviplata', 'Daviplata'],
  ['transferencia', 'Transferencia'],
];
export const nombreMetodo = Object.fromEntries(METODOS);

// Medios que le llegan directo al dueño: el cajero no responde por esa plata (todo lo demás lo recibe y paga el cajero).
// shortcut: fijo en el código; si otro bar maneja distinto, pasarlo a Ajustes
export const DIRECTO_AL_DUENO = ['tarjeta'];

// Para buscar sin fijarse en tildes, mayúsculas ni signos: "Buchanan's Añejo" → "buchanans anejo"
const simple = (t) => t.normalize('NFD').replace(/[^\p{L}\p{N}\s]/gu, '').toLowerCase();

// Productos de toda la carta que tienen todas las palabras, en cualquier orden, en su nombre o categoría
// ("750 buch", "ron viejo"). Primero los que empiezan por lo escrito.
export function buscarProductos(carta, texto) {
  const buscado = simple(texto).trim();
  const palabras = buscado.split(/\s+/);
  const empieza = (p) => simple(p.nombre).startsWith(buscado);
  return carta
    .flatMap((c) => c.productos.filter((p) => palabras.every((w) => simple(`${p.nombre} ${c.nombre}`).includes(w))))
    .sort((a, b) => empieza(b) - empieza(a));
}

// Corta la página pedida; si la lista se achicó (búsqueda, filtro) cae en la última que exista
export function paginar(lista, pagina, porPagina = 10) {
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
  const actual = Math.min(pagina, paginas - 1);
  return { items: lista.slice(actual * porPagina, actual * porPagina + porPagina), pagina: actual, paginas };
}
