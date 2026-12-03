import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { API_URL } from './api.js';

// Una sola conexión para toda la app (en desarrollo pasa por el proxy de Vite; en producción va al backend).
// Pide sesión, así que se conecta con la primera pantalla que la usa, no en el login ni en el menú de clientes.
export const socket = io(API_URL || undefined, {
  autoConnect: false,
  auth: (enviar) => enviar({ token: localStorage.getItem('token') }),
});

// Si el servidor la rechaza, socket.io no reintenta solo (pudo ser una falla pasajera de la base)
socket.on('connect_error', () => {
  if (!socket.active) setTimeout(() => localStorage.getItem('token') && socket.connect(), 5000);
});

// Ejecuta `handler` cada vez que el servidor avisa `evento`
export function useEvento(evento, handler) {
  useEffect(() => {
    socket.on(evento, handler);
    if (!socket.active) socket.connect();
    return () => socket.off(evento, handler);
  }, [evento, handler]);
}
