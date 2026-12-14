/**
 * Panel de Alertas Operativas en tiempo real:
 *  1. Riesgo de Demurrage / Permanencia (contenedores arribados sin ingresar a almacén propio).
 *  2. Deudas vencidas (> 30 días desde emisión) con acceso directo a Liquidación de Pagos.
 */
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Bell, CheckCircle2, Clock, Ship } from 'lucide-react';
import { MONEDA } from '../../constants';

const fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PanelAlertasOperativas({ alertas, loading }) {
  const navigate = useNavigate();
  const resumen = alertas?.resumen || {
    total_alertas: 0,
    total_demurrage: 0,
    total_demurrage_criticas: 0,
    total_deudas_vencidas: 0,
    deuda_vencida_usd: 0,
    deuda_vencida_pen: 0,
  };
  const demurrage = alertas?.riesgo_demurrage || [];
  const deudas = alertas?.deudas_vencidas || [];

  if (loading && !alertas) {
    return (
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-slate-400">
          <Bell size={15} className="text-teal-400 animate-pulse shrink-0" />
          <span>Evaluando alertas operativas y vencimientos...</span>
        </div>
      </section>
    );
  }

  if (!loading && resumen.total_alertas === 0) {
    return (
      <section className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
          </div>
          <div>
            <h2 className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
              Alertas Operativas al Día
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Sin contenedores con riesgo de sobrestadía (≥ 7 días desde arribo) ni deudas vencidas mayores a 30 días.
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          0 alertas activas
        </span>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
          <Bell size={14} className="text-rose-400 shrink-0" />
          <span>Alertas Operativas & Prevención de Sobrecostos</span>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
            {resumen.total_alertas} {resumen.total_alertas === 1 ? 'alerta' : 'alertas'}
          </span>
        </h2>
        {loading && <span className="text-xs text-teal-400 font-mono animate-pulse">Evaluando alertas...</span>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* COLUMNA 1: RIESGO DE DEMURRAGE / ALMACENAJE */}
        <div className="bg-slate-900 border border-amber-500/30 rounded-xl p-4 shadow-lg flex flex-col gap-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <Ship size={15} className="text-amber-400 shrink-0" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Riesgo de Demurrage / Permanencia
              </h3>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
              {resumen.total_demurrage} {resumen.total_demurrage === 1 ? 'contenedor' : 'contenedores'}
            </span>
          </div>

          {demurrage.length === 0 ? (
            <p className="text-xs text-slate-500 italic py-3">
              No hay contenedores con permanencia prolongada tras su arribo.
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {demurrage.map((c) => {
                const esCritica = c.severidad === 'CRITICA';
                return (
                  <div
                    key={c.id_maestro}
                    className={`rounded-lg p-2.5 border text-xs flex items-center justify-between gap-3 ${
                      esCritica
                        ? 'bg-rose-950/25 border-rose-500/35'
                        : 'bg-amber-950/20 border-amber-500/30'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-white">{c.numero_factura}</span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono ${
                          esCritica
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        }`}>
                          {c.dias_desde_arribo} días
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">{c.status_llegada}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        {c.importador_nombre} · Arribo: {c.fecha_arribo} · Alm: {c.almacen_nombre}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('/app/logistica')}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <span>Ver</span>
                      <ArrowRight size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* COLUMNA 2: DEUDAS VENCIDAS > 30 DÍAS */}
        <div className="bg-slate-900 border border-rose-500/30 rounded-xl p-4 shadow-lg flex flex-col gap-3">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <AlertTriangle size={15} className="text-rose-400 shrink-0" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Deudas Vencidas (&gt; 30 días)
              </h3>
            </div>
            <span className="text-[11px] font-mono text-rose-300 font-bold">
              ${fmt(resumen.deuda_vencida_usd)} | S/ {fmt(resumen.deuda_vencida_pen)}
            </span>
          </div>

          {deudas.length === 0 ? (
            <p className="text-xs text-slate-500 italic py-3">
              No existen obligaciones pendientes con más de 30 días de antigüedad.
            </p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {deudas.map((d) => {
                const simbolo = d.moneda === MONEDA.PEN ? 'S/' : '$';
                return (
                  <div
                    key={d.id_gasto}
                    className="rounded-lg p-2.5 bg-rose-950/20 border border-rose-500/30 text-xs flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-white truncate max-w-[190px]">{d.concepto_nombre}</span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-500/35 flex items-center gap-1">
                          <Clock size={10} />
                          {d.dias_antiguedad}d
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        {d.proveedor_nombre} · Fact: {d.maestro_factura} · Doc: {d.numero_documento}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <span className="font-mono font-bold text-rose-300 tabular-nums">
                        {simbolo} {fmt(d.saldo_pendiente)}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate(`/app/pagos?gasto_id=${d.id_gasto}`)}
                        className="px-2.5 py-1 rounded bg-purple-600/25 hover:bg-purple-600/40 text-purple-200 border border-purple-500/40 text-[11px] font-semibold cursor-pointer"
                      >
                        Pagar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
