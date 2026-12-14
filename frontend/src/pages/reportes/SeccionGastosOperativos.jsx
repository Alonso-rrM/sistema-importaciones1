/**
 * Control de Gastos Operativos por Contenedor (SIN FOB ni Flete como columna protagonista).
 * Muestra el costo real de desaduanaje/nacionalización por etapa (Fijos + Post-Levante + Extraordinarios),
 * el % operativo sobre CFR para detectar desvíos, y el CFR / Costo Puesto Total como referencia separada.
 */
import { useState } from 'react';
import { Download, RefreshCw, Search, TrendingUp, X } from 'lucide-react';

const fmtUsd = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtPen = (n) => `S/ ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function SeccionGastosOperativos({ data, loading, isExportando, onExportar }) {
  const [busqueda, setBusqueda] = useState('');
  const resumen = data?.resumen || {
    total_contenedores: 0,
    suma_gastos_operativos_usd: 0,
    suma_fijos_despacho_usd: 0,
    suma_post_levante_usd: 0,
    suma_extraordinarios_usd: 0,
    suma_pendiente_operativo_usd: 0,
    suma_cfr_usd: 0,
    porcentaje_operativo_sobre_cfr: null,
    porcentaje_extraordinarios: 0,
  };
  const contenedores = data?.contenedores || [];
  const q = busqueda.trim().toLowerCase();
  const filtrados = q
    ? contenedores.filter((c) =>
      [c.numero_factura, c.n_cont_fisico, c.importador_nombre, c.almacen_nombre, c.status_llegada]
        .some((v) => String(v || '').toLowerCase().includes(q)),
    )
    : contenedores;

  return (
    <section className="space-y-4">
      {/* CABECERA Y EXPORTACIÓN */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <TrendingUp size={16} className="text-teal-400 shrink-0" />
            <span>Control de Gastos Operativos por Contenedor (Sin FOB ni Flete)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Suma únicamente gastos de nacionalización y operación (Fijos Despacho + Post-Levante + Extraordinarios). El CFR (FOB + Flete) se muestra separado como referencia.
          </p>
        </div>

        <button
          type="button"
          onClick={onExportar}
          disabled={isExportando}
          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg shadow flex items-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          {isExportando ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
          <span>{isExportando ? 'Exportando...' : 'Exportar Excel (.xlsx)'}</span>
        </button>
      </div>

      {/* KPIS GLOBALES */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-teal-950/25 border border-teal-500/35 rounded-xl p-3.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300 block">
            Total Gastos Operativos (Sin FOB/Flete)
          </span>
          <div className="mt-1 font-mono font-bold text-lg text-teal-300 tabular-nums">
            {fmtUsd(resumen.suma_gastos_operativos_usd)}
          </div>
          <span className="text-[10px] text-slate-400 block mt-0.5">
            En {resumen.total_contenedores} {resumen.total_contenedores === 1 ? 'contenedor' : 'contenedores'}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
            % Operativo sobre CFR
          </span>
          <div className="mt-1 font-mono font-bold text-lg text-white tabular-nums">
            {resumen.porcentaje_operativo_sobre_cfr !== null ? `${resumen.porcentaje_operativo_sobre_cfr.toFixed(2)}%` : '—'}
          </div>
          <span className="text-[10px] text-slate-400 block mt-0.5">
            Ref. CFR total: {fmtUsd(resumen.suma_cfr_usd)}
          </span>
        </div>

        <div className="bg-amber-950/20 border border-amber-500/30 rounded-xl p-3.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block">
            Extraordinarios (Fugas)
          </span>
          <div className="mt-1 font-mono font-bold text-lg text-amber-400 tabular-nums">
            {fmtUsd(resumen.suma_extraordinarios_usd)}
          </div>
          <span className="text-[10px] text-amber-300/80 block mt-0.5">
            {resumen.porcentaje_extraordinarios.toFixed(1)}% del gasto operativo
          </span>
        </div>

        <div className="bg-rose-950/20 border border-rose-500/30 rounded-xl p-3.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300 block">
            Saldo Operativo por Pagar
          </span>
          <div className="mt-1 font-mono font-bold text-lg text-rose-400 tabular-nums">
            {fmtUsd(resumen.suma_pendiente_operativo_usd)}
          </div>
          <span className="text-[10px] text-slate-400 block mt-0.5">
            Equiv. USD al T.C. referencial
          </span>
        </div>
      </div>

      {/* BUSCADOR Y TABLA */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
        <div className="p-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="relative w-full sm:w-80">
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Filtrar por factura, contenedor, importador..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:border-teal-500"
            />
            <Search size={13} className="absolute left-2.5 top-2 text-slate-400" />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                className="absolute right-2 top-1.5 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Limpiar búsqueda"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <span className="text-[11px] font-mono text-slate-400">
            {loading ? 'Calculando...' : `Mostrando ${filtrados.length} de ${contenedores.length} contenedores`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-950/80 text-[10px] uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-3 py-2.5 text-left">Contenedor / Importador</th>
                <th className="px-3 py-2.5 text-right">Fijos Desp.</th>
                <th className="px-3 py-2.5 text-right">Post-Levante</th>
                <th className="px-3 py-2.5 text-right">Extraord.</th>
                <th className="px-3 py-2.5 text-right text-teal-300 bg-teal-950/20">Gastos Operativos (Sin FOB/Flete)</th>
                <th className="px-3 py-2.5 text-center">% Op. / CFR</th>
                <th className="px-3 py-2.5 text-right text-slate-400">CFR (FOB+Flete)</th>
                <th className="px-3 py-2.5 text-right text-slate-400">Costo Puesto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtrados.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    {loading ? 'Cargando costos operativos...' : 'No se encontraron contenedores con los filtros activos.'}
                  </td>
                </tr>
              ) : (
                filtrados.map((c) => {
                  const pct = c.porcentaje_operativo_sobre_cfr;
                  const clasePct = pct === null
                    ? 'bg-slate-800 text-slate-400'
                    : pct > 25
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                      : pct > 15
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';
                  return (
                    <tr key={c.id_maestro} className="hover:bg-slate-800/40">
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-bold text-white">{c.numero_factura}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[230px]">
                          {c.importador_nombre} · {c.status_llegada}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-200 whitespace-nowrap">
                        {fmtUsd(c.fijos_despacho_usd)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-sky-300 whitespace-nowrap">
                        {fmtUsd(c.post_levante_usd)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-amber-400 whitespace-nowrap">
                        {fmtUsd(c.extraordinarios_usd)}
                      </td>
                      <td className="px-3 py-2.5 text-right bg-teal-950/15 whitespace-nowrap">
                        <div className="font-mono font-bold text-teal-300 text-sm">
                          {fmtUsd(c.total_gastos_operativos_usd)}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {fmtUsd(c.operativos_nativo_usd)} + {fmtPen(c.operativos_nativo_pen)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${clasePct}`}>
                          {pct !== null ? `${pct.toFixed(1)}%` : 'Sin CFR'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-400 whitespace-nowrap">
                        {fmtUsd(c.cfr_usd)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-300 whitespace-nowrap">
                        {fmtUsd(c.costo_puesto_total_usd)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
