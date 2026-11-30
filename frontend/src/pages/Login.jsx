import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { mensajeError } from '../api.js';
import { guardarSesion, inicioPara } from '../sesion.js';

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export default function Login() {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  const navigate = useNavigate();

  async function entrar(valor) {
    setCargando(true);
    setError('');
    try {
      const { data } = await api.post('/auth/login', { pin: valor });
      guardarSesion(data.token, data.usuario);
      navigate(inicioPara(data.usuario.rol), { replace: true });
    } catch (e) {
      setError(mensajeError(e));
      setPin('');
    } finally {
      setCargando(false);
    }
  }

  function tecla(digito) {
    if (cargando || pin.length >= 4) return;
    const nuevo = pin + digito;
    setPin(nuevo);
    setError('');
    if (nuevo.length === 4) entrar(nuevo);
  }

  return (
    <main className="pantalla login">
      <div className="logo" aria-hidden="true">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 4h14l-7 8z" />
          <path d="M12 12v7M8 20h8" />
        </svg>
      </div>
      <h1 className="titulo">BaresApp</h1>
      <p className="tenue">Ingresa tu PIN para empezar</p>

      <div className="puntos" aria-label={`${pin.length} de 4 dígitos`}>
        {[0, 1, 2, 3].map((i) => (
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
        <span />
      </div>
    </main>
  );
}
