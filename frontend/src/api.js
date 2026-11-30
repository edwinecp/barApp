import axios from 'axios';
import { cerrarSesion } from './sesion.js';

const api = axios.create({ baseURL: '/api' });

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
