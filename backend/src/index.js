import { readFileSync } from 'node:fs';
import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';

import { usuarioDe } from './auth.js';
import { gastar, ipDe } from './limite.js';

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
if (process.env.JWT_SECRET === 'cambia-esto-por-una-clave-larga-y-secreta') {
  console.error('✖ JWT_SECRET es el del ejemplo, que es público: pon uno propio, largo y al azar.');
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
// En producción solo el frontend publicado (FRONTEND_URL, separadas por coma); en desarrollo, cualquiera
const origenes = process.env.FRONTEND_URL ? process.env.FRONTEND_URL.split(',').map((o) => o.trim().replace(/\/+$/, '')) : '*';
app.use(cors({ origin: origenes }));
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Strict-Transport-Security': 'max-age=31536000',
    'Cache-Control': 'no-store', // ventas y caja no se guardan en el navegador (las fotos ponen el suyo)
  });
  // Freno a quien inunde el servidor; alto, porque todo el bar sale por la misma dirección
  if (!gastar(`api:${ipDe(req)}`, 3000, 60_000)) return res.status(429).json({ error: 'Demasiadas solicitudes, espera un momento' });
  next();
});
app.use(express.json());

const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
app.get('/api/salud', (req, res) => res.json({ ok: true, version, commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) })); // para saber qué quedó publicado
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

// Datos que la base rechaza (un id que no es número, un valor fuera de rango…): error de quien pide, no del servidor
const DATO_INVALIDO = ['22P02', '22003', '22007', '22008', '23502', '23503', '23514'];

// Manejo central de errores
app.use((err, req, res, next) => {
  if (DATO_INVALIDO.includes(err.code)) {
    console.error(err.message);
    return res.status(400).json({ error: 'Hay un dato que no es válido' });
  }
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status < 500 ? err.message : 'Error interno del servidor' });
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: origenes }, maxHttpBufferSize: 10_000 });
// Solo usuarios del bar reciben los avisos en tiempo real
io.use((socket, next) => usuarioDe(socket.handshake.auth?.token).then(() => next(), () => next(new Error('Sin sesión'))));
app.set('io', io);

const PORT = process.env.PORT || 4000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`✔ API del bar escuchando en http://localhost:${PORT}`);
});
