/** Biblioteca de exportación de reportes: Sábana Consolidada Excel y espacios reservados para gerencia. */
import { Building2, Download, FolderOpen, RefreshCw, TrendingUp } from 'lucide-react';

export default function BibliotecaReportes({ rangoTemporal, isExportandoSabana, onExportarSabana }) {
  return (
    <section className="space-y-4 pt-2">
      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
        <FolderOpen size={14} className="text-teal-400 shrink-0" />
        <span>Biblioteca Central de Reportes & Datasets para Tablas Dinámicas</span>
      </h2>

      <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border border-teal-500/40 rounded-xl p-5 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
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
            <span>• Filtro activo: {rangoTemporal}</span>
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
        <div className="bg-slate-900/50 border border-slate-800 border-dashed rounded-xl p-4 flex items-center gap-3 text-slate-500">
          <TrendingUp size={28} className="text-slate-600 shrink-0" />
          <div>
            <h4 className="text-xs font-bold text-slate-400">Reporte Ejecutivo de Landed Cost (Costo Unitario Puesto)</h4>
            <p className="text-[11px] text-slate-500 mt-0.5">Espacio reservado para las fórmulas de costeo que se definan con Gerencia General.</p>
          </div>
        </div>

        <div className="bg-slate-900/50 border border-slate-800 border-dashed rounded-xl p-4 flex items-center gap-3 text-slate-500">
          <Building2 size={28} className="text-slate-600 shrink-0" />
          <div>
            <h4 className="text-xs font-bold text-slate-400">Ranking & Exposición de Proveedores Logísticos</h4>
            <p className="text-[11px] text-slate-500 mt-0.5">Módulo de auditoría de tarifas de navieras y almacenes en preparación.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
