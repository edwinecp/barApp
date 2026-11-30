import axios from 'axios';
import { cerrarSesion } from './sesion.js';

// En producción el backend vive en otro dominio (VITE_API_URL); en desarrollo, el proxy de Vite lo atiende en /api
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');

const api = axios.create({ baseURL: `${API_URL}/api` });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config.url.includes('/auth/login')) {
      cerrarSesion();
      window.location.href = '/login';
    }
    return Promise.reject(err);
  },
);

export const mensajeError = (err) => err.response?.data?.error || 'No se pudo conectar con el servidor';

export default api;
