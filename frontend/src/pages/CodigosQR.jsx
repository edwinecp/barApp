import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import api, { mensajeError } from '../api.js';
import { BAR } from '../bar.js';

// Un QR por mesa que abre el menú público. Se imprimen en hoja carta para pegarlos en las mesas.
export default function CodigosQR() {
  const [salones, setSalones] = useState([]);
  const [base, setBase] = useState(() => localStorage.getItem('urlMenu') || location.origin);
  const [qrs, setQrs] = useState({});
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/salones').then(({ data }) => setSalones(data.filter((s) => s.activo)), (e) => setError(mensajeError(e)));
  }, []);

  const url = (mesa) => `${base.replace(/\/+$/, '')}/menu?mesa=${mesa.id}`;

  useEffect(() => {
    localStorage.setItem('urlMenu', base);
    const mesas = salones.flatMap((s) => s.mesas.filter((m) => m.activa));
    Promise.all(mesas.map(async (m) => [m.id, await QRCode.toDataURL(url(m), { margin: 1, width: 260, errorCorrectionLevel: 'M' })]))
      .then((pares) => setQrs(Object.fromEntries(pares)))
      .catch(() => setError('No se pudieron generar los códigos'));
  }, [salones, base]); // eslint-disable-line react-hooks/exhaustive-deps

  const local = /localhost|127\.0\.0\.1/.test(base);

  return (
    <main className="pantalla qr-pantalla">
      <header className="encabezado no-imprimir">
        <Link to="/admin" className="redondo" aria-label="Volver al menú de admin">‹</Link>
        <div className="crece">
          <h1 className="titulo">Códigos QR</h1>
          <p className="subtitulo">El cliente escanea y ve la carta con precios y promos</p>
        </div>
      </header>

      <section className="tarjeta formulario no-imprimir">
        <label className="pequeno tenue" htmlFor="base">Dirección de la app (la que abren los celulares de los clientes)</label>
        <input id="base" className="campo" value={base} onChange={(e) => setBase(e.target.value)} />
        {local && (
          <p className="aviso pequeno">
            Con "localhost" los celulares no abren el menú. Usa la dirección "Network" que muestra Vite (ej. http://192.168.40.16:5173) o,
            cuando la app esté publicada, su dirección de internet.
          </p>
        )}
        <div className="fila">
          <button className="boton principal chico" onClick={() => window.print()}>🖨 Imprimir códigos</button>
          <a className="enlace" href={`${base.replace(/\/+$/, '')}/menu`} target="_blank" rel="noreferrer">Ver el menú</a>
        </div>
      </section>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="qr-hoja">
        {salones.map((s) =>
          s.mesas
            .filter((m) => m.activa)
            .map((m) => (
              <figure key={m.id} className="qr-tarjeta">
                <div className="qr-marca">{BAR.nombre.toUpperCase()}</div>
                {qrs[m.id] ? <img src={qrs[m.id]} alt={`Código QR de la mesa ${m.nombre}`} width="180" height="180" /> : <div className="qr-vacio" />}
                <figcaption>
                  <strong>Mesa {m.nombre}</strong>
                  <span>{s.nombre} · Escanea para ver la carta</span>
                </figcaption>
              </figure>
            )),
        )}
      </div>
    </main>
  );
}
