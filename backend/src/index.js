import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';

import authRoutes from './routes/auth.js';
import salonesRoutes from './routes/salones.js';
import cartaRoutes from './routes/carta.js';
import cuentasRoutes from './routes/cuentas.js';
import barraRoutes from './routes/barra.js';
import usuariosRoutes from './routes/usuarios.js';
import insumosRoutes from './routes/insumos.js';
import inventarioRoutes from './routes/inventario.js';
import turnosRoutes from './routes/turnos.js';
import reportesRoutes from './routes/reportes.js';
import promocionesRoutes from './routes/promociones.js';
import publicoRoutes from './routes/publico.js';
import reservasRoutes from './routes/reservas.js';
import configuracionRoutes from './routes/configuracion.js';
import liquidacionesRoutes from './routes/liquidaciones.js';

if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
  console.error('✖ Falta DATABASE_URL o JWT_SECRET. Copia .env.example como .env y complétalo.');
  process.exit(1);
}

const app = express();
// En producción solo el frontend publicado (FRONTEND_URL, separadas por coma); en desarrollo, cualquiera
const origenes = process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',').map((o) => o.trim().replace(/\/+$/, '')) : '*';
app.use(cors({ origin: origenes }));
app.use(express.json());

app.get('/api/salud', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRoutes);
app.use('/api/salones', salonesRoutes);
app.use('/api/carta', cartaRoutes);
app.use('/api/cuentas', cuentasRoutes);
app.use('/api/barra', barraRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/insumos', insumosRoutes);
app.use('/api/inventario', inventarioRoutes);
app.use('/api/turnos', turnosRoutes);
app.use('/api/reportes', reportesRoutes);
app.use('/api/promociones', promocionesRoutes);
app.use('/api/publico', publicoRoutes);
app.use('/api/reservas', reservasRoutes);
app.use('/api/configuracion', configuracionRoutes);
app.use('/api/liquidaciones', liquidacionesRoutes);

app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

// Manejo central de errores
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status < 500 ? err.message : 'Error interno del servidor' });
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: origenes } });
app.set('io', io);

const PORT = process.env.PORT || 4000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`✔ API del bar escuchando en http://localhost:${PORT}`);
});
