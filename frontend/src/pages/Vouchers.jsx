/**
 * VOUCHERS BANCARIOS: depósitos de cada importador que financian los pagos.
 * Partes en pages/vouchers/: BandejaVouchers · DetalleVoucher · FormularioVoucher · PagosDelVoucher · ModalEliminarVoucher
 */
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Scale, Ticket } from 'lucide-react';
import api from '../services/api';
import useConsulta from '../hooks/useConsulta';
import useDebounce from '../hooks/useDebounce';
import { useBancos, useImportadores } from '../hooks/useCatalogosCompartidos';
import { FORMA_PAGO_VOUCHER, MONEDA, ROL } from '../constants';
import { avisoDeCarga, mensajeDeError, useInteraccion } from '../context/interaccion';
import { validarMonto } from '../utils/validaciones';
import { hoyLocalISO } from '../utils/fechas';
import { obtenerRol } from '../utils/session';
import BandejaVouchers from './vouchers/BandejaVouchers';
import DetalleVoucher from './vouchers/DetalleVoucher';
import ModalEliminarVoucher from './vouchers/ModalEliminarVoucher';
import { FILTRO_SALDO } from './vouchers/filtros';

const formularioVacio = () => ({
  banco_id: null,
  id_importador: null,
  numero_operacion: '',
  forma_pago: FORMA_PAGO_VOUCHER.TRANSFERENCIA,
  monto_total: '',
  moneda: MONEDA.USD,
  fecha_transferencia: hoyLocalISO(),
});

const formularioDesdeVoucher = (v) => ({
  banco_id: v.banco_id || null,
  id_importador: v.id_importador || null,
  numero_operacion: v.numero_operacion || '',
  forma_pago: v.forma_pago || FORMA_PAGO_VOUCHER.TRANSFERENCIA,
  monto_total: v.monto_total !== undefined && v.monto_total !== null ? String(v.monto_total) : '',
  moneda: v.moneda || MONEDA.USD,
  fecha_transferencia: v.fecha_transferencia ? String(v.fecha_transferencia).slice(0, 10) : '',
  version: v.version
});

