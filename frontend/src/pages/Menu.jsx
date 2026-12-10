import { useCallback, useEffect, useState } from 'react';
import FotoProducto from '../FotoProducto.jsx';
import { dinero } from '../formato.js';
import { API_URL } from '../api.js';
import { BAR } from '../bar.js';

// Menú público (QR en las mesas): sin sesión, solo lectura
export default function Menu() {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState('');
  const [categoriaId, setCategoriaId] = useState(null);
  const mesa = new URLSearchParams(location.search).get('mesa');

  const cargar = useCallback(async () => {
    try {
      const r = await fetch(`${API_URL}/api/publico/carta${mesa ? `?mesa=${encodeURIComponent(mesa)}` : ''}`);
      if (!r.ok) throw new Error();
      const d = await r.json();
      setDatos(d);
      setCategoriaId((actual) => actual ?? d.categorias[0]?.id ?? null);
      setError('');
    } catch {
      setError('No pudimos cargar la carta. Revisa tu conexión e intenta de nuevo.');
    }
  }, [mesa]);
  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 60000); // las promociones cambian con la hora
    return () => clearInterval(t);
  }, [cargar]);

  const categoria = datos?.categorias.find((c) => c.id === categoriaId);
  const promos = datos?.categorias.flatMap((c) => c.productos).filter((p) => p.promo) ?? [];

  return (
    <main className="pantalla menu-publico">
      <header className="menu-encabezado">
        <img src="/logo.png" alt={`${BAR.nombre}, ${BAR.lema}`} width="240" />
        {datos?.mesa && (
          <p className="chip">
            Mesa {datos.mesa.nombre} · {datos.mesa.salon}
          </p>
        )}
      </header>

      {error && <p className="error" role="alert">{error}</p>}
      {!datos && !error && <p className="tenue centro">Cargando la carta…</p>}

      {promos.length > 0 && (
        <section className="menu-promo" aria-label="Promociones de ahora">
          <span className="etiqueta promo">HAPPY HOUR</span>
          <span className="pequeno">
            {[...new Set(promos.map((p) => p.promo.nombre))].join(' · ')} · {promos.length} {promos.length === 1 ? 'producto' : 'productos'} en promoción ahora
          </span>
        </section>
      )}

      {datos && (
        <>
          <nav className="pestanas desliza menu-pestanas" aria-label="Categorías">
            {datos.categorias.map((c) => (
              <button key={c.id} className={c.id === categoriaId ? 'pestana activa' : 'pestana'} onClick={() => setCategoriaId(c.id)}>
                {c.nombre}
              </button>
            ))}
          </nav>

          <section className="lista" aria-label={categoria?.nombre}>
            {categoria?.productos.map((p) => (
              <article key={p.id} className="producto menu-producto">
                <FotoProducto producto={p} />
                <div className="crece">
                  <h2 className="menu-nombre">{p.nombre}</h2>
                  {p.promo?.dos_por_uno ? (
                    <div>
                      {dinero(p.precio)} <span className="etiqueta promo">2x1</span>
                    </div>
                  ) : p.promo ? (
                    <div>
                      <s className="tenue">{dinero(p.precio)}</s> <strong className="ambar">{dinero(p.promo.precio)}</strong>
                    </div>
                  ) : (
                    <div className="ambar">{dinero(p.precio)}</div>
                  )}
                </div>
              </article>
            ))}
          </section>
        </>
      )}

      <footer className="menu-pie tenue pequeno">
        <p>{BAR.direccion} · Instagram @{BAR.instagram}</p>
        <p>Pídele a tu mesero lo que quieras. Precios en pesos colombianos.</p>
      </footer>
    </main>
  );
}
