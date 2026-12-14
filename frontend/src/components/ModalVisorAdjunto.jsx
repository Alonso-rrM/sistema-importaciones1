/**
 * Visor integrado de adjuntos (PDF e imágenes) dentro de un modal sin salir del sistema.
 * - Muestra el nombre original del archivo en la cabecera.
 * - Permite descargar conservando siempre el nombre original (`adjunto.nombre_original`).
 * - Permite abrir en una pestaña aparte si la usuaria lo prefiere.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { Download, ExternalLink, FileText, Image as ImageIcon, Loader2, X } from 'lucide-react';
import ModalBase from './ModalBase';
import api from '../services/api';
import useConsulta from '../hooks/useConsulta';
import { mensajeDeError } from '../context/interaccion';

function formatearTamano(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ModalVisorAdjunto({ adjunto, onCerrar }) {
  const idAdjunto = adjunto?.id_adjunto ?? null;
  const consultar = useCallback(
    (signal) => api.get(`/adjuntos/${idAdjunto}/archivo`, { responseType: 'blob', signal }).then((r) => r.data),
    [idAdjunto],
  );

  const { datos: blob, cargando, error } = useConsulta(idAdjunto ? consultar : null, { inicial: null });

  const blobUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);

  useEffect(() => () => {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
  }, [blobUrl]);

  if (!adjunto) return null;

  const esPdf = adjunto.tipo_mime === 'application/pdf';
  const nombreOriginal = adjunto.nombre_original || 'comprobante';

  const handleDescargar = () => {
    if (!blobUrl) return;
    const enlace = document.createElement('a');
    enlace.href = blobUrl;
    enlace.download = nombreOriginal;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
  };

  const handleAbrirPestana = () => {
    if (!blobUrl) return;
    const pestana = window.open(blobUrl, '_blank', 'noopener,noreferrer');
    if (pestana) pestana.opener = null;
  };

  return (
    <ModalBase
      abierto={Boolean(adjunto)}
      onCerrar={onCerrar}
      className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-5xl h-[88vh] flex flex-col overflow-hidden"
    >
      {/* CABECERA */}
      <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {esPdf
            ? <FileText size={18} className="text-rose-400 shrink-0" />
            : <ImageIcon size={18} className="text-sky-400 shrink-0" />}
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate" title={nombreOriginal}>
              {nombreOriginal}
            </h3>
            <p className="text-[11px] font-mono text-slate-400">
              {esPdf ? 'Documento PDF' : 'Imagen'} · {formatearTamano(adjunto.tamano_bytes)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!blobUrl}
            onClick={handleDescargar}
            className="px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title={`Descargar como ${nombreOriginal}`}
          >
            <Download size={13} />
            <span>Descargar</span>
          </button>
          <button
            type="button"
            disabled={!blobUrl}
            onClick={handleAbrirPestana}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Abrir en una pestaña nueva del navegador"
          >
            <ExternalLink size={13} />
            <span className="hidden sm:inline">Nueva pestaña</span>
          </button>
          <button
            type="button"
            onClick={onCerrar}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Cerrar visor"
            title="Cerrar (Escape)"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* CUERPO DEL VISOR */}
      <div className="flex-1 min-h-0 bg-slate-950 flex items-center justify-center overflow-auto">
        {cargando ? (
          <div className="flex flex-col items-center gap-2 text-slate-400 text-xs">
            <Loader2 size={24} className="animate-spin text-teal-400" />
            <span>Cargando {nombreOriginal}...</span>
          </div>
        ) : error ? (
          <div className="text-center p-6 max-w-md space-y-2">
            <p className="text-sm font-semibold text-rose-400">No se pudo cargar el archivo</p>
            <p className="text-xs text-slate-400">{mensajeDeError(error)}</p>
          </div>
        ) : blobUrl ? (
          esPdf ? (
            <iframe
              src={blobUrl}
              title={nombreOriginal}
              className="w-full h-full border-0 bg-white"
            />
          ) : (
            <div className="p-4 flex items-center justify-center w-full h-full">
              <img
                src={blobUrl}
                alt={nombreOriginal}
                className="max-w-full max-h-full object-contain rounded-lg shadow-lg"
              />
            </div>
          )
        ) : null}
      </div>
    </ModalBase>
  );
}
