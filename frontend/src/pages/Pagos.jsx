/**
 * LIQUIDACIÓN DE PAGOS (Tesorería)
 * Compone la pantalla; cada parte vive en pages/pagos/:
 *   EncabezadoPagos (TC del día) · BandejaObligaciones · PanelLiquidacion · HistorialPagos
 */
import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Banknote, FileText } from 'lucide-react';
import api from '../services/api';
import { avisoDeCarga, useInteraccion } from '../context/interaccion';
import useConsulta from '../hooks/useConsulta';
import useDebounce from '../hooks/useDebounce';
import { useBancos, useImportadores, useProveedores } from '../hooks/useCatalogosCompartidos';
import { obtenerRol } from '../utils/session';
import { ESTADO_PAGO, ROL } from '../constants';
import EncabezadoPagos from './pagos/EncabezadoPagos';
import BandejaObligaciones, { FILTRO_PENDIENTES } from './pagos/BandejaObligaciones';
import PanelLiquidacion from './pagos/PanelLiquidacion';
import PanelPagoLote from './pagos/PanelPagoLote';
import HistorialPagos from './pagos/HistorialPagos';
import useHistorialPagos from './pagos/useHistorialPagos';
import useTipoCambioDelDia from './pagos/useTipoCambioDelDia';

const PESTANA = Object.freeze({ REGISTRAR: 'REGISTRAR', HISTORIAL: 'HISTORIAL' });

