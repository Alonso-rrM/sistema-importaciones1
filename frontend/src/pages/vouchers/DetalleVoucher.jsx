/** Panel derecho de Vouchers: cabecera, KPIs financieros, detalle con pagos vinculados o formulario. */
import { AlertTriangle, Banknote, FileText, Pencil, Plus, Ticket, Trash2 } from 'lucide-react';
import { FORMA_PAGO_VOUCHER, MONEDA, TIPO_ENTIDAD_ADJUNTO } from '../../constants';
import SeccionAdjuntos from '../../components/SeccionAdjuntos';
import { restarMontosExactos } from '../../utils/moneda';
import FormularioVoucher from './FormularioVoucher';
import PagosDelVoucher from './PagosDelVoucher';
import { esPagoPresencial, infoFormaPago } from './formaPago';

export default function DetalleVoucher({
  selectedVoucher,
  viewMode,
  puedeEscribir = false,
  bancoSeleccionadoNombre,
  importadorSeleccionadoNombre,
  voucherTieneUso,
  tienePagos,
  formData,
  setFormData,
  isGuardando,
  opcionesBancos,
  opcionesImportadores,
  onNuevo,
  onModificar,
  onEliminar,
  onLiquidar,
  onGuardar,
  onCancelarEdicion,
  onPagoReversado,
}) {
  return (
    <section className="lg:col-span-7 flex flex-col bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl min-h-0">
      {!selectedVoucher && viewMode !== 'NUEVO' ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-slate-500">
          <div className="w-16 h-16 rounded-2xl bg-teal-500/10 border border-teal-500/20 flex items-center justify-center text-3xl mb-4 shadow-inner">
            <Ticket size={32} className="inline-block shrink-0 text-teal-400" />
          </div>
          <h3 className="text-base font-bold text-slate-300">Estación de Gestión de Vouchers</h3>
          <p className="text-xs text-slate-500 max-w-sm mt-1.5">
            Seleccione un depósito bancario de la bandeja para consultar consumos, saldos o registrar amortizaciones.
          </p>
          {puedeEscribir && (
            <button
              onClick={onNuevo}
              className="mt-4 px-4 py-2 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-xs font-bold transition-all shadow-md shadow-teal-600/20 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} className="shrink-0" />
              <span>Registrar Nuevo Voucher</span>
            </button>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-5 space-y-5">
          {/* CABECERA WORKSTATION */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="text-base font-bold text-white tracking-tight">
                  {viewMode === 'NUEVO' ? 'Nuevo Depósito Bancario' : `Voucher #${selectedVoucher?.id_voucher} · ${bancoSeleccionadoNombre}`}
                </h2>
                {viewMode !== 'NUEVO' && (
                  <>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      parseFloat(selectedVoucher?.saldo_disponible || 0) > 0.009
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                    }`}>
                      {parseFloat(selectedVoucher?.saldo_disponible || 0) > 0.009 ? 'DISPONIBLE' : 'AGOTADO'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      selectedVoucher?.forma_pago === FORMA_PAGO_VOUCHER.VENTANILLA_EFECTIVO
                        ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                        : selectedVoucher?.forma_pago === FORMA_PAGO_VOUCHER.AGENTE_BANCARIO
                          ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}>
                      {infoFormaPago(selectedVoucher?.forma_pago).label}
                    </span>
                  </>
                )}
              </div>

              {viewMode === 'DETALLE' && puedeEscribir && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={onModificar}
                    className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil size={13} className="shrink-0" />
                    <span>Modificar</span>
                  </button>
                  <button
                    onClick={() => onEliminar(selectedVoucher)}
                    className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-rose-300 border border-rose-500/30 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 size={13} className="shrink-0" />
                    <span>Eliminar</span>
                  </button>
                  <button
                    onClick={onLiquidar}
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-bold transition-all shadow-md shadow-purple-600/20 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Banknote size={14} className="shrink-0" />
                    <span>Liquidar</span>
                  </button>
                </div>
              )}
            </div>

            {viewMode !== 'NUEVO' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1 border-t border-slate-800/80">
                <div>
                  <span className="text-slate-500 text-[10px] uppercase font-bold block">
                    {esPagoPresencial(selectedVoucher?.forma_pago) ? 'N° Póliza / C.D.A. / Ref.' : 'N° Operación'}
                  </span>
                  <span className="font-mono text-teal-400 font-bold">{selectedVoucher?.numero_operacion}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] uppercase font-bold block">Banco</span>
                  <span className="text-slate-200 font-semibold truncate block">{bancoSeleccionadoNombre}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] uppercase font-bold block">Empresa Titular</span>
                  <span className="text-slate-200 font-semibold truncate block">{importadorSeleccionadoNombre}</span>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] uppercase font-bold block">Transferencia</span>
                  <span className="font-mono text-slate-200">{selectedVoucher?.fecha_transferencia || 'No indicada'}</span>
                </div>
              </div>
            )}
          </div>

          {/* KPIS FINANCIEROS */}
          {viewMode !== 'NUEVO' && selectedVoucher && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Monto Total</span>
                <div className="mt-1 font-mono font-bold text-sm text-slate-100 tabular-nums">
                  {selectedVoucher?.moneda === MONEDA.PEN ? 'S/' : '$'} {parseFloat(selectedVoucher?.monto_total || 0).toFixed(2)}
                </div>
                <span className="text-[10px] text-slate-500 mt-0.5 block">Depósito inicial</span>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Consumido</span>
                <div className="mt-1 font-mono font-bold text-sm text-slate-300 tabular-nums">
                  {selectedVoucher?.moneda === MONEDA.PEN ? 'S/' : '$'} {restarMontosExactos(selectedVoucher?.monto_total ?? '0', selectedVoucher?.saldo_disponible ?? '0')}
                </div>
                <span className="text-[10px] text-slate-500 mt-0.5 block">Liquidado en gastos</span>
              </div>

              <div className="bg-emerald-950/20 border border-emerald-500/30 rounded-xl p-3">
                <span className="text-[10px] uppercase font-bold text-emerald-400 block tracking-wider">Saldo Disponible</span>
                <div className="mt-1 font-mono font-bold text-sm text-emerald-400 tabular-nums">
                  {selectedVoucher?.moneda === MONEDA.PEN ? 'S/' : '$'} {parseFloat(selectedVoucher?.saldo_disponible || 0).toFixed(2)}
                </div>
                <span className="text-[10px] text-emerald-500 mt-0.5 block">A favor de la empresa</span>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">Tasa de Consumo</span>
                <div className="mt-1 font-mono text-sm text-slate-200">
                  {parseFloat(selectedVoucher?.monto_total || 0) > 0 ? Math.round(((parseFloat(selectedVoucher?.monto_total || 0) - parseFloat(selectedVoucher?.saldo_disponible || 0)) / parseFloat(selectedVoucher?.monto_total || 1)) * 100) : 0}%
                </div>
                <span className="text-[10px] text-slate-500 mt-0.5 block">Amortizado</span>
              </div>
            </div>
          )}

          {/* DETALLE O FORMULARIO */}
          {viewMode === 'DETALLE' ? (
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
                <FileText size={15} className="text-teal-400 shrink-0" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                  Detalles del Comprobante Bancario
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="bg-slate-900/80 border border-slate-800 p-3.5 rounded-lg space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-teal-400 block tracking-wider">Banco & Operación</span>
                  <div className="font-semibold text-slate-200">{bancoSeleccionadoNombre}</div>
                  <div className="font-mono text-slate-400">Nº Op: {selectedVoucher?.numero_operacion}</div>
                </div>

                <div className="bg-slate-900/80 border border-slate-800 p-3.5 rounded-lg space-y-1.5">
                  <span className="text-[10px] uppercase font-bold text-purple-400 block tracking-wider">Empresa Titular</span>
                  <div className="font-semibold text-slate-200">{importadorSeleccionadoNombre}</div>
                  <div className="text-slate-400">Fondos aplicables exclusivamente a esta razón social</div>
                </div>
              </div>

              {voucherTieneUso && (
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-amber-200 text-xs flex items-center gap-3">
                  <AlertTriangle size={16} className="text-amber-400 shrink-0" />
                  <div>
                    <strong className="text-amber-300">Voucher en uso activo:</strong> Tiene consumidos <strong>{selectedVoucher.moneda} {restarMontosExactos(selectedVoucher.monto_total ?? '0', selectedVoucher.saldo_disponible ?? '0')}</strong>.
                    Para eliminar este voucher, primero reverse los pagos vinculados abajo.
                  </div>
                </div>
              )}

              <PagosDelVoucher key={selectedVoucher.id_voucher} voucher={selectedVoucher} puedeReversar={puedeEscribir} onPagoReversado={onPagoReversado} />

              <SeccionAdjuntos
                key={`adj-voucher-${selectedVoucher.id_voucher}`}
                entidadTipo={TIPO_ENTIDAD_ADJUNTO.VOUCHER}
                entidadId={selectedVoucher.id_voucher}
                puedeEditar={puedeEscribir}
                titulo="Constancia Bancaria Adjunta (PDF / Foto)"
              />
            </div>
          ) : (
            <FormularioVoucher
              formData={formData} setFormData={setFormData} viewMode={viewMode} isGuardando={isGuardando}
              handleGuardar={onGuardar} handleCancelarEdicion={onCancelarEdicion}
              opcionesBancos={opcionesBancos} opcionesImportadores={opcionesImportadores} tienePagos={tienePagos}
            />
          )}
        </div>
      )}
    </section>
  );
}
