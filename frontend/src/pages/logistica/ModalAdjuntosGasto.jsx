/**
 * Modal de comprobantes PDF / imágenes de un gasto abierto desde Logística (Maestros),
 * sin salir de la pantalla del expediente. Muestra tanto los adjuntos de la factura del gasto
 * como las constancias bancarias (vouchers) de sus pagos, con visor integrado.
 */
import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, FileText, X } from 'lucide-react';
import ModalBase from '../../components/ModalBase';
import SeccionAdjuntos from '../../components/SeccionAdjuntos';
import api from '../../services/api';
import useConsulta from '../../hooks/useConsulta';
import { useAuth } from '../../context/auth';
import { MONEDA, ROL, TIPO_ENTIDAD_ADJUNTO } from '../../constants';

export default function ModalAdjuntosGasto({ gasto, onCerrar }) {
  const navigate = useNavigate();
  const { idRol } = useAuth();
  const idGasto = gasto?.id_gasto ?? null;

  const consultarDetalle = useCallback(
    (signal) => api.get('/gastos/', { params: { id_gasto: idGasto, limit: 1 }, signal })
      .then((r) => r.data?.data?.[0] || null),
    [idGasto],
  );
  const { datos: detalle } = useConsulta(idGasto ? consultarDetalle : null, { inicial: null });

  const vouchersDelGasto = useMemo(() => {
    const pagos = detalle?.pagos_detalle || [];
    const vistos = new Map();
    for (const p of pagos) {
      if (p.voucher_id && !vistos.has(p.voucher_id)) {
        vistos.set(p.voucher_id, {
          voucher_id: p.voucher_id,
          banco_nombre: p.banco_nombre,
          numero_operacion: p.numero_operacion,
        });
      }
    }
    return Array.from(vistos.values());
  }, [detalle]);

  if (!gasto) return null;

  const puedeEditarGasto = [ROL.SUPERADMIN, ROL.OPERACIONES, ROL.FINANZAS].includes(idRol);

  return (
    <ModalBase
      abierto={Boolean(gasto)}
      onCerrar={onCerrar}
      className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileText size={18} className="text-teal-400 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white truncate">
              Comprobantes PDF · {gasto.concepto_nombre || `Gasto #${gasto.id_gasto}`}
            </h3>
            <p className="text-[11px] font-mono text-slate-400 truncate">
              Doc: {gasto.numero_documento || 'S/N'} · {gasto.moneda === MONEDA.PEN ? 'S/' : '$'} {parseFloat(gasto.monto_original || 0).toFixed(2)} · {gasto.estado_pago}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {idRol === ROL.SUPERADMIN && (
            <button
              type="button"
              onClick={() => { onCerrar(); navigate(`/app/gastos?gasto_id=${gasto.id_gasto}`); }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              title="Abrir la ficha completa en el módulo de Gastos"
            >
              <ExternalLink size={12} />
              <span className="hidden sm:inline">Ir a Gastos</span>
            </button>
          )}
          <button
            type="button"
            onClick={onCerrar}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Cerrar comprobantes"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="p-5 overflow-y-auto space-y-4">
        <SeccionAdjuntos
          key={`modal-adj-gasto-${gasto.id_gasto}`}
          entidadTipo={TIPO_ENTIDAD_ADJUNTO.GASTO}
          entidadId={gasto.id_gasto}
          puedeEditar={puedeEditarGasto}
          titulo="Factura / Comprobante del Gasto"
        />

        {vouchersDelGasto.map((v) => (
          <SeccionAdjuntos
            key={`modal-adj-voucher-${v.voucher_id}`}
            entidadTipo={TIPO_ENTIDAD_ADJUNTO.VOUCHER}
            entidadId={v.voucher_id}
            puedeEditar={false}
            titulo={`Constancia Bancaria de Pago · Voucher #${v.voucher_id}${v.banco_nombre ? ` (${v.banco_nombre} · Op. ${v.numero_operacion || 'S/N'})` : ''}`}
            mensajeVacio="Tesorería aún no ha adjuntado el PDF o foto de este voucher bancario."
          />
        ))}
      </div>
    </ModalBase>
  );
}
