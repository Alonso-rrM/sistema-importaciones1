/** Eliminación de un expediente con motivo de auditoría obligatorio. */
import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import api from '../../services/api';
import ModalBase from '../../components/ModalBase';
import { LARGO_MINIMO_MOTIVO } from '../../components/ModalAnularPago';
import { mensajeDeError, useInteraccion } from '../../context/interaccion';

export default function ModalEliminarExpediente({ idMaestro, onCerrar, onEliminado }) {
  const { avisar } = useInteraccion();
  const [motivo, setMotivo] = useState('');
  const [eliminando, setEliminando] = useState(false);

  const largoValido = motivo.trim().length >= LARGO_MINIMO_MOTIVO;

  const eliminar = async () => {
    if (eliminando) return;
    if (!largoValido) {
      avisar(`Debe ingresar un motivo válido de al menos ${LARGO_MINIMO_MOTIVO} caracteres.`, 'advertencia');
      return;
    }
    setEliminando(true);
    try {
      await api.delete(`/maestros/${idMaestro}`, { data: { motivo: motivo.trim() } });
      onCerrar();
      onEliminado();
    } catch (error) {
      avisar(`Error al eliminar: ${mensajeDeError(error, 'Error desconocido')}`, 'error');
      setEliminando(false);
    }
  };

  return (
    <ModalBase
      abierto
      onCerrar={onCerrar}
      bloqueado={eliminando}
      maxWidth="max-w-md"
      etiquetaAria="Confirmar eliminación de expediente"
    >
      <div className="bg-rose-950/30 border-b border-rose-900/50 p-4 flex items-center justify-between">
        <h3 className="text-rose-400 font-bold text-sm flex items-center gap-1.5">
          <AlertTriangle size={16} className="shrink-0" /> Confirmar Eliminación
        </h3>
        <button type="button" onClick={onCerrar} className="text-slate-400 hover:text-white text-xs cursor-pointer">✕</button>
      </div>
      <div className="p-5 space-y-2">
        <label className="block text-[10px] font-bold uppercase text-slate-400">
          Motivo de auditoría (mín. {LARGO_MINIMO_MOTIVO} caracteres) *
        </label>
        <textarea
          autoFocus
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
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
          onClick={onCerrar}
          disabled={eliminando}
          className="px-4 py-2 text-xs font-bold text-slate-300 hover:text-white rounded-lg cursor-pointer"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={eliminar}
          disabled={!largoValido || eliminando}
          className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-40 rounded-lg cursor-pointer"
        >
          {eliminando ? 'Eliminando...' : 'Eliminar Maestro'}
        </button>
      </div>
    </ModalBase>
  );
}
