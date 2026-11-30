// Foto miniatura del producto; si aún no tiene, sus iniciales en dorado ("Buchanan's Master 750" → "BM")
import { API_URL } from './api.js';

export const urlFoto = (p) => (p.foto_v ? `${API_URL}/api/carta/productos/${p.id}/foto?v=${p.foto_v}` : null);

const iniciales = (nombre) =>
  nombre
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w) && !['de', 'del', 'la', 'el', 'y'].includes(w.toLowerCase()))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');

export default function FotoProducto({ producto }) {
  const url = urlFoto(producto);
  return (
    <span className="foto-producto" aria-hidden="true">
      {url ? <img src={url} alt="" loading="lazy" /> : <span className="iniciales">{iniciales(producto.nombre)}</span>}
    </span>
  );
}
