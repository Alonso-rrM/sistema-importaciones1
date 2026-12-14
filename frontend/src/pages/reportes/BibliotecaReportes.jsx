/** Biblioteca de exportación de reportes: Sábana Consolidada Excel y accesos a Gastos Operativos y Ranking. */
import { ArrowRight, Building2, Download, FolderOpen, RefreshCw, TrendingUp } from 'lucide-react';

const ETIQUETA_RANGO = Object.freeze({
  TODOS: 'Histórico completo',
  MES: 'Este mes',
  TRIMESTRE: 'Últimos 90 días',
  ANIO: 'Este año',
});

export default function BibliotecaReportes({
  rangoTemporal, isExportandoSabana, onExportarSabana, onAbrirGastosOperativos, onAbrirRankingProveedores,
}) {
  return (
    <section className="space-y-4 pt-2">
      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
        <FolderOpen size={14} className="text-teal-400 shrink-0" />
        <span>Biblioteca Central de Reportes & Datasets para Tablas Dinámicas</span>
      </h2>

      <div className="bg-gradient-to-r from-white via-teal-50/40 to-white dark:from-slate-900 dark:via-slate-800/80 dark:to-slate-900 border border-teal-500/40 rounded-xl p-5 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-teal-500/20 text-teal-300 border border-teal-500/40 uppercase tracking-wider">
              El Reporte Maestro
            </span>
            <h3 className="text-base font-bold text-white tracking-tight">
              Sábana Consolidada de Liquidaciones (Todos los Contenedores)
            </h3>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Exporta un único libro de Excel continuo con <strong>todos los contenedores y todos sus gastos abiertos en filas consecutivas</strong>.
            Formato tabular plano puro (Tidy Data: <em>cero celdas combinadas y cero filas vacías</em>) con tipo de cambio referencial y vouchers,
            diseñado para que abras el archivo y crees <strong>Tablas Dinámicas</strong> instantáneas para cruzar proveedores, etapas y landed cost global.
          </p>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 font-mono pt-1">
            <span>• Columnas: 26 campos</span>
            <span>• Agrupación: Factura / Contenedor / DAM</span>
            <span>• Filtro activo: {ETIQUETA_RANGO[rangoTemporal] || rangoTemporal}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onExportarSabana}
          disabled={isExportandoSabana}
          className="px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-lg shadow-emerald-600/30 transition-all flex items-center gap-2.5 shrink-0 disabled:opacity-50 cursor-pointer"
        >
          {isExportandoSabana ? (
            <RefreshCw size={15} className="shrink-0 animate-spin" />
          ) : (
            <Download size={15} className="shrink-0" />
          )}
          <span>{isExportandoSabana ? 'Generando Sábana Global...' : 'Descargar Sábana Global (.xlsx)'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
        <button
          type="button"
          onClick={onAbrirGastosOperativos}
          className="text-left bg-slate-900 hover:bg-slate-800/80 border border-teal-500/30 hover:border-teal-400/60 rounded-xl p-4 flex items-center justify-between gap-3 transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-500/15 border border-teal-500/30 flex items-center justify-center shrink-0">
              <TrendingUp size={20} className="text-teal-400" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-white">Control de Gastos Operativos por Contenedor (Sin FOB/Flete)</h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Desglose por etapa (Fijos, Post-Levante y Extraordinarios), % sobre CFR y descarga a Excel.
              </p>
            </div>
          </div>
          <ArrowRight size={16} className="text-teal-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </button>

        <button
          type="button"
          onClick={onAbrirRankingProveedores}
          className="text-left bg-slate-900 hover:bg-slate-800/80 border border-purple-500/30 hover:border-purple-400/60 rounded-xl p-4 flex items-center justify-between gap-3 transition-all cursor-pointer group"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center shrink-0">
              <Building2 size={20} className="text-purple-400" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-white">Ranking & Exposición de Proveedores Logísticos</h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Volumen facturado, porcentaje pagado y deuda abierta por naviera, almacén y proveedor.
              </p>
            </div>
          </div>
          <ArrowRight size={16} className="text-purple-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </button>
      </div>
    </section>
  );
}
