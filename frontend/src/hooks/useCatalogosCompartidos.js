/**
 * Hooks de catálogos compartidos sobre TanStack Query v5.
 * Evita descargar los mismos catálogos una y otra vez al cambiar entre Logística, Gastos,
 * Vouchers, Pagos, Reportes y Agencias, y los invalida automáticamente cuando alguien crea o modifica un registro.
 */
import { useEffect, useEffectEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../services/api';
import queryClient from '../services/queryClient';
import { avisoDeCarga, useInteraccion } from '../context/interaccion';

const ARREGLO_VACIO = Object.freeze([]);

export const CLAVE_CATALOGO = Object.freeze({
  bancos: ['catalogo', 'bancos'],
  importadores: ['catalogo', 'importadores'],
  proveedores: ['catalogo', 'proveedores'],
  conceptos: ['catalogo', 'conceptos'],
  'tipos-documento': ['catalogo', 'tipos-documento'],
  agentes: ['catalogo', 'agentes'],
  almacenes: ['catalogo', 'almacenes'],
});

const normalizarLista = (datos) => {
  if (Array.isArray(datos)) return datos;
  return Array.isArray(datos?.data) ? datos.data : [];
};

function useCatalogoCompartido(ruta, etiqueta) {
  const { avisar } = useInteraccion();
  const clave = CLAVE_CATALOGO[ruta] || ['catalogo', ruta];

  const consulta = useQuery({
    queryKey: clave,
    queryFn: ({ signal }) => api.get(`/${ruta}/`, { signal }).then((res) => normalizarLista(res.data)),
  });

  const notificarFallo = useEffectEvent((error) => {
    avisoDeCarga(avisar, etiqueta)(error);
  });

  useEffect(() => {
    if (consulta.error) notificarFallo(consulta.error);
  }, [consulta.error]);

  return {
    datos: consulta.data ?? ARREGLO_VACIO,
    cargando: consulta.isPending,
    recargar: consulta.refetch,
  };
}

export const useBancos = () => useCatalogoCompartido('bancos', 'los bancos');
export const useImportadores = () => useCatalogoCompartido('importadores', 'los importadores');
export const useProveedores = () => useCatalogoCompartido('proveedores', 'los proveedores');
export const useConceptos = () => useCatalogoCompartido('conceptos', 'los conceptos');
export const useTiposDocumento = () => useCatalogoCompartido('tipos-documento', 'los tipos de documento');
export const useAgentes = () => useCatalogoCompartido('agentes', 'las agencias de aduana');
export const useAlmacenes = () => useCatalogoCompartido('almacenes', 'los almacenes');

/** Invalida el caché de un catálogo (ej. 'proveedores') para que todas las pantallas se refresquen. */
export function invalidarCatalogo(ruta) {
  const clave = CLAVE_CATALOGO[ruta] || ['catalogo', ruta];
  return queryClient.invalidateQueries({ queryKey: clave });
}

/** Inserta optimísticamente un proveedor recién creado en el caché compartido e invalida en segundo plano. */
export function registrarProveedorEnCache(nuevoProveedor) {
  if (!nuevoProveedor) return;
  queryClient.setQueryData(CLAVE_CATALOGO.proveedores, (prev) => {
    const lista = Array.isArray(prev) ? prev : [];
    if (lista.some((p) => p.id_proveedor === nuevoProveedor.id_proveedor)) return lista;
    return [nuevoProveedor, ...lista];
  });
  queryClient.invalidateQueries({ queryKey: CLAVE_CATALOGO.proveedores });
}
