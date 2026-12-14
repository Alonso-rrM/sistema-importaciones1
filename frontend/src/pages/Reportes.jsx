/**
 * CENTRO DE REPORTES & ANALÍTICA GERENCIAL:
 * Filtros globales, Cockpit ejecutivo, Alertas operativas, Control de Gastos Operativos (sin FOB/Flete),
 * Ranking de Proveedores y exportaciones a Excel.
 */
import { useCallback, useState } from 'react';
import { BarChart3, Building2, LayoutDashboard, RefreshCw, TrendingUp } from 'lucide-react';
import api from '../services/api';
import { descargarExcel } from '../utils/exportUtils';
import { fechaLocalISO } from '../utils/fechas';
import { mensajeDeError, useInteraccion } from '../context/interaccion';
import useConsulta from '../hooks/useConsulta';
import useDebounce from '../hooks/useDebounce';
import { useImportadores } from '../hooks/useCatalogosCompartidos';
import InputNumero from '../components/InputNumero';
import CockpitEjecutivo from './reportes/CockpitEjecutivo';
import PanelAlertasOperativas from './reportes/PanelAlertasOperativas';
import BibliotecaReportes from './reportes/BibliotecaReportes';
import SeccionGastosOperativos from './reportes/SeccionGastosOperativos';
import SeccionRankingProveedores from './reportes/SeccionRankingProveedores';

const VISTA = Object.freeze({
  RESUMEN: 'RESUMEN',
  OPERATIVOS: 'OPERATIVOS',
  PROVEEDORES: 'PROVEEDORES',
});

/** Fechas de inicio y fin del rango elegido en hora local (null = sin límite). */
function fechasDelRango(rango) {
  const hoy = new Date();
  if (rango === 'MES') return { fecha_inicio: fechaLocalISO(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), fecha_fin: fechaLocalISO(hoy) };
  if (rango === 'TRIMESTRE') {
    const hace90 = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 90);
    return { fecha_inicio: fechaLocalISO(hace90), fecha_fin: fechaLocalISO(hoy) };
  }
  if (rango === 'ANIO') return { fecha_inicio: fechaLocalISO(new Date(hoy.getFullYear(), 0, 1)), fecha_fin: fechaLocalISO(hoy) };
  return { fecha_inicio: null, fecha_fin: null };
}

/** Parámetros comunes del tablero y de las exportaciones Excel. */
function parametrosReporte(rango, idImportador, tcRef) {
  const { fecha_inicio, fecha_fin } = fechasDelRango(rango);
  // El tipo de cambio viaja como TEXTO (regla 14); si lo digitado no es un número válido, se usa el referencial de siempre.
  const params = { tipo_cambio_referencial: /^\d+(\.\d{1,3})?$/.test(String(tcRef).trim()) && Number(tcRef) > 0 ? String(tcRef).trim() : '3.800' };
  if (fecha_inicio) params.fecha_inicio = fecha_inicio;
  if (fecha_fin) params.fecha_fin = fecha_fin;
  if (idImportador) params.id_importador = idImportador;
  return params;
}

