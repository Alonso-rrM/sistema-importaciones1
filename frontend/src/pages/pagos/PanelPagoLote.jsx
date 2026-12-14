/**
 * Panel derecho de Pago por Lote: liquida múltiples gastos del MISMO importador contra un único voucher
 * bancario en una transacción atómica (`POST /pagos/lote`) con vista previa en vivo del saldo restante.
 */
import { useCallback, useState } from 'react';
import { Banknote, Layers, ShieldCheck, X } from 'lucide-react';
import api from '../../services/api';
import useConsulta from '../../hooks/useConsulta';
import SelectBuscable from '../../components/SelectBuscable';
import InputNumero from '../../components/InputNumero';
import InputFecha from '../../components/InputFecha';
import { MONEDA } from '../../constants';
import { avisoDeCarga, mensajeDeError, useInteraccion } from '../../context/interaccion';
import { convertirMonedaExacta, restarMontosExactos, sumarMontosExactos, tcEsValido } from '../../utils/moneda';
import { hoyLocalISO } from '../../utils/fechas';
import { validarMonto } from '../../utils/validaciones';
import { nuevaClaveIdempotencia } from '../../utils/idempotencia';

const MAX_ITEMS_LOTE = 50;

function saldoTextoGasto(gasto) {
  const saldo = parseFloat(gasto?.saldo_pendiente ?? gasto?.monto_original ?? 0);
  return saldo > 0 ? saldo.toFixed(2) : '0.00';
}

