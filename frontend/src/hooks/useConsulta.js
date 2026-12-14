/**
 * Carga datos del servidor y los mantiene al día cuando cambian los parámetros de la consulta.
 *
 *   const consultar = useCallback((signal) => api.get('/gastos/', { params, signal }).then((r) => r.data), [params...]);
 *   const { datos, cargando, error, recargar, setDatos } = useConsulta(consultar, { inicial: [] });
 *
 * Blindaje:
 * - Usa un contador de secuencia monotónico (`seqRef`) y `AbortController` tanto en el efecto
 *   como en `recargar()`: ninguna respuesta tardía puede pisar datos más nuevos ni atascar `cargando`.
 * - Usa `useEffectEvent` para `alFallar` (sin eslint-disable ni closures obsoletos).
 * - Si `consultar` pasa a `null`, devuelve `inicial` (no retiene datos fantasma del registro anterior).
 * - Si falla una consulta nueva (`de !== consultar`), limpia los datos a `inicial` para evitar mostrar
 *   información del registro anterior bajo el encabezado del nuevo.
 */
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';

function esAbortado(error) {
  return error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError' || error?.name === 'AbortError';
}

export default function useConsulta(consultar, { inicial = null, alFallar } = {}) {
  const [estado, setEstado] = useState({ datos: inicial, error: null, de: null, recargando: false });
  const seqRef = useRef(0);
  const abortRef = useRef(null);
  const montadoRef = useRef(true);
  const inicialRef = useRef(inicial);

  const notificarFallo = useEffectEvent((err) => {
    alFallar?.(err);
  });

  useEffect(() => {
    inicialRef.current = inicial;
  }, [inicial]);

  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    abortRef.current?.abort();
    if (!consultar) return undefined;

    const seq = ++seqRef.current;
    const controlador = new AbortController();
    abortRef.current = controlador;

    consultar(controlador.signal)
      .then((datos) => {
        if (!montadoRef.current || seq !== seqRef.current) return;
        setEstado({ datos, error: null, de: consultar, recargando: false });
      })
      .catch((error) => {
        if (!montadoRef.current || seq !== seqRef.current || esAbortado(error)) return;
        setEstado((anterior) => ({
          datos: anterior.de === consultar ? anterior.datos : inicialRef.current,
          error,
          de: consultar,
          recargando: false,
        }));
        notificarFallo(error);
      });

    return () => {
      controlador.abort();
    };
  }, [consultar]);

  const recargar = useCallback(async () => {
    if (!consultar) return undefined;
    abortRef.current?.abort();
    const seq = ++seqRef.current;
    const controlador = new AbortController();
    abortRef.current = controlador;

    setEstado((anterior) => ({ ...anterior, recargando: true }));
    try {
      const datos = await consultar(controlador.signal);
      if (montadoRef.current && seq === seqRef.current) {
        setEstado({ datos, error: null, de: consultar, recargando: false });
      }
      return datos;
    } catch (error) {
      if (!montadoRef.current || seq !== seqRef.current || esAbortado(error)) return undefined;
      setEstado((anterior) => ({ ...anterior, error, de: consultar, recargando: false }));
      throw error;
    }
  }, [consultar]);

  const setDatos = useCallback((actualizar) => {
    setEstado((anterior) => ({
      ...anterior,
      datos: typeof actualizar === 'function' ? actualizar(anterior.datos) : actualizar,
    }));
  }, []);

  const activo = Boolean(consultar);
  return {
    datos: activo ? estado.datos : inicial,
    error: activo ? estado.error : null,
    cargando: activo && (estado.de !== consultar || estado.recargando),
    recargar,
    setDatos,
  };
}
