// Cuenta intentos por clave en una ventana de tiempo. Se cuenta antes de hacer el trabajo,
// así muchas solicitudes al mismo tiempo no se saltan el límite.
// shortcut: en memoria de un solo servidor (se reinicia con cada despliegue), pasar a la base si hay más de uno
const cuentas = new Map();

// true si todavía puede; false si ya gastó el máximo de la ventana
export function gastar(clave, maximo, ventanaMs, ahora = Date.now()) {
  let c = cuentas.get(clave);
  if (!c || c.hasta <= ahora) cuentas.set(clave, (c = { usados: 0, hasta: ahora + ventanaMs }));
  if (c.usados >= maximo) return false;
  c.usados += 1;
  return true;
}

// Un intento correcto no gasta cupo, pero tampoco borra los fallidos
export function devolver(clave) {
  const c = cuentas.get(clave);
  if (c?.usados > 0) c.usados -= 1;
}

setInterval(() => {
  const ahora = Date.now();
  for (const [clave, c] of cuentas) if (c.hasta <= ahora) cuentas.delete(clave);
}, 60_000).unref();

// Render recibe todo por Cloudflare, que pone (y no deja falsificar) la IP real del visitante
export const ipDe = (req) => req.headers['cf-connecting-ip'] || req.socket.remoteAddress;
