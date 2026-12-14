/**
 * Sección reutilizable de adjuntos (PDF / JPG / PNG / WEBP) para Gastos y Vouchers.
 * Carga la lista con `useConsulta`, permite subir archivos (máx. 5 MB), abrirlos en nueva pestaña
 * usando la sesión autenticada y eliminarlos con confirmación.
 */
import { useCallback, useRef, useState } from 'react';
import { Download, Eye, FileText, Image as ImageIcon, Paperclip, Trash2, Upload } from 'lucide-react';
import api from '../services/api';
import useConsulta from '../hooks/useConsulta';
import ModalVisorAdjunto from './ModalVisorAdjunto';
import { avisoDeCarga, mensajeDeError, useInteraccion } from '../context/interaccion';

const LIMITE_MB = 5;
const LIMITE_BYTES = LIMITE_MB * 1024 * 1024;
const EXTENSIONES_ACEPTADAS = '.pdf,.jpg,.jpeg,.png,.webp';

function formatearTamano(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function SeccionAdjuntos({
  entidadTipo,
  entidadId,
  puedeEditar = false,
  titulo = 'Comprobantes Adjuntos (PDF / Imagen)',
  mensajeVacio,
}) {
  const { avisar, confirmar } = useInteraccion();
  const inputRef = useRef(null);
  const [subiendo, setSubiendo] = useState(false);
  const [adjuntoVisto, setAdjuntoVisto] = useState(null);

  const consultar = useCallback(
    (signal) => api.get(`/adjuntos/${entidadTipo}/${entidadId}`, { signal }).then((r) => r.data || []),
    [entidadTipo, entidadId],
  );
  const { datos: adjuntos, cargando, recargar } = useConsulta(
    entidadId ? consultar : null,
    { inicial: [], alFallar: avisoDeCarga(avisar, 'los comprobantes adjuntos') },
  );

  const handleSubir = async (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;

    if (archivo.size > LIMITE_BYTES) {
      avisar(`El archivo supera el límite permitido de ${LIMITE_MB} MB.`, 'advertencia');
      return;
    }

    setSubiendo(true);
    try {
      const formData = new FormData();
      formData.append('archivo', archivo);
      await api.post(`/adjuntos/${entidadTipo}/${entidadId}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      avisar(`✅ Archivo «${archivo.name}» adjuntado correctamente.`, 'exito');
      await recargar();
    } catch (error) {
      avisar(`No se pudo adjuntar el archivo: ${mensajeDeError(error)}`, 'error');
    } finally {
      setSubiendo(false);
    }
  };

  const handleDescargar = async (adj) => {
    try {
      const res = await api.get(`/adjuntos/${adj.id_adjunto}/archivo`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = adj.nombre_original || 'adjunto';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error) {
      avisar(`No se pudo descargar el archivo: ${mensajeDeError(error)}`, 'error');
    }
  };

  const handleEliminar = async (adj) => {
    const ok = await confirmar({
      titulo: 'Eliminar comprobante adjunto',
      mensaje: `¿Seguro que desea eliminar «${adj.nombre_original}»? Esta acción borra el archivo del servidor.`,
      textoAceptar: 'Eliminar adjunto',
    });
    if (!ok) return;
    try {
      await api.delete(`/adjuntos/${adj.id_adjunto}`);
      avisar('Adjunto eliminado.', 'exito');
      await recargar();
    } catch (error) {
      avisar(`No se pudo eliminar el adjunto: ${mensajeDeError(error)}`, 'error');
    }
  };

  return (
    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <Paperclip size={15} className="text-teal-400 shrink-0" />
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">{titulo}</h3>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/10 text-teal-300 border border-teal-500/30">
            {adjuntos.length}
          </span>
        </div>

        {puedeEditar && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept={EXTENSIONES_ACEPTADAS}
              onChange={handleSubir}
              className="hidden"
            />
            <button
              type="button"
              disabled={subiendo}
              onClick={() => inputRef.current?.click()}
              className="px-2.5 py-1.5 bg-teal-600/20 hover:bg-teal-600/30 text-teal-300 border border-teal-500/40 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Upload size={13} className="shrink-0" />
              <span>{subiendo ? 'Subiendo...' : 'Adjuntar PDF / Foto'}</span>
            </button>
          </>
        )}
      </div>

      {cargando && adjuntos.length === 0 ? (
        <p className="text-xs text-slate-500">Cargando comprobantes adjuntos...</p>
      ) : adjuntos.length === 0 ? (
        <p className="text-xs text-slate-500 italic">
          {mensajeVacio || (puedeEditar
            ? `Sin archivos adjuntos. Puede subir la factura PDF o foto del comprobante (máx. ${LIMITE_MB} MB).`
            : 'Sin archivos adjuntos registrados.')}
        </p>
      ) : (
        <ul className="space-y-2">
          {adjuntos.map((adj) => {
            const esPdf = adj.tipo_mime === 'application/pdf';
            return (
              <li
                key={adj.id_adjunto}
                className="flex items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs hover:border-slate-700"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {esPdf
                    ? <FileText size={15} className="text-rose-400 shrink-0" />
                    : <ImageIcon size={15} className="text-sky-400 shrink-0" />}
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-200 truncate" title={adj.nombre_original}>
                      {adj.nombre_original}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {formatearTamano(adj.tamano_bytes)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAdjuntoVisto(adj)}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-teal-300 border border-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    title="Ver comprobante en el visor integrado"
                  >
                    <Eye size={12} />
                    <span>Ver</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDescargar(adj)}
                    className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                    title={`Descargar ${adj.nombre_original}`}
                    aria-label={`Descargar ${adj.nombre_original}`}
                  >
                    <Download size={12} />
                  </button>
                  {puedeEditar && (
                    <button
                      type="button"
                      onClick={() => handleEliminar(adj)}
                      className="p-1.5 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 cursor-pointer"
                      title="Eliminar adjunto"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ModalVisorAdjunto adjunto={adjuntoVisto} onCerrar={() => setAdjuntoVisto(null)} />
    </div>
  );
}