const Reportes = () => {
  const { avisar } = useInteraccion();

  const [vistaActiva, setVistaActiva] = useState(VISTA.RESUMEN);
  const [rangoTemporal, setRangoTemporal] = useState('TODOS');
  const [importadorFiltro, setImportadorFiltro] = useState('');
  const [tcRef, setTcRef] = useState('3.800');
  const tcRefDebounced = useDebounce(tcRef, 400);
  const [isExportandoSabana, setIsExportandoSabana] = useState(false);
  const [isExportandoOperativos, setIsExportandoOperativos] = useState(false);
  const [isExportandoProveedores, setIsExportandoProveedores] = useState(false);

  const avisarFallo = useCallback((err) => avisar(`Error al cargar analítica: ${mensajeDeError(err)}`, 'error'), [avisar]);

  const { datos: opcionesImportadores } = useImportadores();

  const consultarCockpit = useCallback(
    (signal) => api.get('/reportes/analytics-cockpit', { params: parametrosReporte(rangoTemporal, importadorFiltro, tcRefDebounced), signal })
      .then((res) => res.data),
    [rangoTemporal, importadorFiltro, tcRefDebounced],
  );
  const { datos: data, cargando: loading, recargar: recargarCockpit } = useConsulta(
    vistaActiva === VISTA.RESUMEN ? consultarCockpit : null,
    { alFallar: avisarFallo },
  );

  const consultarAlertas = useCallback(
    (signal) => api.get('/reportes/alertas-operativas', { params: importadorFiltro ? { id_importador: importadorFiltro } : {}, signal })
      .then((res) => res.data),
    [importadorFiltro],
  );
  const { datos: alertas, cargando: cargandoAlertas, recargar: recargarAlertas } = useConsulta(consultarAlertas, {
    alFallar: avisarFallo,
  });

  const consultarOperativos = useCallback(
    (signal) => api.get('/reportes/gastos-operativos', { params: parametrosReporte(rangoTemporal, importadorFiltro, tcRefDebounced), signal })
      .then((res) => res.data),
    [rangoTemporal, importadorFiltro, tcRefDebounced],
  );
  const { datos: datosOperativos, cargando: cargandoOperativos, recargar: recargarOperativos } = useConsulta(
    vistaActiva === VISTA.OPERATIVOS ? consultarOperativos : null,
    { alFallar: avisarFallo },
  );

  const consultarProveedores = useCallback(
    (signal) => api.get('/reportes/ranking-proveedores', { params: parametrosReporte(rangoTemporal, importadorFiltro, tcRefDebounced), signal })
      .then((res) => res.data),
    [rangoTemporal, importadorFiltro, tcRefDebounced],
  );
  const { datos: datosProveedores, cargando: cargandoProveedores, recargar: recargarProveedores } = useConsulta(
    vistaActiva === VISTA.PROVEEDORES ? consultarProveedores : null,
    { alFallar: avisarFallo },
  );

  const recargarVistaActual = () => {
    if (vistaActiva === VISTA.OPERATIVOS) {
      recargarOperativos().catch(avisarFallo);
    } else if (vistaActiva === VISTA.PROVEEDORES) {
      recargarProveedores().catch(avisarFallo);
    } else {
      Promise.all([recargarCockpit(), recargarAlertas()]).catch(avisarFallo);
    }
  };

  const handleExportarSabana = async () => {
    setIsExportandoSabana(true);
    try {
      await descargarExcel('/reportes/sabana-liquidaciones/exportar', parametrosReporte(rangoTemporal, importadorFiltro, tcRef), 'Sabana_Consolidada_Liquidaciones.xlsx');
    } catch (err) {
      avisar(`Error al exportar Sábana: ${mensajeDeError(err)}`, 'error');
    } finally {
      setIsExportandoSabana(false);
    }
  };

  const handleExportarOperativos = async () => {
    setIsExportandoOperativos(true);
    try {
      await descargarExcel('/reportes/gastos-operativos/exportar', parametrosReporte(rangoTemporal, importadorFiltro, tcRef), 'Gastos_Operativos_Contenedores.xlsx');
    } catch (err) {
      avisar(`Error al exportar Gastos Operativos: ${mensajeDeError(err)}`, 'error');
    } finally {
      setIsExportandoOperativos(false);
    }
  };

  const handleExportarProveedores = async () => {
    setIsExportandoProveedores(true);
    try {
      await descargarExcel('/reportes/ranking-proveedores/exportar', parametrosReporte(rangoTemporal, importadorFiltro, tcRef), 'Ranking_Proveedores_Logisticos.xlsx');
    } catch (err) {
      avisar(`Error al exportar Ranking: ${mensajeDeError(err)}`, 'error');
    } finally {
      setIsExportandoProveedores(false);
    }
  };

  const pipeline = data?.pipeline_logistico || {
    en_transito: 0, en_puerto: 0, en_almacen_temporal_y_retiro: 0, en_almacen_final: 0,
    en_almacen: 0, con_levante: 0, total_contenedores: 0,
  };
  const semaforoUSD = data?.semaforo_tesoreria?.usd || { HASTA_7_DIAS: 0, DE_8_A_30_DIAS: 0, MAS_DE_30_DIAS: 0, total_deuda: 0 };
  const semaforoPEN = data?.semaforo_tesoreria?.pen || { HASTA_7_DIAS: 0, DE_8_A_30_DIAS: 0, MAS_DE_30_DIAS: 0, total_deuda: 0 };
  const etapas = data?.distribucion_etapas || {};
  const totalAlertas = alertas?.resumen?.total_alertas || 0;

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950 text-slate-100 overflow-y-auto font-sans p-5 md:p-8 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-2xl shadow-inner">
            <BarChart3 size={24} className="text-teal-400 shrink-0" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-white tracking-tight">Centro de Reportes & Analítica Gerencial</h1>
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/30">
                Torre de Control
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Pipeline de contenedores, alertas operativas, costos por contenedor y exposición de proveedores
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex bg-slate-900 border border-slate-700 rounded-lg p-0.5">
            {[
              { id: 'TODOS', label: 'Histórico' },
              { id: 'MES', label: 'Este Mes' },
              { id: 'TRIMESTRE', label: '90 Días' },
              { id: 'ANIO', label: 'Este Año' },
            ].map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setRangoTemporal(r.id)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition cursor-pointer ${
                  rangoTemporal === r.id
                    ? 'bg-teal-600 text-white font-bold shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <select
            value={importadorFiltro}
            onChange={(e) => setImportadorFiltro(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-teal-500 max-w-[180px] truncate"
          >
            <option value="">Todos los Importadores</option>
            {opcionesImportadores.map((imp) => (
              <option key={imp.id_importador} value={imp.id_importador}>{imp.nombre}</option>
            ))}
          </select>

          <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs">
            <span className="text-slate-400 text-[10px]">T.C:</span>
            <InputNumero
              step="0.001"
              min="0.001"
              value={tcRef}
              onChange={(e) => setTcRef(e.target.value)}
              className="w-16 bg-slate-950 border border-slate-700 rounded px-1 text-center text-xs text-white font-mono"
              title="Tipo de cambio referencial para consolidar gastos en USD"
            />
          </div>

          <button
            type="button"
            onClick={recargarVistaActual}
            className="p-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-slate-300 text-xs transition cursor-pointer"
            title="Refrescar métricas"
          >
            <RefreshCw size={14} className="shrink-0" />
          </button>
        </div>
      </header>

      {/* PESTAÑAS DEL CENTRO DE REPORTES */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setVistaActiva(VISTA.RESUMEN)}
          className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
            vistaActiva === VISTA.RESUMEN
              ? 'bg-teal-600/20 text-teal-300 border border-teal-500/40'
              : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <LayoutDashboard size={14} />
          <span>Resumen & Alertas</span>
          {totalAlertas > 0 && (
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-rose-500/25 text-rose-300 border border-rose-500/40">
              {totalAlertas}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setVistaActiva(VISTA.OPERATIVOS)}
          className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
            vistaActiva === VISTA.OPERATIVOS
              ? 'bg-teal-600/20 text-teal-300 border border-teal-500/40'
              : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <TrendingUp size={14} />
          <span>Gastos Operativos (Sin FOB/Flete)</span>
        </button>

        <button
          type="button"
          onClick={() => setVistaActiva(VISTA.PROVEEDORES)}
          className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
            vistaActiva === VISTA.PROVEEDORES
              ? 'bg-purple-600/20 text-purple-300 border border-purple-500/40'
              : 'bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800'
          }`}
        >
          <Building2 size={14} />
          <span>Ranking Proveedores</span>
        </button>
      </div>

      {vistaActiva === VISTA.RESUMEN && (
        <>
          <PanelAlertasOperativas alertas={alertas} loading={cargandoAlertas} />
          <CockpitEjecutivo
            pipeline={pipeline}
            semaforoUSD={semaforoUSD}
            semaforoPEN={semaforoPEN}
            etapas={etapas}
            loading={loading}
          />
          <BibliotecaReportes
            rangoTemporal={rangoTemporal}
            isExportandoSabana={isExportandoSabana}
            onExportarSabana={handleExportarSabana}
            onAbrirGastosOperativos={() => setVistaActiva(VISTA.OPERATIVOS)}
            onAbrirRankingProveedores={() => setVistaActiva(VISTA.PROVEEDORES)}
          />
        </>
      )}

      {vistaActiva === VISTA.OPERATIVOS && (
        <SeccionGastosOperativos
          data={datosOperativos}
          loading={cargandoOperativos}
          isExportando={isExportandoOperativos}
          onExportar={handleExportarOperativos}
        />
      )}

      {vistaActiva === VISTA.PROVEEDORES && (
        <SeccionRankingProveedores
          data={datosProveedores}
          loading={cargandoProveedores}
          isExportando={isExportandoProveedores}
          onExportar={handleExportarProveedores}
        />
      )}
    </div>
  );
};

export default Reportes;