export default function PanelPagoLote({
  gastos, bancos, tcSugerido, esUsuarioOperaciones, onPagoRegistrado, onQuitarGasto, onLimpiarLote,
}) {
  const { avisar, confirmar } = useInteraccion();
  const [voucherId, setVoucherId] = useState(null);
  const [fechaPago, setFechaPago] = useState(hoyLocalISO);
  // null = sigue al TC oficial SUNAT del encabezado en vivo; texto = editado manualmente
  const [tipoCambioManual, setTipoCambioManual] = useState(null);
  const [importesPorGasto, setImportesPorGasto] = useState({});
  const [idempotencyKey, setIdempotencyKey] = useState(nuevaClaveIdempotencia);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mensajeError, setMensajeError] = useState(null);

  const idImportador = gastos[0]?.id_importador;
  const nombreImportador = gastos[0]?.importador_nombre || 'N/A';

  const consultarVouchers = useCallback(async (signal) => {
    const res = await api.get(`/vouchers/?saldo_mayor_cero=true&id_importador=${idImportador}&limit=100`, { signal });
    const nombresBancos = Object.fromEntries(bancos.map((b) => [b.id_banco, b.nombre]));
    return (res.data?.data || []).map((v) => ({
      value: v.id_voucher,
      label: `${nombresBancos[v.banco_id] || 'Banco'} · Op: ${v.numero_operacion} (Saldo: ${v.moneda} ${parseFloat(v.saldo_disponible).toFixed(2)})`,
      voucher: v,
    }));
  }, [idImportador, bancos]);

  const { datos: opcionesVouchers, cargando: isLoadingVouchers } = useConsulta(
    idImportador ? consultarVouchers : null,
    { inicial: [], alFallar: (error) => avisoDeCarga(avisar, 'los vouchers del importador')(error) },
  );

  const voucherSeleccionado = opcionesVouchers.find((op) => op.value === voucherId)?.voucher || null;
  const monedaVoucher = voucherSeleccionado?.moneda || gastos[0]?.moneda || MONEDA.USD;
  const simboloVoucher = monedaVoucher === MONEDA.PEN ? 'S/' : '$';
  const requiereTipoCambio = gastos.some((g) => g.moneda !== monedaVoucher);
  const tipoCambio = requiereTipoCambio ? (tipoCambioManual ?? tcSugerido) : '1.000';
  const tipoCambioValido = !requiereTipoCambio || tcEsValido(tipoCambio);

  const filas = gastos.map((g) => {
    const saldoBase = saldoTextoGasto(g);
    const importeTexto = importesPorGasto[g.id_gasto] ?? saldoBase;
    const excedeSaldo = parseFloat(restarMontosExactos(saldoBase, importeTexto)) < -0.05;
    const debitoVoucher = tipoCambioValido
      ? convertirMonedaExacta(importeTexto, g.moneda, monedaVoucher, tipoCambio)
      : '0.00';
    return { gasto: g, saldoBase, importeTexto, excedeSaldo, debitoVoucher };
  });

  const haySobrepago = filas.some((f) => f.excedeSaldo);
  const excedeLimiteItems = filas.length > MAX_ITEMS_LOTE;
  const contenedoresUnicos = new Set(
    gastos.map((g) => g.id_maestro ?? g.maestro_factura ?? g.id_gasto),
  ).size;
  const totalOriginalUsd = sumarMontosExactos(
    filas.filter((f) => f.gasto.moneda === MONEDA.USD).map((f) => f.importeTexto),
  );
  const totalOriginalPen = sumarMontosExactos(
    filas.filter((f) => f.gasto.moneda === MONEDA.PEN).map((f) => f.importeTexto),
  );
  const totalDebitoVoucher = sumarMontosExactos(filas.map((f) => f.debitoVoucher));
  const saldoVoucherTexto = voucherSeleccionado ? parseFloat(voucherSeleccionado.saldo_disponible).toFixed(2) : null;
  const saldoRestanteVoucher = saldoVoucherTexto !== null
    ? restarMontosExactos(saldoVoucherTexto, totalDebitoVoucher)
    : null;
  const saldoInsuficiente = saldoRestanteVoucher !== null && parseFloat(saldoRestanteVoucher) < 0;

  const actualizarImporte = (idGasto, valor) => {
    setImportesPorGasto((prev) => ({ ...prev, [idGasto]: valor }));
  };

  const handleQuitarGasto = (idGasto) => {
    setImportesPorGasto((prev) => {
      const copia = { ...prev };
      delete copia[idGasto];
      return copia;
    });
    onQuitarGasto(idGasto);
  };

  const procesarLote = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (esUsuarioOperaciones) {
      avisar('Operación denegada: Solo Tesorería o el Administrador pueden liquidar pagos.', 'advertencia');
      return;
    }
    if (excedeLimiteItems) {
      setMensajeError(`Un lote admite como máximo ${MAX_ITEMS_LOTE} obligaciones a la vez.`);
      return;
    }
    if (!voucherSeleccionado) {
      setMensajeError('Debe seleccionar un Voucher bancario con saldo disponible.');
      return;
    }
    if (requiereTipoCambio && !tipoCambioValido) {
      setMensajeError('Ingrese un tipo de cambio positivo válido (hasta 4 decimales).');
      return;
    }
    if (haySobrepago) {
      setMensajeError('Uno o más importes superan el saldo pendiente del gasto. Corrija las filas marcadas en rojo.');
      return;
    }
    if (saldoInsuficiente) {
      setMensajeError(
        `Saldo insuficiente en el voucher (${monedaVoucher} ${saldoVoucherTexto} disponibles frente a ${monedaVoucher} ${totalDebitoVoucher} requeridos).`,
      );
      return;
    }

    for (const fila of filas) {
      const check = validarMonto(fila.importeTexto, { etiqueta: `El importe del gasto #${fila.gasto.id_gasto}` });
      if (check.error) {
        setMensajeError(check.error);
        return;
      }
    }

    const detalleGastos = filas
      .map((f) => `• #${f.gasto.id_gasto} (${f.gasto.maestro_factura || '-'} · ${f.gasto.concepto_nombre || 'Gasto'}): ${f.gasto.moneda} ${convertirMonedaExacta(f.importeTexto, f.gasto.moneda, f.gasto.moneda, '1')}`)
      .join('\n');

    const confirmado = await confirmar({
      titulo: `Confirmar pago por lote (${filas.length} gastos)`,
      mensaje:
        `Importador:  ${nombreImportador}\n` +
        `Voucher:  Op. ${voucherSeleccionado.numero_operacion} (${monedaVoucher})\n` +
        `Total a descontar del voucher:  ${monedaVoucher} ${totalDebitoVoucher}\n` +
        `Saldo restante estimado:  ${monedaVoucher} ${saldoRestanteVoucher}\n` +
        (requiereTipoCambio ? `Tipo de cambio aplicado:  ${tipoCambio}\n` : '') +
        `\nObligaciones incluidas:\n${detalleGastos}\n\n` +
        'Todos los pagos se registrarán de forma atómica (si falla uno, no se descuenta nada).',
      textoAceptar: `Liquidar ${filas.length} gastos`,
    });
    if (!confirmado) return;

    setIsSubmitting(true);
    setMensajeError(null);
    try {
      const items = filas.map((f) => ({
        id_gasto: f.gasto.id_gasto,
        moneda: f.gasto.moneda,
        importe: String(f.importeTexto),
        tipo_cambio: f.gasto.moneda !== monedaVoucher ? String(tipoCambio) : '1',
        pago_moneda_cruzada: false,
        monto_moneda_origen: null,
      }));

      const res = await api.post(
        '/pagos/lote',
        { voucher_id: voucherSeleccionado.id_voucher, fecha_pago: fechaPago || null, items },
        { headers: { 'Idempotency-Key': idempotencyKey } },
      );

      const n = res.data?.pagos?.length || filas.length;
      avisar(
        `✅ Lote liquidado: ${n} gastos pagados · Total debitado: ${monedaVoucher} ${parseFloat(res.data?.total_debitado_voucher ?? totalDebitoVoucher).toFixed(2)}.`,
        'exito',
      );
      setIdempotencyKey(nuevaClaveIdempotencia());
      onLimpiarLote();
      await onPagoRegistrado();
    } catch (error) {
      setMensajeError(`Error en pago por lote: ${mensajeDeError(error, 'No se pudo procesar el lote.')}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="lg:col-span-7 flex flex-col bg-slate-900 border border-purple-500/40 rounded-xl overflow-hidden shadow-xl min-h-0">
      <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-5 space-y-4">

        {/* CABECERA DEL LOTE */}
        <div className="bg-purple-950/30 border border-purple-500/30 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-purple-500/20 border border-purple-500/40 flex items-center justify-center shrink-0">
                <Layers size={18} className="text-purple-300" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-white tracking-tight">
                    Canasta de Pago por Lote · {filas.length} {filas.length === 1 ? 'obligación' : 'obligaciones'}
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-teal-500/15 text-teal-300 border border-teal-500/35">
                    {contenedoresUnicos} {contenedoresUnicos === 1 ? 'contenedor' : 'contenedores'}
                  </span>
                </div>
                <p className="text-xs text-purple-200/80">
                  Importador: <span className="font-semibold text-white">{nombreImportador}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLimpiarLote}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 cursor-pointer"
            >
              Cancelar lote
            </button>
          </div>
          <p className="text-[11px] text-purple-200/80 border-t border-purple-500/20 pt-2">
            Puedes seguir buscando otros contenedores o proveedores a la izquierda y marcarlos con ☑: se irán acumulando aquí para pagarlos juntos con un solo voucher.
          </p>
        </div>

        {mensajeError && (
          <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-300 text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-base">⚠️</span>
              <span>{mensajeError}</span>
            </div>
            <button type="button" onClick={() => setMensajeError(null)} className="text-rose-400 hover:text-rose-200 cursor-pointer">✕</button>
          </div>
        )}

        <form onSubmit={procesarLote} className="space-y-4">
          {/* SELECTOR DE VOUCHER, FECHA Y TC */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wide mb-1.5 flex items-center justify-between">
                <span>Voucher Bancario Único ({nombreImportador}) *</span>
                {isLoadingVouchers && <span className="text-purple-400 text-[10px] animate-pulse">Cargando vouchers...</span>}
              </label>
              <SelectBuscable
                acento="morado"
                options={opcionesVouchers}
                value={opcionesVouchers.find((op) => op.value === voucherId) || null}
                onChange={(op) => setVoucherId(op ? op.value : null)}
                placeholder="Seleccionar voucher con saldo para todo el lote..."
                isClearable
                noOptionsMessage={() => 'No hay vouchers con saldo disponible para este importador'}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-1">
                  Fecha de Transferencia
                </label>
                <InputFecha
                  acento="morado"
                  aria-label="Fecha de transferencia"
                  max={hoyLocalISO()}
                  value={fechaPago}
                  onChange={setFechaPago}
                  className="text-xs bg-slate-900 border border-slate-700 rounded-lg p-2 text-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-1">
                  Tipo de Cambio {requiereTipoCambio ? '(multimoneda)' : '(no requerido)'}
                </label>
                <InputNumero
                  step="0.001"
                  value={tipoCambio}
                  onChange={(e) => setTipoCambioManual(e.target.value)}
                  disabled={!requiereTipoCambio}
                  className="w-full text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg p-2 text-white disabled:bg-slate-950 disabled:text-slate-500 focus:outline-none focus:border-purple-500"
                />
                {requiereTipoCambio && !tipoCambioValido && (
                  <span className="text-[10px] text-rose-400 block mt-1">Ingrese un T.C. válido mayor a 0.</span>
                )}
              </div>
            </div>
          </div>

          {/* TABLA DE GASTOS DEL LOTE */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-900/60 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Detalle de obligaciones a liquidar
              </span>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                {parseFloat(totalOriginalUsd) > 0 && (
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-teal-300 border border-slate-700">
                    USD ${totalOriginalUsd}
                  </span>
                )}
                {parseFloat(totalOriginalPen) > 0 && (
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700">
                    PEN S/ {totalOriginalPen}
                  </span>
                )}
                <span className="text-slate-400 font-sans">
                  Máx. {MAX_ITEMS_LOTE} · editable para pago parcial
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-900/80 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-3 py-2 text-left">Contenedor · Gasto · Proveedor</th>
                    <th className="px-3 py-2 text-right">Saldo</th>
                    <th className="px-3 py-2 text-right">Importe a Pagar</th>
                    <th className="px-3 py-2 text-right">Débito ({monedaVoucher})</th>
                    <th className="px-2 py-2 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filas.map(({ gasto: g, saldoBase, importeTexto, excedeSaldo, debitoVoucher }) => {
                    const simbolo = g.moneda === MONEDA.PEN ? 'S/' : '$';
                    return (
                      <tr key={g.id_gasto} className="hover:bg-slate-900/40">
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/30 font-mono text-[10px] font-bold">
                              {g.maestro_factura || 'S/F'}
                            </span>
                            <span className="font-semibold text-slate-100 truncate max-w-[200px]" title={g.concepto_nombre || 'Gasto'}>
                              <span className="font-mono text-purple-400 mr-1">#{g.id_gasto}</span>
                              {g.concepto_nombre || 'Gasto'}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate max-w-[260px] mt-0.5">
                            {g.proveedor_nombre || 'Sin proveedor'}
                            {g.numero_documento ? ` · Doc ${g.numero_documento}` : ''}
                            {g.dam_numero ? ` · DAM ${g.dam_numero}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-slate-400 whitespace-nowrap">
                          {simbolo} {saldoBase}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <span className="text-[10px] font-mono text-slate-400">{g.moneda}</span>
                            <InputNumero
                              step="0.01"
                              value={importeTexto}
                              onChange={(e) => actualizarImporte(g.id_gasto, e.target.value)}
                              className={`w-24 text-xs font-mono font-bold bg-slate-900 border rounded px-2 py-1 text-right focus:outline-none ${
                                excedeSaldo
                                  ? 'border-rose-500 text-rose-400 focus:border-rose-500'
                                  : 'border-slate-700 text-emerald-400 focus:border-purple-500'
                              }`}
                            />
                          </div>
                          {excedeSaldo && (
                            <div className="text-[10px] text-rose-400 font-semibold mt-0.5">Supera el saldo</div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-purple-300 whitespace-nowrap">
                          {tipoCambioValido ? `${simboloVoucher} ${debitoVoucher}` : '—'}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleQuitarGasto(g.id_gasto)}
                            className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                            title="Quitar del lote"
                          >
                            <X size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* RESUMEN EN VIVO DEL SALDO DEL VOUCHER */}
          <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl p-3.5 border ${
            saldoInsuficiente
              ? 'bg-rose-950/30 border-rose-500/40'
              : 'bg-slate-950/80 border-slate-800'
          }`}>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Total a debitar</span>
              <span className="font-mono font-bold text-base text-purple-300 tabular-nums">
                {tipoCambioValido ? `${simboloVoucher} ${totalDebitoVoucher}` : '—'}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Disponible en voucher</span>
              <span className="font-mono font-bold text-base text-slate-100 tabular-nums">
                {saldoVoucherTexto !== null ? `${simboloVoucher} ${saldoVoucherTexto}` : 'Seleccione voucher'}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Saldo restante tras lote</span>
              <span className={`font-mono font-bold text-base tabular-nums ${
                saldoRestanteVoucher === null || !tipoCambioValido
                  ? 'text-slate-500'
                  : saldoInsuficiente
                    ? 'text-rose-400'
                    : 'text-emerald-400'
              }`}>
                {saldoRestanteVoucher !== null && tipoCambioValido ? `${simboloVoucher} ${saldoRestanteVoucher}` : '—'}
              </span>
              {saldoInsuficiente && (
                <span className="block text-[10px] text-rose-400 font-semibold">Saldo insuficiente en el voucher</span>
              )}
            </div>
          </div>

          {/* BARRA DE ACCIÓN */}
          <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono">
              <ShieldCheck size={14} className="inline-block shrink-0 text-emerald-400" />
              <span>Idempotency-Key:</span>
              <span className="text-slate-300 truncate max-w-[140px]" title={idempotencyKey}>
                {idempotencyKey.substring(0, 16)}...
              </span>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || esUsuarioOperaciones || !voucherSeleccionado || saldoInsuficiente || haySobrepago || excedeLimiteItems || !tipoCambioValido}
              className="px-6 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white rounded-lg text-xs font-bold tracking-wide transition-all shadow-lg shadow-purple-600/20 flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>Procesando Lote...</span>
                </>
              ) : (
                <>
                  <Banknote size={15} className="inline-block shrink-0" />
                  <span>Confirmar Pago por Lote ({filas.length})</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
