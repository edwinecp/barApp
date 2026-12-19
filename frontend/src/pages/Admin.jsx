import { Link } from 'react-router-dom';
import Firma from '../Firma.jsx';

// Menú de administración. Cada paso de la Fase 2 agrega aquí su pantalla.
const PANTALLAS = [
  { ruta: '/admin/salones', nombre: 'Salones y mesas', detalle: 'Crear, ordenar, abrir y cerrar salones; mesas' },
  { ruta: '/admin/carta', nombre: 'Carta', detalle: 'Categorías, productos y precios' },
  { ruta: '/admin/usuarios', nombre: 'Usuarios', detalle: 'Meseros, cajeros, auxiliares de barra y personal' },
  { ruta: '/admin/insumos', nombre: 'Insumos de preparados', detalle: 'Limón, hielo, jarabe… lo que llevan los tragos' },
  { ruta: '/admin/inventario', nombre: 'Inventario', detalle: 'Stock, compras, mermas, ajustes e historial' },
  { ruta: '/admin/reportes', nombre: 'Reportes', detalle: 'Ventas, márgenes, meseros, caja, inventario y anulaciones' },
  { ruta: '/admin/liquidacion', nombre: 'Nómina de la noche', detalle: 'Meseros, cajero, auxiliares de barra y personal por día' },
  { ruta: '/admin/liquidacion#gastos', nombre: 'Gastos del negocio', detalle: 'Plata que sale en cualquier momento: a quién, motivo y valor' },
  { ruta: '/admin/ajustes', nombre: 'Ajustes', detalle: 'Base fija de caja y pago de meseros y cajero' },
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
      <Firma />
    </main>
  );
}
