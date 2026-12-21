import { Routes, Route, Navigate } from 'react-router-dom';
import { getUsuario, inicioPara, tieneRol } from './sesion.js';
import Login from './pages/Login.jsx';
import Mesas from './pages/Mesas.jsx';
import Pedido from './pages/Pedido.jsx';
import Cobro from './pages/Cobro.jsx';
import Barra from './pages/Barra.jsx';
import Admin from './pages/Admin.jsx';
import Salones from './pages/Salones.jsx';
import Carta from './pages/Carta.jsx';
import Usuarios from './pages/Usuarios.jsx';
import Insumos from './pages/Insumos.jsx';
import Inventario from './pages/Inventario.jsx';
import Turno from './pages/Turno.jsx';
import Reportes from './pages/Reportes.jsx';
import Promociones from './pages/Promociones.jsx';
import Menu from './pages/Menu.jsx';
import CodigosQR from './pages/CodigosQR.jsx';
import Reservas from './pages/Reservas.jsx';
import MisPropinas from './pages/MisPropinas.jsx';
import Liquidacion from './pages/Liquidacion.jsx';
import Ajustes from './pages/Ajustes.jsx';

function Protegida({ roles, children }) {
  const usuario = getUsuario();
  if (!usuario) return <Navigate to="/login" replace />;
  if (roles && !tieneRol(usuario.rol, roles)) return <Navigate to={inicioPara(usuario.rol)} replace />;
  return children;
}

export default function App() {
  const usuario = getUsuario();
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/menu" element={<Menu />} />
      <Route
        path="/mesas"
        element={
          <Protegida roles={['admin', 'cajero', 'mesero', 'bartender']}>
            <Mesas />
          </Protegida>
        }
      />
      <Route
        path="/cuenta/:id"
        element={
          <Protegida roles={['admin', 'cajero', 'mesero', 'bartender']}>
            <Pedido />
          </Protegida>
        }
      />
      <Route
        path="/cobro/:id"
        element={
          <Protegida roles={['admin', 'cajero', 'bartender']}>
            <Cobro />
          </Protegida>
        }
      />
      <Route
        path="/barra"
        element={
          <Protegida roles={['admin', 'cajero', 'bartender']}>
            <Barra />
          </Protegida>
        }
      />
      <Route
        path="/admin"
        element={
          <Protegida roles={['admin']}>
            <Admin />
          </Protegida>
        }
      />
      <Route
        path="/admin/salones"
        element={
          <Protegida roles={['admin']}>
            <Salones />
          </Protegida>
        }
      />
      <Route
        path="/admin/carta"
        element={
          <Protegida roles={['admin']}>
            <Carta />
          </Protegida>
        }
      />
      <Route
        path="/admin/usuarios"
        element={
          <Protegida roles={['admin']}>
            <Usuarios />
          </Protegida>
        }
      />
      <Route
        path="/admin/insumos"
        element={
          <Protegida roles={['admin']}>
            <Insumos />
          </Protegida>
        }
      />
      <Route
        path="/admin/inventario"
        element={
          <Protegida roles={['admin', 'cajero']}>
            <Inventario />
          </Protegida>
        }
      />
      <Route
        path="/turno"
        element={
          <Protegida roles={['admin', 'cajero']}>
            <Turno />
          </Protegida>
        }
      />
      <Route
        path="/admin/reportes"
        element={
          <Protegida roles={['admin', 'cajero']}>
            <Reportes />
          </Protegida>
        }
      />
      <Route
        path="/admin/promociones"
        element={
          <Protegida roles={['admin']}>
            <Promociones />
          </Protegida>
        }
      />
      <Route
        path="/admin/qr"
        element={
          <Protegida roles={['admin']}>
            <CodigosQR />
          </Protegida>
        }
      />
      <Route
        path="/reservas"
        element={
          <Protegida roles={['admin', 'cajero']}>
            <Reservas />
          </Protegida>
        }
      />
      <Route
        path="/mis-propinas"
        element={
          <Protegida roles={['admin', 'cajero', 'mesero']}>
            <MisPropinas />
          </Protegida>
        }
      />
      <Route
        path="/admin/liquidacion"
        element={
          <Protegida roles={['admin', 'cajero']}>
            <Liquidacion />
          </Protegida>
        }
      />
      <Route
        path="/admin/ajustes"
        element={
          <Protegida roles={['admin']}>
            <Ajustes />
          </Protegida>
        }
      />
      <Route path="*" element={<Navigate to={usuario ? inicioPara(usuario.rol) : '/login'} replace />} />
    </Routes>
  );
}
