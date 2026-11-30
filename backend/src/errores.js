// Error con código HTTP y mensaje para mostrar al usuario
export function httpError(status, mensaje) {
  const err = new Error(mensaje);
  err.status = status;
  return err;
}

// Avisa a todas las pantallas conectadas que algo cambió
export function avisar(req, ...eventos) {
  const io = req.app.get('io');
  for (const evento of eventos) io.emit(evento);
}
