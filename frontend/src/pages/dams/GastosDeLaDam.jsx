/** Sub-tabla de gastos registrados para la DAM seleccionada, con acceso directo a pagar o registrar gasto. */
import { CreditCard } from 'lucide-react';
import { ESTADO_PAGO } from '../../constants';

export default function GastosDeLaDam({ gastos, cargando, onRegistrarGasto, onPagarGasto }) {
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-lg overflow-hidden flex flex-col mt-4">
      <div className="flex items-center justify-between border-b border-slate-700 bg-slate-800/80 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-teal-300 uppercase">Gastos Asignados a esta DAM</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-950 text-[10px] font-mono text-slate-300">{gastos.length}</span>
        </div>
        <button
          onClick={onRegistrarGasto}
          className="px-2.5 py-1 bg-teal-600 hover:bg-teal-500 text-white rounded text-[10px] font-bold shadow-sm transition-all"
        >
          + Registrar Gasto
        </button>
      </div>

      <div className="p-0 overflow-x-auto min-h-[140px]">
        {cargando ? (
          <div className="p-6 text-center text-teal-500 text-xs font-bold animate-pulse">Cargando gastos asociados...</div>
        ) : (
          <table className="w-full text-left text-[11px] whitespace-nowrap">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[9px] font-bold border-b border-slate-800">
              <tr>
                <th className="px-3 py-2 w-12">ID</th>
                <th className="px-3 py-2 max-w-[140px]">Proveedor</th>
                <th className="px-3 py-2 max-w-[140px]">Concepto</th>
                <th className="px-3 py-2">Documento</th>
                <th className="px-3 py-2 text-right">Monto</th>
                <th className="px-3 py-2 text-center w-16">Moneda</th>
                <th className="px-3 py-2 text-center w-24">Estado Pago</th>
                <th className="px-3 py-2 text-center w-20">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-300">
              {gastos.map(g => (
                <tr key={g.id_gasto} className="hover:bg-slate-800/50 transition-colors cursor-pointer group">
                  <td className="px-3 py-2 font-mono text-slate-500 group-hover:text-teal-400">#{g.id_gasto}</td>
                  <td className="px-3 py-2 font-bold text-slate-200 truncate max-w-[140px]" title={g.proveedor_nombre}>{g.proveedor_nombre || 'N/A'}</td>
                  <td className="px-3 py-2 font-bold text-teal-300 max-w-[180px]" title={g.observaciones ? `${g.concepto_nombre} — Obs: ${g.observaciones}` : g.concepto_nombre}>
                    <div className="truncate">{g.concepto_nombre || 'N/A'}</div>
                    {g.observaciones && (
                      <div className="text-[10px] text-amber-400/90 font-normal italic truncate">💬 {g.observaciones}</div>
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono text-slate-300">{g.numero_documento || 'S/N'}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-slate-200">{parseFloat(g.monto_original || 0).toFixed(2)}</td>
                  <td className="px-3 py-2 text-center font-bold text-slate-400">{g.moneda}</td>
                  <td className="px-3 py-2 text-center">
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${g.estado_pago === ESTADO_PAGO.PAGADO ? 'bg-emerald-900/30 text-emerald-400 border-emerald-800' : g.estado_pago === ESTADO_PAGO.PENDIENTE ? 'bg-rose-900/30 text-rose-400 border-rose-800' : 'bg-amber-900/30 text-amber-400 border-amber-800'}`}>
                      {g.estado_pago}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center">
                    {g.estado_pago !== ESTADO_PAGO.PAGADO ? (
                      <button
                        onClick={(e) => { e.stopPropagation(); onPagarGasto(g.id_gasto); }}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border transition-all duration-150 shadow-sm bg-purple-50 text-purple-700 border-purple-300 hover:bg-purple-700 hover:text-white hover:border-purple-700 dark:bg-purple-600/30 dark:text-purple-300 dark:border-purple-500/40 dark:hover:bg-purple-600 dark:hover:text-white cursor-pointer"
                        title="Registrar pago de este gasto"
                      >
                        <CreditCard className="shrink-0" size={14} /> Pagar
                      </button>
                    ) : (
                      <span className="text-[10px] text-emerald-400 font-bold">Liquidado</span>
                    )}
                  </td>
                </tr>
              ))}
              {gastos.length === 0 && <tr><td colSpan="8" className="px-3 py-6 text-center text-slate-500 italic">No hay Gastos registrados para esta DAM.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
