/**
 * Ranking & Exposición de Proveedores Logísticos:
 * Volumen facturado por proveedor (USD + PEN + equiv. USD), monto pagado, % avance y deuda pendiente.
 */
import { useState } from 'react';
import { Building2, Download, RefreshCw, Search, X } from 'lucide-react';

const fmtUsd = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtPen = (n) => `S/ ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function SeccionRankingProveedores({ data, loading, isExportando, onExportar }) {
  const [busqueda, setBusqueda] = useState('');
  const resumen = data?.resumen || {
    total_proveedores: 0,
    total_facturado_equiv_usd: 0,
    total_pendiente_equiv_usd: 0,
  };
  const proveedores = (data?.proveedores || []).map((p, idx) => ({ ...p, _ranking: idx + 1 }));
  const q = busqueda.trim().toLowerCase();
  const filtrados = q
    ? proveedores.filter((p) =>
      [p.nombre, p.ruc, p.categoria].some((v) => String(v || '').toLowerCase().includes(q)),
    )
    : proveedores;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Building2 size={16} className="text-purple-400 shrink-0" />
            <span>Ranking & Exposición de Proveedores Logísticos</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Total facturado, monto amortizado y saldo pendiente por cada naviera, almacén, agencia o proveedor.
          </p>
        </div>

        <button
          type="button"
          onClick={onExportar}
          disabled={isExportando}
          className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-lg shadow flex items-center gap-2 disabled:opacity-50 cursor-pointer"
        >
          {isExportando ? <RefreshCw size={14} className="animate-spin" /> : <Download size={14} />}
          <span>{isExportando ? 'Exportando...' : 'Exportar Ranking (.xlsx)'}</span>
        </button>
      </div>

      {/* KPIS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Proveedores con Movimiento</span>
          <div className="mt-1 font-mono font-bold text-lg text-white">{resumen.total_proveedores}</div>
        </div>
        <div className="bg-purple-950/25 border border-purple-500/35 rounded-xl p-3.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300 block">Total Facturado (Equiv. USD)</span>
          <div className="mt-1 font-mono font-bold text-lg text-purple-300 tabular-nums">
            {fmtUsd(resumen.total_facturado_equiv_usd)}
          </div>
        </div>
        <div className="bg-rose-950/20 border border-rose-500/30 rounded-xl p-3.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300 block">Exposición / Deuda Pendiente</span>
          <div className="mt-1 font-mono font-bold text-lg text-rose-400 tabular-nums">
            {fmtUsd(resumen.total_pendiente_equiv_usd)}
          </div>
        </div>
      </div>

      {/* TABLA */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
        <div className="p-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="relative w-full sm:w-80">
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar proveedor por nombre o RUC..."
              className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500"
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
            {loading ? 'Calculando...' : `${filtrados.length} de ${proveedores.length} proveedores`}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-950/80 text-[10px] uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-3 py-2.5 text-left">#</th>
                <th className="px-3 py-2.5 text-left">Proveedor / RUC</th>
                <th className="px-3 py-2.5 text-center">Docs</th>
                <th className="px-3 py-2.5 text-right">Facturado (USD / PEN)</th>
                <th className="px-3 py-2.5 text-right">Total Equiv. USD</th>
                <th className="px-3 py-2.5 text-right">Deuda Pendiente</th>
                <th className="px-3 py-2.5 text-center">Avance Pago</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtrados.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    {loading ? 'Cargando ranking...' : 'No hay movimientos de proveedores con los filtros activos.'}
                  </td>
                </tr>
              ) : (
                filtrados.map((p) => (
                  <tr key={p.id_proveedor ?? `sin-${p._ranking}`} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2.5 font-mono text-slate-500 font-bold">{p._ranking}</td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-white">{p.nombre}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        RUC: {p.ruc} · {p.categoria}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono text-slate-300">{p.cantidad_gastos}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300 whitespace-nowrap">
                      <div>{fmtUsd(p.total_usd)}</div>
                      {p.total_pen > 0 && <div className="text-[10px] text-slate-400">{fmtPen(p.total_pen)}</div>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-purple-300 whitespace-nowrap">
                      {fmtUsd(p.total_equiv_usd)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono whitespace-nowrap">
                      <span className={p.pendiente_equiv_usd > 0 ? 'font-bold text-rose-400' : 'text-emerald-400'}>
                        {fmtUsd(p.pendiente_equiv_usd)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 w-36">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 bg-slate-950 rounded-full h-1.5 overflow-hidden border border-slate-800">
                          <div
                            className="bg-emerald-500 h-full rounded-full"
                            style={{ width: `${p.porcentaje_pagado}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-slate-300 w-10 text-right">
                          {p.porcentaje_pagado.toFixed(0)}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
