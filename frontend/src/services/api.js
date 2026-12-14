import axios from 'axios';
import { limpiarSesionLocal } from '../utils/session';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000',
  timeout: 15000,
  // La sesión viaja en una cookie httpOnly: hay que permitir que el navegador la envíe
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    // Requerido por la protección CSRF del backend en toda escritura autenticada por cookie
    'X-Requested-With': 'XMLHttpRequest',
  },
});

let redirigiendoALogin = false;

/** True solo para las rutas propias de autenticación (/login y /me exacto, NO /usuarios/me/clave). */
function esRutaAuth(url = '') {
  const ruta = String(url).split('?')[0].replace(/\/+$/, '');
  return ruta === '/login' || ruta.endsWith('/login') || ruta === '/me' || ruta === '/api/me';
}

// Response Interceptor:
// 1. Si una descarga con responseType='blob' devuelve error JSON, lo decodifica para que mensajeDeError() muestre el mensaje real.
// 2. Si la sesión expiró o no existe (401), limpia y redirige al login una sola vez.
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const data = error?.response?.data;
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      const tipo = data.type || '';
      if (tipo.includes('json') || tipo.includes('text') || !tipo) {
        try {
          const texto = await data.text();
          error.response.data = JSON.parse(texto);
        } catch {
          // Si no es JSON válido, se mantiene el error original
        }
      }
    }

    if (error.response && error.response.status === 401) {
      const url = error.config?.url || '';
      if (!esRutaAuth(url) && !redirigiendoALogin) {
        redirigiendoALogin = true;
        limpiarSesionLocal();
        if (window.location.pathname !== '/login') {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  },
);

export default api;