const Vouchers = () => {
  const { avisar } = useInteraccion();
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState('DETALLE');
  const [selectedId, setSelectedId] = useState(null);
  const [voucherEditando, setVoucherEditando] = useState(null);
  const puedeEscribir = [ROL.SUPERADMIN, ROL.FINANZAS].includes(obtenerRol());

  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 400);
  const [filtroSaldo, setFiltroSaldo] = useState(FILTRO_SALDO.TODOS);
  const [filtroFormaPago, setFiltroFormaPago] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [isGuardando, setIsGuardando] = useState(false);
  const [voucherAEliminar, setVoucherAEliminar] = useState(null);
  const [formData, setFormData] = useState(formularioVacio);

  const { datos: bancosRaw } = useBancos();
  const { datos: importadoresRaw } = useImportadores();
  const opcionesBancos = useMemo(
    () => bancosRaw.map((b) => ({ value: b.id_banco, label: b.nombre })),
    [bancosRaw],
  );
  const opcionesImportadores = useMemo(
    () => importadoresRaw.map((i) => ({ value: i.id_importador, label: i.nombre })),
    [importadoresRaw],
  );

  const consultarVouchers = useCallback((signal) => {
    const params = { page, limit, search: debouncedSearch.trim() || undefined };
    if (filtroSaldo === FILTRO_SALDO.CON_SALDO) params.saldo_mayor_cero = true;
    if (filtroSaldo === FILTRO_SALDO.AGOTADOS) params.saldo_cero = true;
    if (filtroFormaPago) params.forma_pago = filtroFormaPago;
    return api.get('/vouchers/', { params, signal }).then((r) => r.data);
  }, [page, limit, debouncedSearch, filtroSaldo, filtroFormaPago]);
  const { datos: paginaVouchers, cargando: isLoading, recargar } = useConsulta(consultarVouchers, {
    alFallar: (error) => avisoDeCarga(avisar, 'los vouchers')(error),
  });
  const vouchers = paginaVouchers?.data || [];
  const totalPages = paginaVouchers?.total_paginas || 1;
  const totalRegistros = paginaVouchers?.total_registros || 0;
  const cargarVouchers = () => recargar().catch((error) => avisoDeCarga(avisar, 'los vouchers')(error));

  const selectedVoucher = vouchers.find((v) => v.id_voucher === selectedId)
    || (viewMode === 'MODIFICAR' ? voucherEditando : null)
    || (viewMode === 'DETALLE' ? vouchers[0] || null : null);

  const handleSelect = (v) => {
    setSelectedId(v.id_voucher);
    setVoucherEditando(null);
    setViewMode('DETALLE');
  };

  const handleNuevo = () => {
    setSelectedId(null);
    setVoucherEditando(null);
    setViewMode('NUEVO');
    setFormData(formularioVacio());
  };

  const handleModificar = () => {
    if (!selectedVoucher) return;
    setSelectedId(selectedVoucher.id_voucher);
    setVoucherEditando(selectedVoucher);
    setFormData(formularioDesdeVoucher(selectedVoucher));
    setViewMode('MODIFICAR');
  };

  const tienePagos = selectedVoucher
    ? Math.abs(parseFloat(selectedVoucher.monto_total || 0) - parseFloat(selectedVoucher.saldo_disponible || 0)) > 0.009
    : false;

  const handleGuardar = async (e) => {
    e.preventDefault();
    if (isGuardando) return;
    if (!formData.banco_id) return avisar('Debe seleccionar una entidad bancaria.', 'error');
    if (!formData.id_importador) return avisar('Debe seleccionar la empresa importadora.', 'error');
    if (!formData.numero_operacion.trim()) return avisar('Debe ingresar el número de operación.', 'error');
    const monto = validarMonto(formData.monto_total, { etiqueta: 'El monto total' });
    if (monto.error) return avisar(monto.error, 'error');
    if (!formData.fecha_transferencia) return avisar('Debe indicar la fecha de transferencia.', 'error');
    if (formData.fecha_transferencia > hoyLocalISO()) return avisar('La fecha de transferencia no puede ser futura.', 'error');

    setIsGuardando(true);
    try {
      const payload = {
        banco_id: parseInt(formData.banco_id, 10),
        id_importador: parseInt(formData.id_importador, 10),
        numero_operacion: formData.numero_operacion.trim(),
        forma_pago: formData.forma_pago || FORMA_PAGO_VOUCHER.TRANSFERENCIA,
        monto_total: monto.valor,
        moneda: formData.moneda,
        fecha_transferencia: formData.fecha_transferencia,
      };
      if (viewMode === 'NUEVO') {
        const res = await api.post('/vouchers/', payload);
        avisar('✅ Voucher registrado exitosamente.', 'exito');
        setFiltroSaldo(FILTRO_SALDO.TODOS);
        setPage(1);
        await cargarVouchers();
        setSelectedId(res.data?.id_voucher || null);
      } else {
        const idObjetivo = voucherEditando?.id_voucher || selectedVoucher?.id_voucher;
        await api.put(`/vouchers/${idObjetivo}`, { ...payload, version: formData.version });
        avisar('✅ Voucher actualizado exitosamente.', 'exito');
        setVoucherEditando(null);
        await cargarVouchers();
      }
      setViewMode('DETALLE');
    } catch (error) {
      avisar(`❌ ${mensajeDeError(error, 'Error al guardar voucher.')}`, 'error');
    } finally {
      setIsGuardando(false);
    }
  };

  const nombreDe = (opciones, id) => opciones.find((o) => o.value === id)?.label || 'N/A';
  const bancoSeleccionadoNombre = nombreDe(opcionesBancos, selectedVoucher?.banco_id || formData.banco_id);
  const importadorSeleccionadoNombre = nombreDe(opcionesImportadores, selectedVoucher?.id_importador || formData.id_importador);

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950 text-slate-100 overflow-hidden font-sans">
      <header className="px-6 py-4 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-xl shadow-inner">
            <Ticket size={20} className="inline-block shrink-0 text-teal-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-white tracking-tight">Vouchers Bancarios y Depósitos</h1>
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-teal-500/20 text-teal-300 border border-teal-500/30">
                Módulo Tesorería
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Control de fondos prepagados y cartas fianza para amortización de obligaciones aduaneras
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {puedeEscribir && (
            <button
              onClick={handleNuevo}
              className="px-3.5 py-1.5 bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold rounded-lg transition-colors shadow-lg shadow-teal-600/20 flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} className="shrink-0" />
              <span>Nuevo Voucher</span>
            </button>
          )}
          <button
            onClick={() => navigate('/app/pagos')}
            className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-purple-300 text-xs font-semibold rounded-lg border border-purple-500/30 transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Scale size={14} className="shrink-0" />
            <span>Ir a Pagos</span>
          </button>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 p-5 min-h-0 overflow-hidden">
        <BandejaVouchers
          vouchers={vouchers} isLoading={isLoading} selectedId={selectedVoucher?.id_voucher ?? null} handleSelect={handleSelect}
          opcionesBancos={opcionesBancos} opcionesImportadores={opcionesImportadores}
          searchTerm={searchTerm} setSearchTerm={setSearchTerm} filtroSaldo={filtroSaldo} setFiltroSaldo={setFiltroSaldo}
          filtroFormaPago={filtroFormaPago} setFiltroFormaPago={setFiltroFormaPago}
          page={page} setPage={setPage} limit={limit} setLimit={setLimit} totalPages={totalPages} totalRegistros={totalRegistros}
        />

        <DetalleVoucher
          selectedVoucher={selectedVoucher}
          viewMode={viewMode}
          puedeEscribir={puedeEscribir}
          bancoSeleccionadoNombre={bancoSeleccionadoNombre}
          importadorSeleccionadoNombre={importadorSeleccionadoNombre}
          voucherTieneUso={tienePagos}
          tienePagos={tienePagos}
          formData={formData}
          setFormData={setFormData}
          isGuardando={isGuardando}
          opcionesBancos={opcionesBancos}
          opcionesImportadores={opcionesImportadores}
          onNuevo={handleNuevo}
          onModificar={handleModificar}
          onEliminar={setVoucherAEliminar}
          onLiquidar={() => navigate('/app/pagos')}
          onGuardar={handleGuardar}
          onCancelarEdicion={() => { setVoucherEditando(null); setViewMode('DETALLE'); }}
          onPagoReversado={cargarVouchers}
        />
      </div>

      {voucherAEliminar && (
        <ModalEliminarVoucher
          voucher={voucherAEliminar}
          voucherTieneUso={tienePagos}
          onCerrar={() => setVoucherAEliminar(null)}
          onEliminado={async () => { setSelectedId(null); await cargarVouchers(); }}
        />
      )}
    </div>
  );
};

export default Vouchers;
