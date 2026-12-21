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

// El auxiliar de barra puede todo lo del cajero, menos anular productos (ver puedeAnular)
export const tieneRol = (rol, roles) => roles.includes(rol) || (rol === 'bartender' && roles.includes('cajero'));
export const puede = (...roles) => tieneRol(getUsuario()?.rol, roles);

export const inicioPara = (rol) => (rol === 'bartender' ? '/barra' : '/mesas');
