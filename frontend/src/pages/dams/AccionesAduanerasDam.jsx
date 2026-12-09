/** Panel de acciones manuales permitidas por la máquina de estados aduanera de una DAM. */
import { AlertTriangle, CheckCircle2, Clock, Search, Unlock, Zap } from 'lucide-react';
import { ESTADO_DAM, TIPO_VALOR } from '../../constants';

const ESTADOS_CON_ACCION = [
  ESTADO_DAM.PENDIENTE_AFORO,
  ESTADO_DAM.OBSERVADA,
  ESTADO_DAM.EN_REVISION,
  ESTADO_DAM.CON_LEVANTE_GARANTIA_ACTIVA,
  ESTADO_DAM.EN_REVISION_OMC,
];

export default function AccionesAduanerasDam({ estadoDam, tipoValorMaestro, onCambiarEstado }) {
  return (
    <div className="bg-slate-800/60 border border-teal-500/30 rounded-lg p-3.5 space-y-2 mt-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-teal-300 flex items-center gap-1.5">
          <Zap size={15} className="inline-block shrink-0 text-amber-400" /> Panel de Operaciones Aduaneras
        </span>
        <span className="text-[10px] font-mono text-slate-400">Estado Actual: <strong className="text-white">{estadoDam}</strong></span>
      </div>
      <div className="flex flex-wrap gap-2 pt-1">
        {estadoDam === ESTADO_DAM.PENDIENTE_AFORO && (
          <>
            <button type="button" onClick={() => onCambiarEstado(ESTADO_DAM.CON_LEVANTE)} className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-xs font-bold transition-all shadow-sm flex items-center gap-1.5">
              <CheckCircle2 size={14} className="inline-block shrink-0" /> Aforo Conforme (Otorgar Levante)
            </button>
            <button type="button" onClick={() => onCambiarEstado(ESTADO_DAM.OBSERVADA)} className="px-3 py-1.5 bg-rose-700 hover:bg-rose-600 text-white rounded text-xs font-bold transition-all shadow-sm flex items-center gap-1.5">
              <AlertTriangle size={14} className="inline-block shrink-0" /> Reportar Observación SUNAT
            </button>
          </>
        )}

        {estadoDam === ESTADO_DAM.OBSERVADA && (
          tipoValorMaestro === TIPO_VALOR.GARANTIZADO ? (
            <button type="button" onClick={() => onCambiarEstado(ESTADO_DAM.CON_LEVANTE_GARANTIA_ACTIVA)} className="px-3 py-1.5 bg-cyan-700 hover:bg-cyan-600 text-white rounded text-xs font-bold transition-all shadow-sm flex items-center gap-1.5">
              <Unlock size={14} className="inline-block shrink-0" /> Otorgar Levante con Garantía (Art. 160)
            </button>
          ) : (
            <button type="button" onClick={() => onCambiarEstado(ESTADO_DAM.EN_REVISION)} className="px-3 py-1.5 bg-amber-700 hover:bg-amber-600 text-white rounded text-xs font-bold transition-all shadow-sm flex items-center gap-1.5">
              <Clock size={14} className="inline-block shrink-0" /> Subir Sustento (Pasar a En Revisión)
            </button>
          )
        )}

        {estadoDam === ESTADO_DAM.EN_REVISION && (
          <button type="button" onClick={() => onCambiarEstado(ESTADO_DAM.CON_LEVANTE)} className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-xs font-bold transition-all shadow-sm flex items-center gap-1.5">
            <CheckCircle2 size={14} className="inline-block shrink-0" /> Diligencia Conforme (Otorgar Levante)
          </button>
        )}

        {estadoDam === ESTADO_DAM.CON_LEVANTE_GARANTIA_ACTIVA && (
          <>
            <button type="button" onClick={() => onCambiarEstado(ESTADO_DAM.EN_REVISION_OMC)} className="px-3 py-1.5 bg-orange-700 hover:bg-orange-600 text-white rounded text-xs font-bold transition-all shadow-sm flex items-center gap-1.5">
              <Search size={14} className="inline-block shrink-0" /> Iniciar Revisión OMC SUNAT
            </button>
            <button type="button" onClick={() => onCambiarEstado(ESTADO_DAM.GARANTIA_CERRADA)} className="px-3 py-1.5 bg-emerald-800 hover:bg-emerald-700 text-white rounded text-xs font-bold transition-all shadow-sm flex items-center gap-1.5">
              <CheckCircle2 size={14} className="inline-block shrink-0" /> Cerrar Garantía (Sin Observación)
            </button>
          </>
        )}

        {estadoDam === ESTADO_DAM.EN_REVISION_OMC && (
          <button type="button" onClick={() => onCambiarEstado(ESTADO_DAM.GARANTIA_CERRADA)} className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded text-xs font-bold transition-all shadow-sm flex items-center gap-1.5">
            <CheckCircle2 size={14} className="inline-block shrink-0" /> Descarte OMC / Garantía Liberada
          </button>
        )}

        {!ESTADOS_CON_ACCION.includes(estadoDam) && (
          <p className="text-xs text-slate-400 italic">No se requieren acciones aduaneras manuales para este estado (Esperando pagos o procesos automáticos).</p>
        )}
      </div>
    </div>
  );
}
