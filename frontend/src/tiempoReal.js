import { useEffect } from 'react';
import { io } from 'socket.io-client';

// Una sola conexión para toda la app (pasa por el proxy de Vite)
export const socket = io();

// Ejecuta `handler` cada vez que el servidor avisa `evento`
export function useEvento(evento, handler) {
  useEffect(() => {
    socket.on(evento, handler);
    return () => socket.off(evento, handler);
  }, [evento, handler]);
}
