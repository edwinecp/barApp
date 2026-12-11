import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { guardarSesion, inicioPara } from '../sesion.js';
import { BAR } from '../bar.js';
import { version } from '../../package.json';

const LARGO = 6;
const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export default function Login() {
  const [pin, setPin] = useState('');
  const [cambio, setCambio] = useState(null); // al crear el PIN nuevo: { viejo, nuevo? }
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const navigate = useNavigate();

  async function entrar(valor) {
    if (cambio && !cambio.nuevo) {
      setCambio({ ...cambio, nuevo: valor });
      return setPin('');
    }
    if (cambio && cambio.nuevo !== valor) {
      setError('No coinciden. Escribe de nuevo el PIN que quieres');
      setCambio({ viejo: cambio.viejo });
      return setPin('');
    }
    setCargando(true);
    setError('');
    try {
      const { data } = await api.post('/auth/login', {
        pin: cambio?.viejo ?? valor,
        ...(cambio && { pin_nuevo: valor }),
        dispositivo: localStorage.getItem('dispositivo'),
      });
      guardarSesion(data);
      navigate(inicioPara(data.usuario.rol), { replace: true });
    } catch (e) {
      if (e.response?.data?.cambiar_pin) setCambio({ viejo: valor });
      else {
        setError(mensajeError(e));
        if (cambio) setCambio({ viejo: cambio.viejo }); // el nuevo no sirvió: elegir otro
      }
      setPin('');
    } finally {
      setCargando(false);
    }
  }

  // En el PC también se puede escribir el PIN con el teclado (números, borrar y Enter)
  useEffect(() => {
    function alTeclear(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const digito = /^\d$/.test(e.key) ? e.key : e.code.match(/^Numpad(\d)$/)?.[1]; // teclado numérico aunque no tenga Bloq Num
      if (digito) tecla(digito);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
      else if (e.key === 'Enter' && !cambio && pin.length === 4 && !cargando) entrar(pin);
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  });

  function tecla(digito) {
    if (cargando || pin.length >= LARGO) return;
    const nuevo = pin + digito;
    setPin(nuevo);
    setError('');
    if (nuevo.length === LARGO) entrar(nuevo);
  }

  return (
    <main className="pantalla login">
      <h1 className="marca">
        <img src="/logo.png" alt={`${BAR.nombre}, ${BAR.lema}`} width="280" />
      </h1>
      <p className="tenue" role="status">
        {!cambio ? 'Ingresa tu PIN para empezar' : cambio.nuevo ? 'Escríbelo otra vez para confirmar' : 'Crea tu PIN nuevo de 6 dígitos'}
      </p>

      <div className="puntos" aria-label={`${pin.length} de ${LARGO} dígitos`}>
        {Array.from({ length: LARGO }, (_, i) => (
          <span key={i} className={i < pin.length ? 'punto lleno' : 'punto'} />
        ))}
      </div>
      <p className="error" role="alert">{error}</p>

      <div className="teclado">
        {TECLAS.map((d) => (
          <button key={d} className="tecla" onClick={() => tecla(d)} disabled={cargando}>
            {d}
          </button>
        ))}
        <button className="tecla fantasma" aria-label="Borrar" onClick={() => setPin(pin.slice(0, -1))}>
          ⌫
        </button>
        <button className="tecla" onClick={() => tecla('0')} disabled={cargando}>
          0
        </button>
        {/* Los PIN de 4 dígitos de antes: el administrador entra una última vez y lo cambia */}
        {!cambio && pin.length === 4 ? (
          <button className="tecla fantasma" aria-label="Entrar con PIN de 4 dígitos" onClick={() => entrar(pin)} disabled={cargando}>
            ✓
          </button>
        ) : (
          <span />
        )}
      </div>
      <p className="tenue pequeno centro">Versión {version.replace(/\.0$/, '')}</p>
    </main>
  );
}
