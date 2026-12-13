/**
 * CENTRO DE REPORTES & ANALÍTICA GERENCIAL: filtros globales, cockpit en vivo y descarga de sábanas.
 * Partes en pages/reportes/: CockpitEjecutivo · BibliotecaReportes
 */
import { useCallback, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import api from '../services/api';
import { descargarExcel } from '../utils/exportUtils';
import { mensajeDeError, useInteraccion } from '../context/interaccion';
import useConsulta from '../hooks/useConsulta';
import CockpitEjecutivo from './reportes/CockpitEjecutivo';
import BibliotecaReportes from './reportes/BibliotecaReportes';

/** Fechas de inicio y fin del rango elegido (null = sin límite). */
function fechasDelRango(rango) {
  const hoy = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  if (rango === 'MES') return { fecha_inicio: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), fecha_fin: iso(hoy) };
  if (rango === 'TRIMESTRE') {
    const hace90 = new Date();
    hace90.setDate(hace90.getDate() - 90);
    return { fecha_inicio: iso(hace90), fecha_fin: iso(hoy) };
  }
  if (rango === 'ANIO') return { fecha_inicio: iso(new Date(hoy.getFullYear(), 0, 1)), fecha_fin: iso(hoy) };
  return { fecha_inicio: null, fecha_fin: null };
}

/** Parámetros comunes del tablero y de la sábana de liquidaciones. */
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

  const [rangoTemporal, setRangoTemporal] = useState('TODOS');
  const [importadorFiltro, setImportadorFiltro] = useState('');
  const [tcRef, setTcRef] = useState('3.800');
  const [isExportandoSabana, setIsExportandoSabana] = useState(false);

  const avisarFallo = (err) => avisar(`Error al cargar analítica: ${mensajeDeError(err)}`, 'error');

  const consultarImportadores = useCallback(
    () => api.get('/importadores/').then((res) => res.data?.data || res.data || []),
    [],
  );
  const { datos: opcionesImportadores } = useConsulta(consultarImportadores, { inicial: [] });

  const consultarCockpit = useCallback(
    (signal) => api.get('/reportes/analytics-cockpit', { params: parametrosReporte(rangoTemporal, importadorFiltro, tcRef), signal })
      .then((res) => res.data),
    [rangoTemporal, importadorFiltro, tcRef],
  );
  const { datos: data, cargando: loading, recargar } = useConsulta(consultarCockpit, { alFallar: avisarFallo });
  const cargarCockpit = () => recargar().catch(avisarFallo);

  const handleExportarSabana = async () => {
    setIsExportandoSabana(true);
    try {
      const params = parametrosReporte(rangoTemporal, importadorFiltro, tcRef);
      await descargarExcel('/reportes/sabana-liquidaciones/exportar', params, 'Sabana_Consolidada_Liquidaciones.xlsx');
    } catch (err) {
      avisar(`Error al exportar Sábana: ${mensajeDeError(err)}`, 'error');
    } finally {
      setIsExportandoSabana(false);
    }
  };

  const pipeline = data?.pipeline_logistico || {
    en_transito: 0, en_puerto: 0, en_almacen_temporal_y_retiro: 0, en_almacen_final: 0,
    en_almacen: 0, con_levante: 0, total_contenedores: 0,
  };
  const semaforoUSD = data?.semaforo_tesoreria?.usd || { HASTA_7_DIAS: 0, DE_8_A_30_DIAS: 0, MAS_DE_30_DIAS: 0, total_deuda: 0 };
  const semaforoPEN = data?.semaforo_tesoreria?.pen || { HASTA_7_DIAS: 0, DE_8_A_30_DIAS: 0, MAS_DE_30_DIAS: 0, total_deuda: 0 };
  const etapas = data?.distribucion_etapas || {};

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950 text-slate-100 overflow-y-auto font-sans p-5 md:p-8 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-800">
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
              Pipeline de contenedores, semáforo financiero de tesorería y descargas de sábanas consolidadas
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex bg-slate-900 border border-slate-700 rounded-lg p-0.5">
            {[
              { id: 'TODOS', label: 'Histórico' },
              { id: 'MES', label: 'Este Mes' },
              { id: 'TRIMESTRE', label: '90 Días' },
              { id: 'ANIO', label: 'Este Año' }
            ].map(r => (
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
            onChange={e => setImportadorFiltro(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-teal-500 max-w-[180px] truncate"
          >
            <option value="">Todos los Importadores</option>
            {opcionesImportadores.map(imp => (
              <option key={imp.id_importador} value={imp.id_importador}>{imp.nombre}</option>
            ))}
          </select>

          <div className="flex items-center gap-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs">
            <span className="text-slate-400 text-[10px]">T.C:</span>
            <input
              type="number"
              step="0.001"
              value={tcRef}
              onChange={e => setTcRef(e.target.value)}
              className="w-16 bg-slate-950 border border-slate-700 rounded px-1 text-center text-xs text-white font-mono"
              title="Tipo de cambio referencial para consolidar gastos en USD"
            />
          </div>

          <button
            type="button"
            onClick={cargarCockpit}
            className="p-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-slate-300 text-xs transition cursor-pointer"
            title="Refrescar métricas"
          >
            <RefreshCw size={14} className="shrink-0" />
          </button>
        </div>
      </header>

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
      />
    </div>
  );
};

export default Reportes;
