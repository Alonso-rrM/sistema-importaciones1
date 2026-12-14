/**
 * Base unificada de modales con Portal (`document.body`), z-index apilado automáticamente y pila de Escape:
 * - Si un modal abre otro modal encima (ej. ModalNuevoGasto -> ModalCrearProveedorRapido), el hijo siempre
 *   se renderiza por encima (zIndex creciente) y pulsar Escape cierra ÚNICAMENTE el modal superior.
 * - Los diálogos de ProveedorInteraccion (z-[80]) están siempre por encima y consumen Escape primero.
 */
import { useEffect, useEffectEvent, useId, useState } from 'react';
import { createPortal } from 'react-dom';

const pilaModales = [];

function ModalBaseContenido({
  onCerrar,
  bloqueado,
  cerrarAlClickFondo,
  maxWidth,
  className,
  etiquetaAria,
  children,
}) {
  const modalId = useId();
  // Calcula el nivel al montarse (sin setState dentro de useEffect: compatible con React Compiler)
  const [zIndex] = useState(() => 50 + pilaModales.length * 10);

  const solicitarCierre = useEffectEvent(() => {
    if (!bloqueado) onCerrar?.();
  });

  useEffect(() => {
    pilaModales.push(modalId);

    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (pilaModales[pilaModales.length - 1] !== modalId) return;
      if (document.querySelector('[data-dialogo]')) return;
      e.preventDefault();
      e.stopPropagation();
      solicitarCierre();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      const pos = pilaModales.indexOf(modalId);
      if (pos >= 0) pilaModales.splice(pos, 1);
    };
  }, [modalId]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      style={{ zIndex }}
      className="modal-backdrop-filtro fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
      onMouseDown={(e) => {
        if (cerrarAlClickFondo && !bloqueado && e.target === e.currentTarget) {
          onCerrar?.();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={etiquetaAria}
        className={`w-full ${maxWidth} bg-slate-900 border border-slate-800 rounded-xl shadow-2xl overflow-hidden text-slate-100 ${className}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

export default function ModalBase({
  abierto = true,
  onCerrar,
  bloqueado = false,
  cerrarAlClickFondo = true,
  maxWidth = 'max-w-lg',
  className = '',
  etiquetaAria,
  children,
}) {
  if (!abierto) return null;
  return (
    <ModalBaseContenido
      onCerrar={onCerrar}
      bloqueado={bloqueado}
      cerrarAlClickFondo={cerrarAlClickFondo}
      maxWidth={maxWidth}
      className={className}
      etiquetaAria={etiquetaAria}
    >
      {children}
    </ModalBaseContenido>
  );
}
