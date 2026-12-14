/** Modal de confirmación para eliminar una DAM con motivo obligatorio de auditoría. */
import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import ModalBase from '../../components/ModalBase';
import { LARGO_MINIMO_MOTIVO } from '../../components/ModalAnularPago';

export default function ModalEliminarDam({ motivo, onChangeMotivo, onCancelar, onConfirmar }) {
  const [eliminando, setEliminando] = useState(false);
  const largoValido = motivo.trim().length >= LARGO_MINIMO_MOTIVO;

  const confirmar = async () => {
    if (!largoValido || eliminando) return;
    setEliminando(true);
    try {
      await onConfirmar();
    } finally {
      setEliminando(false);
    }
  };

  return (
    <ModalBase
      abierto
      onCerrar={onCancelar}
      bloqueado={eliminando}
      maxWidth="max-w-md"
      etiquetaAria="Confirmar eliminación de DAM"
    >
      <div className="bg-rose-950/30 border-b border-rose-900/50 p-4 flex items-center justify-between">
        <h3 className="text-rose-400 font-bold text-sm flex items-center gap-1.5">
          <AlertTriangle size={16} className="inline-block shrink-0" /> Confirmar Eliminación
        </h3>
        <button type="button" onClick={onCancelar} className="text-slate-400 hover:text-white text-xs cursor-pointer">✕</button>
      </div>
      <div className="p-5 space-y-2">
        <label className="block text-[10px] font-bold uppercase text-slate-400">
          Motivo de auditoría (mín. {LARGO_MINIMO_MOTIVO} caracteres) *
        </label>
        <textarea
          autoFocus
          value={motivo}
          onChange={(e) => onChangeMotivo(e.target.value)}
          rows={3}
          className="w-full text-xs bg-slate-950 border border-slate-700 text-slate-200 rounded-lg p-2.5 focus:outline-none focus:border-rose-500 resize-none"
          placeholder={`Motivo de auditoría (mín. ${LARGO_MINIMO_MOTIVO} caracteres)...`}
        />
        <div className="text-right text-[10px] font-mono text-slate-500">
          {motivo.trim().length} / {LARGO_MINIMO_MOTIVO} caracteres
        </div>
      </div>
      <div className="bg-slate-800/50 px-5 py-3.5 flex justify-end gap-3 border-t border-slate-800">
        <button
          type="button"
          onClick={onCancelar}
          disabled={eliminando}
          className="px-4 py-2 text-xs font-bold text-slate-300 hover:text-white rounded-lg cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={confirmar}
          disabled={!largoValido || eliminando}
          className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 rounded-lg cursor-pointer"
        >
          {eliminando ? 'Eliminando...' : 'Eliminar DAM'}
        </button>
      </div>
    </ModalBase>
  );
}
