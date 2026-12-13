/** Tarjetas estratégicas del Cockpit Ejecutivo: Pipeline de carga, Semáforo de tesorería y Estructura por etapa. */
import { Scale, Ship, Tags, Zap } from 'lucide-react';

export default function CockpitEjecutivo({ pipeline, semaforoUSD, semaforoPEN, etapas, loading }) {
  const totalEtapasEquiv = (etapas.FIJO_DESPACHO?.total_equiv_usd || 0)
    + (etapas.POST_LEVANTE?.total_equiv_usd || 0)
    + (etapas.EXTRAORDINARIO?.total_equiv_usd || 0);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
          <Zap size={14} className="text-teal-400 shrink-0" />
          <span>Cockpit Ejecutivo en Tiempo Real</span>
        </h2>
        {loading && <span className="text-xs text-teal-400 font-mono animate-pulse">Actualizando indicadores...</span>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* TARJETA 1: PIPELINE DEL EMBUDO LOGÍSTICO */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Ship size={16} className="text-sky-400 shrink-0" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">Pipeline de Carga</h3>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-teal-300 border border-teal-500/30">
                {pipeline.total_contenedores} Contenedores
              </span>
            </div>

            <div className="space-y-2.5 my-2">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-sky-300 font-medium">1. En Tránsito (Navegando)</span>
                  <span className="font-mono font-bold text-white">{pipeline.en_transito}</span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                  <div className="bg-sky-500 h-full rounded-full transition-all" style={{ width: `${pipeline.total_contenedores ? (pipeline.en_transito / pipeline.total_contenedores) * 100 : 0}%` }}></div>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-amber-300 font-medium">2. En Puerto (Arribado Callao)</span>
                  <span className="font-mono font-bold text-white">{pipeline.en_puerto}</span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                  <div className="bg-amber-500 h-full rounded-full transition-all" style={{ width: `${pipeline.total_contenedores ? (pipeline.en_puerto / pipeline.total_contenedores) * 100 : 0}%` }}></div>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-purple-300 font-medium">3. En Almacén Temporal / Retiro</span>
                  <span className="font-mono font-bold text-white">{pipeline.en_almacen_temporal_y_retiro ?? 0}</span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                  <div className="bg-purple-500 h-full rounded-full transition-all" style={{ width: `${pipeline.total_contenedores ? ((pipeline.en_almacen_temporal_y_retiro ?? 0) / pipeline.total_contenedores) * 100 : 0}%` }}></div>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-emerald-300 font-medium">4. En Almacén (Recibido)</span>
                  <span className="font-mono font-bold text-white">{pipeline.en_almacen_final ?? 0}</span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                  <div className="bg-emerald-500 h-full rounded-full transition-all" style={{ width: `${pipeline.total_contenedores ? ((pipeline.en_almacen_final ?? 0) / pipeline.total_contenedores) * 100 : 0}%` }}></div>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 text-[10px] text-slate-400 flex items-center justify-between">
            <span>Con Levante Autorizado: <strong className="text-emerald-400 font-mono">{pipeline.con_levante}</strong> / {pipeline.total_contenedores}</span>
            <span className="text-teal-400 font-bold">{pipeline.total_contenedores > 0 ? ((pipeline.con_levante / pipeline.total_contenedores) * 100).toFixed(0) : 0}% liberados</span>
          </div>
        </div>

        {/* TARJETA 2: SEMÁFORO DE TESORERÍA */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Scale size={16} className="text-purple-400 shrink-0" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">Semáforo de Tesorería</h3>
              </div>
              <span className="text-[10px] font-mono text-slate-400 uppercase">Cuentas por Pagar</span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="bg-rose-950/20 border border-rose-500/30 rounded-lg p-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"></span>
                  <span className="text-[11px] font-bold text-rose-300">Más de 30 días</span>
                </div>
                <div className="text-right font-mono">
                  <div className="text-rose-400 font-bold">${semaforoUSD.MAS_DE_30_DIAS?.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
                  <div className="text-[10px] text-slate-400">S/ {semaforoPEN.MAS_DE_30_DIAS?.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
                </div>
              </div>

              <div className="bg-amber-950/20 border border-amber-500/30 rounded-lg p-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                  <span className="text-[11px] font-bold text-amber-300">De 8 a 30 días</span>
                </div>
                <div className="text-right font-mono">
                  <div className="text-amber-400 font-bold">${semaforoUSD.DE_8_A_30_DIAS?.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
                  <div className="text-[10px] text-slate-400">S/ {semaforoPEN.DE_8_A_30_DIAS?.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
                </div>
              </div>

              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-lg p-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                  <span className="text-[11px] font-bold text-emerald-300">Hasta 7 días</span>
                </div>
                <div className="text-right font-mono">
                  <div className="text-emerald-400 font-bold">${semaforoUSD.HASTA_7_DIAS?.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
                  <div className="text-[10px] text-slate-400">S/ {semaforoPEN.HASTA_7_DIAS?.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 text-[10px] text-slate-400 flex items-center justify-between font-mono">
            <span>Deuda Total Activa:</span>
            <strong className="text-slate-200">${semaforoUSD.total_deuda?.toLocaleString('en-US', { minimumFractionDigits: 2 })} | S/ {semaforoPEN.total_deuda?.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>
          </div>
        </div>

        {/* TARJETA 3: ESTRUCTURA DE GASTOS POR ETAPA */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3 border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2">
                <Tags size={16} className="text-teal-400 shrink-0" />
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">Estructura por Etapa</h3>
              </div>
              <span className="text-[10px] font-mono text-teal-400 font-bold">
                ${totalEtapasEquiv.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD
              </span>
            </div>

            <div className="space-y-2.5 my-2">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-300 font-medium">1. Fijos Despacho</span>
                  <span className="font-mono font-bold text-teal-300">
                    ${(etapas.FIJO_DESPACHO?.total_equiv_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                  <div className="bg-teal-500 h-full rounded-full transition-all" style={{ width: `${totalEtapasEquiv ? ((etapas.FIJO_DESPACHO?.total_equiv_usd || 0) / totalEtapasEquiv) * 100 : 0}%` }}></div>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-300 font-medium">2. Post-Levante</span>
                  <span className="font-mono font-bold text-sky-300">
                    ${(etapas.POST_LEVANTE?.total_equiv_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                  <div className="bg-sky-500 h-full rounded-full transition-all" style={{ width: `${totalEtapasEquiv ? ((etapas.POST_LEVANTE?.total_equiv_usd || 0) / totalEtapasEquiv) * 100 : 0}%` }}></div>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-amber-300 font-medium">3. Extraordinarios (Demurrage)</span>
                  <span className="font-mono font-bold text-amber-400">
                    ${(etapas.EXTRAORDINARIO?.total_equiv_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="w-full bg-slate-950 rounded-full h-2 overflow-hidden border border-slate-800">
                  <div className="bg-amber-500 h-full rounded-full transition-all" style={{ width: `${totalEtapasEquiv ? ((etapas.EXTRAORDINARIO?.total_equiv_usd || 0) / totalEtapasEquiv) * 100 : 0}%` }}></div>
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 text-[10px] text-slate-400 flex items-center justify-between">
            <span>Fugas de dinero extraordinarias:</span>
            <span className={`font-bold ${((etapas.EXTRAORDINARIO?.total_equiv_usd || 0) > 0) ? 'text-amber-400' : 'text-emerald-400'}`}>
              {totalEtapasEquiv > 0 ? (((etapas.EXTRAORDINARIO?.total_equiv_usd || 0) / totalEtapasEquiv) * 100).toFixed(1) : 0}% del costo
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
