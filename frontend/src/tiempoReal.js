import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { API_URL } from './api.js';

// Una sola conexión para toda la app (en desarrollo pasa por el proxy de Vite; en producción va al backend)
export const socket = io(API_URL || undefined);

// Ejecuta `handler` cada vez que el servidor avisa `evento`
export function useEvento(evento, handler) {
  useEffect(() => {
    socket.on(evento, handler);
    return () => socket.off(evento, handler);
  }, [evento, handler]);
}
