/** Modal de confirmación para eliminar una DAM con motivo obligatorio de auditoría. */
import { AlertTriangle } from 'lucide-react';

export default function ModalEliminarDam({ motivo, onChangeMotivo, onCancelar, onConfirmar }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="bg-rose-950/30 border-b border-rose-900/50 p-4">
          <h3 className="text-rose-400 font-bold flex items-center gap-1.5">
            <AlertTriangle size={16} className="inline-block shrink-0" /> Confirmar Eliminación
          </h3>
        </div>
        <div className="p-5">
          <textarea
            autoFocus
            value={motivo}
            onChange={(e) => onChangeMotivo(e.target.value)}
            rows="3"
            className="w-full text-sm bg-slate-950 border border-slate-700 text-slate-200 rounded p-2 focus:border-rose-500"
            placeholder="Motivo de auditoría (mín 10 caracteres)..."
          ></textarea>
        </div>
        <div className="bg-slate-800/50 p-4 flex justify-end gap-3">
          <button onClick={onCancelar} className="px-4 py-2 text-sm font-bold text-slate-400 hover:text-slate-200">Cancelar</button>
          <button onClick={onConfirmar} className="px-4 py-2 text-sm font-bold text-white bg-rose-600 rounded">Eliminar DAM</button>
        </div>
      </div>
    </div>
  );
}
