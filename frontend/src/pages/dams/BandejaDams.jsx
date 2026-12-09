/** Bandeja izquierda de DAMs: búsqueda, filtros avanzados, exportación a Excel y paginación. */
import { Clock, Download, Search, Settings } from 'lucide-react';
import Paginador from '../../components/Paginador';
import { CANAL_CONTROL, ESTADO_DAM, TIPO_VALOR } from '../../constants';

export default function BandejaDams({
  dams,
  maestrosMap,
  selectedId,
  viewMode,
  totalRegistros,
  isExportando,
  searchTerm,
  setSearchTerm,
  canalFiltro,
  setCanalFiltro,
  aforoFiltro,
  setAforoFiltro,
  tipoValorFiltro,
  setTipoValorFiltro,
  mostrarFiltros,
  setMostrarFiltros,
  hayFiltrosActivos,
  limpiarFiltros,
  page,
  setPage,
  limit,
  setLimit,
  totalPages,
  onSelect,
  onNuevo,
  onExportarExcel,
}) {
  return (
    <section className={`w-full lg:w-[42%] 2xl:w-[38%] border-r border-slate-800 bg-slate-900/60 flex-col shrink-0 overflow-hidden ${viewMode ? 'hidden lg:flex' : 'flex'}`}>
      <div className="p-3 border-b border-slate-800 bg-slate-800/50 flex flex-col gap-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300">Declaraciones DAMs</h2>
            <span className="px-1.5 py-0.5 rounded bg-slate-700 text-[10px] font-mono text-slate-300">{totalRegistros}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onExportarExcel}
              disabled={isExportando}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded bg-emerald-700/80 hover:bg-emerald-600 text-white shadow-sm transition-all disabled:opacity-50 cursor-pointer"
              title="Descargar todas las DAMs filtradas a Excel"
            >
              <span>{isExportando ? <Clock size={13} className="inline-block shrink-0 animate-spin" /> : <Download size={13} className="inline-block shrink-0" />}</span>
              <span>{isExportando ? 'Exportando...' : 'Excel'}</span>
            </button>
            <button onClick={onNuevo} className="inline-flex items-center px-2.5 py-1 text-[11px] font-bold rounded bg-teal-600 hover:bg-teal-500 text-white shadow-sm transition-all">+ Nueva DAM</button>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <span className="absolute inset-y-0 left-0 pl-2.5 flex items-center text-slate-500 text-xs"><Search size={13} className="inline-block shrink-0" /></span>
            <input
              type="text"
              value={searchTerm}
              onChange={e => { setSearchTerm(e.target.value); setPage(1); }}
              className="w-full bg-slate-900 border border-slate-700 focus:border-teal-500 text-xs text-slate-200 placeholder-slate-500 rounded-md pl-8 pr-2 py-1.5"
              placeholder="Buscar Nº DAM, Serie o Factura..."
            />
          </div>
          <button
            type="button"
            onClick={() => setMostrarFiltros(prev => !prev)}
            className={`px-2 py-1.5 rounded border text-xs font-mono transition flex items-center gap-1 shrink-0 cursor-pointer ${
              hayFiltrosActivos
                ? 'bg-teal-950/80 border-teal-500 text-teal-300 font-bold shadow-sm'
                : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
            title="Alternar filtros avanzados"
          >
            <Settings size={13} className="inline-block shrink-0" />
            {hayFiltrosActivos && <span className="w-1.5 h-1.5 rounded-full bg-teal-400"></span>}
          </button>
        </div>

        {mostrarFiltros && (
          <div className="p-2 bg-slate-950/90 border border-slate-800 rounded-md space-y-1.5 text-[10px]">
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-slate-500 uppercase font-bold text-[9px] mb-0.5">Canal</label>
                <select
                  value={canalFiltro}
                  onChange={e => { setCanalFiltro(e.target.value); setPage(1); }}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-slate-200 text-[10px]"
                >
                  <option value="">Todos</option>
                  <option value={CANAL_CONTROL.VERDE}>🟢 Verde</option>
                  <option value={CANAL_CONTROL.NARANJA}>🟠 Naranja</option>
                  <option value={CANAL_CONTROL.ROJO}>🔴 Rojo</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 uppercase font-bold text-[9px] mb-0.5">Aforo</label>
                <select
                  value={aforoFiltro}
                  onChange={e => { setAforoFiltro(e.target.value); setPage(1); }}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-slate-200 text-[10px]"
                >
                  <option value="">Todos</option>
                  <option value="PENDIENTE">⏳ Pendiente</option>
                  <option value="REALIZADO">✅ Realizado</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 uppercase font-bold text-[9px] mb-0.5">Régimen</label>
                <select
                  value={tipoValorFiltro}
                  onChange={e => { setTipoValorFiltro(e.target.value); setPage(1); }}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-slate-200 text-[10px]"
                >
                  <option value="">Todos</option>
                  <option value={TIPO_VALOR.DEFINITIVO}>Definitivo</option>
                  <option value={TIPO_VALOR.GARANTIZADO}>Garantizado</option>
                </select>
              </div>
            </div>
            {hayFiltrosActivos && (
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={limpiarFiltros}
                  className="text-[10px] text-rose-400 hover:text-rose-300 font-mono hover:underline flex items-center gap-1 cursor-pointer"
                >
                  ✕ Limpiar filtros
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-800">
        {dams.map(d => {
          const isActive = selectedId === d.id_dam;
          const m = maestrosMap[d.id_maestro];
          const pendienteAforo = d.estado_dam === ESTADO_DAM.PENDIENTE_AFORO;

          return (
            <article key={d.id_dam} onClick={() => onSelect(d)} className={`p-3 cursor-pointer transition-all group ${isActive ? 'row-selected' : 'border-l-4 border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/40'}`}>
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <span className={`font-mono text-[10px] font-medium px-1 rounded border ${isActive ? 'text-teal-400 bg-teal-500/10 border-teal-500/20' : 'text-slate-400 bg-slate-700 border-slate-600'}`}>#{d.id_dam}</span>
                  <span className={`text-sm font-bold font-mono tracking-tight ${isActive ? 'text-teal-300' : 'text-slate-200'}`}>DAM: {d.numero_de_dam}</span>
                  {pendienteAforo && <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" title="Aforo pendiente"></span>}
                </div>
                <div className="flex items-center gap-1">
                  <span className={`px-1.5 py-0.5 text-[9px] font-bold uppercase rounded border ${d.canal_control === CANAL_CONTROL.VERDE ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300' : d.canal_control === CANAL_CONTROL.ROJO ? 'bg-rose-500/15 border-rose-500/30 text-rose-300' : 'bg-orange-500/15 border-orange-500/30 text-orange-300'}`}>
                    {d.canal_control}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono mb-1">
                <span>Serie: {d.serie || 'S/N'}</span>
                <span>Factura: <strong className="text-slate-300">{m?.numero_factura || `ID #${d.id_maestro}`}</strong></span>
              </div>

              <div className="mt-1 flex items-center justify-between text-[10px]">
                <span className={`px-1.5 py-0.5 font-bold uppercase rounded border ${
                  d.estado_dam?.includes('LEVANTE') || d.estado_dam?.includes('LIQUIDADA') ? 'bg-emerald-900/40 text-emerald-400 border-emerald-800' :
                  d.estado_dam?.includes('OBSERVADA') ? 'bg-rose-900/40 text-rose-400 border-rose-800' :
                  'bg-amber-900/40 text-amber-400 border-amber-800'
                }`}>
                  {d.estado_dam || ESTADO_DAM.NUMERADA}
                </span>
                {d.monto_valor_provisional_usd && <span className="text-emerald-400 font-bold font-mono">${parseFloat(d.monto_valor_provisional_usd).toFixed(2)}</span>}
              </div>
            </article>
          );
        })}
        {dams.length === 0 && <div className="p-6 text-center text-slate-500 text-xs">No se encontraron declaraciones DAMs.</div>}
      </div>
      <footer className="p-2 border-t border-slate-800 bg-slate-800/50 shrink-0">
        <Paginador page={page} totalPages={totalPages} setPage={setPage} limit={limit} setLimit={setLimit} totalRegistros={totalRegistros} />
      </footer>
    </section>
  );
}
