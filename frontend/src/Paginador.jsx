// Listas largas de a 10: "‹ Anterior · 2 de 5 · Siguiente ›" (las corta paginar() de formato.js)

export default function Paginador({ pagina, paginas, onCambio }) {
  if (paginas <= 1) return null;
  return (
    <nav className="paginador" aria-label="Páginas">
      <button className="boton borde chico" disabled={pagina === 0} onClick={() => onCambio(pagina - 1)}>‹ Anterior</button>
      <span className="tenue">{pagina + 1} de {paginas}</span>
      <button className="boton borde chico" disabled={pagina >= paginas - 1} onClick={() => onCambio(pagina + 1)}>Siguiente ›</button>
    </nav>
  );
}
