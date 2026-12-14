/**
 * Cliente compartido de TanStack Query v5 para el ERP.
 * Centraliza el caché en memoria de catálogos de referencia (proveedores, importadores, bancos,
 * conceptos, agentes, almacenes, tipos de documento) y su invalidación automática al editarlos.
 */
import { QueryClient } from '@tanstack/react-query';

export const TIEMPO_FRESCO_CATALOGOS_MS = 5 * 60 * 1000; // 5 minutos
export const TIEMPO_RETENCION_CACHE_MS = 15 * 60 * 1000; // 15 minutos

export function crearQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: TIEMPO_FRESCO_CATALOGOS_MS,
        gcTime: TIEMPO_RETENCION_CACHE_MS,
        refetchOnWindowFocus: false,
        retry: (intentos, error) => {
          const estado = error?.response?.status;
          // Nunca reintentar errores del cliente (4xx) ni peticiones canceladas
          if (estado && estado >= 400 && estado < 500) return false;
          if (error?.name === 'CanceledError' || error?.code === 'ERR_CANCELED') return false;
          return intentos < 1;
        },
      },
    },
  });
}

const queryClient = crearQueryClient();

export default queryClient;
