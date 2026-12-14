/** Tipo de cambio oficial SUNAT del día: lectura, consulta automática (ApiPeru) y registro/corrección. */
import { useCallback, useState } from 'react';
import api from '../../services/api';
import useConsulta from '../../hooks/useConsulta';
import { mensajeDeError, useInteraccion } from '../../context/interaccion';
import { hoyLocalISO } from '../../utils/fechas';

export const hoyISO = hoyLocalISO;

// Número positivo con hasta 3 decimales (ej. 3.477)
const validarTc = (valor) => (/^\d{1,2}(\.\d{1,3})?$/.test(valor) && parseFloat(valor) > 0
  ? null : 'Ingrese un número positivo con hasta 3 decimales (ej. 3.477).');

export default function useTipoCambioDelDia() {
  const { avisar, pedirDatos } = useInteraccion();
  const [consultandoSunat, setConsultandoSunat] = useState(false);
  // Solo 404 significa "no registrado hoy"; otros errores se informan al usuario
  const consultar = useCallback(
    (signal) => api.get(`/tipo-cambio/${hoyLocalISO()}`, { signal })
      .then((r) => r.data)
      .catch((err) => {
        if (err?.response?.status === 404) return null;
        throw err;
      }),
    [],
  );
  const { datos: tcOficial, setDatos } = useConsulta(consultar, {
    alFallar: (err) => avisar(`No se pudo consultar el TC del día: ${mensajeDeError(err)}`, 'advertencia'),
  });

  const registrar = async (sugeridoSunat = null) => {
    const origen = sugeridoSunat && typeof sugeridoSunat === 'object' && 'precio_venta' in sugeridoSunat
      ? sugeridoSunat
      : null;
    const ventaInicial = origen?.precio_venta
      ? parseFloat(origen.precio_venta).toFixed(3)
      : (tcOficial?.precio_venta ? parseFloat(tcOficial.precio_venta).toFixed(3) : '');
    const compraInicial = origen?.precio_compra
      ? parseFloat(origen.precio_compra).toFixed(3)
      : (tcOficial?.precio_compra ? parseFloat(tcOficial.precio_compra).toFixed(3) : '');

    const datos = await pedirDatos({
      titulo: origen
        ? 'Confirmar TC oficial SUNAT obtenido'
        : (tcOficial ? 'Corregir TC oficial SUNAT de hoy' : 'Registrar TC oficial SUNAT de hoy'),
      mensaje: origen
        ? `Valores consultados en SUNAT (fecha publicada: ${origen.fecha_sunat || hoyISO()}). Confirme para guardarlos hoy.`
        : 'Copie los valores publicados por SUNAT para la fecha de hoy.',
      textoAceptar: 'Guardar tipo de cambio',
      campos: [
        { nombre: 'venta', etiqueta: 'Precio de VENTA', placeholder: 'ej. 3.477', modoEntrada: 'decimal',
          valorInicial: ventaInicial, validar: validarTc },
        { nombre: 'compra', etiqueta: 'Precio de COMPRA', placeholder: 'ej. 3.470', modoEntrada: 'decimal',
          valorInicial: compraInicial, validar: validarTc },
      ],
    });
    if (!datos) return;
    try {
      // Se envían como texto: el servidor los guarda como decimales exactos (sin errores de coma flotante)
      const res = await api.put('/tipo-cambio/', { fecha: hoyISO(), precio_compra: datos.compra, precio_venta: datos.venta });
      setDatos(res.data);
      avisar('✅ Tipo de cambio del día guardado.', 'exito');
    } catch (err) {
      avisar(`No se pudo registrar el TC: ${mensajeDeError(err)}`, 'error');
    }
  };

  const consultarSunat = async () => {
    if (consultandoSunat) return;
    setConsultandoSunat(true);
    try {
      const res = await api.get('/sunat/tipo-cambio', { params: { fecha: hoyISO() } });
      setConsultandoSunat(false);
      await registrar(res.data);
    } catch (err) {
      setConsultandoSunat(false);
      avisar(
        `No se pudo consultar el TC en SUNAT: ${mensajeDeError(err)}. Puede registrarlo con «Manual».`,
        'advertencia',
      );
    }
  };

  const tcSugerido = tcOficial?.precio_venta ? parseFloat(tcOficial.precio_venta).toFixed(3) : '3.750';
  return { tcOficial, tcSugerido, registrar, consultarSunat, consultandoSunat };
}