const Pagos = () => {
  const { avisar } = useInteraccion();
  const location = useLocation();
  // Rol solo para la interfaz (los permisos reales los valida el backend).
  // Solo Admin y Tesorería liquidan pagos; Logística y Auditoría quedan en modo consulta.
  const userRole = obtenerRol();
  const esUsuarioOperaciones = ![ROL.SUPERADMIN, ROL.FINANZAS].includes(userRole);

  const [activeTab, setActiveTab] = useState(PESTANA.REGISTRAR);
  const {
    tcOficial, tcSugerido, registrar: registrarTcOficial, consultarSunat, consultandoSunat,
  } = useTipoCambioDelDia();
  const historial = useHistorialPagos(activeTab === PESTANA.HISTORIAL);

  const { datos: bancos } = useBancos();
  const { datos: importadores } = useImportadores();
  const { datos: proveedores } = useProveedores();

  // ----- Bandeja de obligaciones -----
  const [busqueda, setBusqueda] = useState('');
  const busquedaDiferida = useDebounce(busqueda, 400);
  const [filtro, setFiltro] = useState(FILTRO_PENDIENTES);
  const [importadorFiltro, setImportadorFiltro] = useState('');
  const [proveedorFiltro, setProveedorFiltro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(20);
  const consultarGastos = useCallback((signal) => api.get('/gastos/', {
    params: {
      page: pagina,
      limit: limite,
      estado_pago: filtro || undefined,
      id_importador: importadorFiltro || undefined,
      id_proveedor: proveedorFiltro || undefined,
      search: busquedaDiferida.trim() || undefined,
    },
    signal,
  }).then((r) => r.data), [pagina, limite, filtro, importadorFiltro, proveedorFiltro, busquedaDiferida]);
  const { datos: paginaGastos, cargando, recargar } = useConsulta(consultarGastos, {
    alFallar: (error) => avisoDeCarga(avisar, 'las obligaciones')(error),
  });
  const gastos = paginaGastos?.data || [];

  // ----- Obligación seleccionada -----
  // `seleccion.vez` cambia en cada clic: el panel se vuelve a montar y su formulario empieza limpio
  const [seleccion, setSeleccion] = useState({ gasto: null, vez: 0 });
  const seleccionar = (gasto) => setSeleccion((s) => ({ gasto, vez: s.vez + 1 }));
  // Datos frescos del seleccionado tras un pago o una anulación (mismo gasto, sin reiniciar el panel)
  const gastoSeleccionado = gastos.find((g) => g.id_gasto === seleccion.gasto?.id_gasto) || seleccion.gasto;

  // ----- Canasta de Pago por Lote (persiste al cambiar búsqueda/filtros para sumar varios contenedores) -----
  const [seleccionLote, setSeleccionLote] = useState([]);
  const loteActualizado = seleccionLote
    .map((s) => gastos.find((g) => g.id_gasto === s.id_gasto) || s)
    .filter((g) => g.estado_pago !== ESTADO_PAGO.PAGADO);
  const loteIds = new Set(loteActualizado.map((g) => g.id_gasto));
  const enModoLote = !esUsuarioOperaciones && loteActualizado.length >= 1;

  const toggleLote = (gasto) => {
    if (gasto.estado_pago === ESTADO_PAGO.PAGADO) return;
    setSeleccionLote((prev) => {
      if (prev.some((g) => g.id_gasto === gasto.id_gasto)) {
        return prev.filter((g) => g.id_gasto !== gasto.id_gasto);
      }
      if (prev.length > 0 && prev[0].id_importador !== gasto.id_importador) {
        avisar('Solo puede agrupar en un mismo lote gastos del mismo importador.', 'advertencia');
        return prev;
      }
      return [...prev, gasto];
    });
  };
  const quitarDeLote = (idGasto) => setSeleccionLote((prev) => prev.filter((g) => g.id_gasto !== idGasto));
  const limpiarLote = () => setSeleccionLote([]);

  const recargarGastos = async (idGastoPagado = null) => {
    try {
      const nuevaPagina = await recargar();
      if (!nuevaPagina) return;
      const listaNueva = nuevaPagina.data || [];
      if (idGastoPagado && seleccion.gasto?.id_gasto === idGastoPagado) {
        const actualizado = listaNueva.find((g) => g.id_gasto === idGastoPagado);
        if (actualizado) {
          setSeleccion((s) => ({ gasto: actualizado, vez: s.vez }));
        } else {
          // El gasto salió de la bandeja activa (p. ej. quedó 100% PAGADO): obtener su versión real para no congelar el estado anterior
          try {
            const res = await api.get('/gastos/', { params: { id_gasto: idGastoPagado, limit: 1 } });
            const fresco = res.data?.data?.[0] || null;
            setSeleccion((s) => ({ gasto: fresco, vez: s.vez + 1 }));
          } catch {
            setSeleccion((s) => ({ gasto: null, vez: s.vez + 1 }));
          }
        }
      }
    } catch (error) {
      avisoDeCarga(avisar, 'las obligaciones')(error);
    }
  };

  // ?gasto_id=... en la URL: busca por ID exacto (funciona incluso con miles de facturas)
  const idGastoEnUrl = new URLSearchParams(location.search).get('gasto_id');
  useEffect(() => {
    if (!idGastoEnUrl) return undefined;
    const idNum = Number(idGastoEnUrl);
    if (!Number.isInteger(idNum) || idNum <= 0) return undefined;
    const controlador = new AbortController();
    api.get('/gastos/', { params: { id_gasto: idNum, limit: 1 }, signal: controlador.signal })
      .then((res) => {
        const encontrado = res.data?.data?.[0] || null;
        if (encontrado) setSeleccion((s) => ({ gasto: encontrado, vez: s.vez + 1 }));
      })
      .catch((error) => {
        if (error?.code !== 'ERR_CANCELED') avisoDeCarga(avisar, `el gasto #${idNum}`)(error);
      });
    return () => controlador.abort();
  }, [idGastoEnUrl, avisar]);

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950 text-slate-100 overflow-hidden font-sans">
      <EncabezadoPagos
        tcOficial={tcOficial}
        onRegistrarTc={registrarTcOficial}
        onConsultarSunat={consultarSunat}
        consultandoSunat={consultandoSunat}
        esUsuarioOperaciones={esUsuarioOperaciones}
        userRole={userRole}
      />

      {/* SELECTOR DE PESTAÑAS TESORERÍA */}
      <div className="px-6 pt-2 bg-slate-900/60 border-b border-slate-800 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab(PESTANA.REGISTRAR)}
          className={`px-4 py-2 text-xs font-bold rounded-t-lg transition-all border-b-2 flex items-center gap-2 cursor-pointer ${activeTab === PESTANA.REGISTRAR
              ? 'bg-slate-950 text-purple-400 border-purple-500 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 border-transparent hover:bg-slate-800/50'
            }`}
        >
          <Banknote size={15} className="inline-block shrink-0" />
          <span>Registrar Nuevo Pago</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab(PESTANA.HISTORIAL)}
          className={`px-4 py-2 text-xs font-bold rounded-t-lg transition-all border-b-2 flex items-center gap-2 cursor-pointer ${activeTab === PESTANA.HISTORIAL
              ? 'bg-slate-950 text-purple-400 border-purple-500 shadow-sm'
              : 'text-slate-400 hover:text-slate-200 border-transparent hover:bg-slate-800/50'
            }`}
        >
          <FileText size={15} className="inline-block shrink-0" />
          <span>Historial de Pagos Realizados</span>
          {historial.totalRegistros > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-purple-500/20 text-purple-300 font-mono">
              {historial.totalRegistros}
            </span>
          )}
        </button>
      </div>

      {activeTab === PESTANA.REGISTRAR && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 min-h-0 overflow-hidden">
          <BandejaObligaciones
            gastos={gastos} cargando={cargando} seleccionado={gastoSeleccionado} onSeleccionar={seleccionar}
            busqueda={busqueda} setBusqueda={setBusqueda} filtro={filtro} setFiltro={setFiltro}
            importadores={importadores} importadorFiltro={importadorFiltro} setImportadorFiltro={setImportadorFiltro}
            proveedores={proveedores} proveedorFiltro={proveedorFiltro} setProveedorFiltro={setProveedorFiltro}
            pagina={pagina} setPagina={setPagina} limite={limite} setLimite={setLimite}
            totalPaginas={paginaGastos?.total_paginas || 1} totalRegistros={paginaGastos?.total_registros || 0}
            loteIds={loteIds} loteGastos={loteActualizado} onToggleLote={toggleLote}
            onQuitarDeLote={quitarDeLote} onLimpiarLote={limpiarLote} permitirLote={!esUsuarioOperaciones}
          />
          {enModoLote ? (
            <PanelPagoLote
              key={`lote-${loteActualizado[0]?.id_importador ?? 'none'}`}
              gastos={loteActualizado}
              bancos={bancos}
              tcSugerido={tcSugerido}
              esUsuarioOperaciones={esUsuarioOperaciones}
              onPagoRegistrado={recargarGastos}
              onQuitarGasto={quitarDeLote}
              onLimpiarLote={limpiarLote}
            />
          ) : (
            <PanelLiquidacion
              key={`${gastoSeleccionado?.id_gasto ?? 'ninguno'}-${seleccion.vez}`}
              gasto={gastoSeleccionado} bancos={bancos} tcSugerido={tcSugerido}
              esUsuarioOperaciones={esUsuarioOperaciones} onPagoRegistrado={recargarGastos}
            />
          )}
        </div>
      )}

      {activeTab === PESTANA.HISTORIAL && (
        <HistorialPagos historial={historial} onPagoAnulado={() => recargarGastos()} esUsuarioOperaciones={esUsuarioOperaciones} />
      )}
    </div>
  );
};

export default Pagos;
