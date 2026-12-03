export function getUsuario() {
  try {
    return JSON.parse(localStorage.getItem('usuario'));
  } catch {
    return null;
  }
}

export function guardarSesion({ token, usuario, dispositivo }) {
  localStorage.setItem('token', token);
  localStorage.setItem('dispositivo', dispositivo); // se queda al salir: marca este equipo como del bar
  localStorage.setItem('usuario', JSON.stringify(usuario));
}

export function cerrarSesion() {
  localStorage.removeItem('token');
  localStorage.removeItem('usuario');
}

export const puede = (...roles) => roles.includes(getUsuario()?.rol);

export const inicioPara = (rol) => (rol === 'bartender' ? '/barra' : '/mesas');
