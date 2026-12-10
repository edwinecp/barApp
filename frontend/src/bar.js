// Datos del bar de esta instalación: vienen de bares/<VITE_BAR>/bar.json al compilar (ver vite.config.js).
// Fuera de Vite (pruebas con node --test) se usan datos de ejemplo.
export const BAR =
  typeof __BAR__ === 'undefined'
    ? { nombre: 'Bar de prueba', lema: 'Licores', direccion: 'Calle 1 # 2-3', instagram: 'bardeprueba', telefono: '300 000 0000' }
    : __BAR__; // eslint-disable-line no-undef
