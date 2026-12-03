import { Link } from 'react-router-dom';

// Menú de administración. Cada paso de la Fase 2 agrega aquí su pantalla.
const PANTALLAS = [
  { ruta: '/admin/salones', nombre: 'Salones y mesas', detalle: 'Crear, ordenar, abrir y cerrar salones; mesas' },
  { ruta: '/admin/carta', nombre: 'Carta', detalle: 'Categorías, productos y precios' },
  { ruta: '/admin/usuarios', nombre: 'Usuarios', detalle: 'Meseros, cajeros, bartenders y sus PIN' },
  { ruta: '/admin/insumos', nombre: 'Insumos de preparados', detalle: 'Limón, hielo, jarabe… lo que llevan los tragos' },
  { ruta: '/admin/inventario', nombre: 'Inventario', detalle: 'Stock, compras, mermas, ajustes e historial' },
  { ruta: '/admin/reportes', nombre: 'Reportes', detalle: 'Ventas, márgenes, meseros, caja, inventario y anulaciones' },
  { ruta: '/admin/liquidacion', nombre: 'Liquidar meseros', detalle: 'Pago de cada noche: % de ventas o valor fijo, más propinas' },
  { ruta: '/admin/ajustes', nombre: 'Ajustes', detalle: 'Base fija de caja y forma de pago de los meseros' },
  { ruta: '/admin/promociones', nombre: 'Promociones', detalle: 'Happy hour: precios especiales por día y hora' },
  { ruta: '/admin/qr', nombre: 'Códigos QR', detalle: 'Menú para los clientes: un QR por mesa para imprimir' },
];

export default function Admin() {
  return (
    <main className="pantalla">
      <header className="encabezado">
        <Link to="/mesas" className="redondo" aria-label="Volver a mesas">‹</Link>
        <h1 className="titulo">Administración</h1>
      </header>
      <nav className="lista" aria-label="Pantallas de administración">
        {PANTALLAS.map((p) => (
          <Link key={p.ruta} to={p.ruta} className="producto">
            <div className="crece">
              <div className="negrita">{p.nombre}</div>
              <div className="tenue pequeno">{p.detalle}</div>
            </div>
            <span className="ambar" aria-hidden="true">›</span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
