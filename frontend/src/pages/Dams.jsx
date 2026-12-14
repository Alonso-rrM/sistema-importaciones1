/**
 * DECLARACIONES DAMs: gestión de DAMs, diligencias aduaneras y gastos asociados.
 * Partes en pages/dams/: BandejaDams · AccionesAduanerasDam · GastosDeLaDam · ModalEliminarDam
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Banknote, FileText, Trash2 } from 'lucide-react';
import api from '../services/api';
import useDebounce from '../hooks/useDebounce';
import useConsulta from '../hooks/useConsulta';
import { descargarExcel } from '../utils/exportUtils';
import { CANAL_CONTROL, ESTADO_DAM, TIPO_VALOR } from '../constants';
import { avisoDeCarga, mensajeDeError, useInteraccion } from '../context/interaccion';
import { validarMonto, validarNumeroDam } from '../utils/validaciones';
import BandejaDams from './dams/BandejaDams';
import AccionesAduanerasDam from './dams/AccionesAduanerasDam';
import GastosDeLaDam from './dams/GastosDeLaDam';
import ModalEliminarDam from './dams/ModalEliminarDam';
import InputNumero from '../components/InputNumero';

const FORMULARIO_VACIO = {
  id_maestro: '',
  numero_de_dam: '',
  serie: '',
  canal_control: CANAL_CONTROL.VERDE,
  monto_valor_provisional_usd: '',
  estado_dam: ESTADO_DAM.NUMERADA
};

const formularioDesdeDam = (d) => ({
  id_maestro: d.id_maestro != null ? String(d.id_maestro) : '',
  numero_de_dam: d.numero_de_dam || '',
  serie: d.serie || '',
  canal_control: d.canal_control || CANAL_CONTROL.VERDE,
  monto_valor_provisional_usd: d.monto_valor_provisional_usd != null ? String(d.monto_valor_provisional_usd) : '',
  estado_dam: d.estado_dam || ESTADO_DAM.NUMERADA
});

/**
 * Estado inicial de la pantalla según cómo se llegó a ella: desde Logística se puede abrir una DAM
 * ya existente (fromDam) o empezar una nueva para un contenedor (fromMaestro).
 */
function estadoInicialDesde(navegacion) {
  if (navegacion?.fromDam) {
    const d = navegacion.fromDam;
    return { selectedId: d.id_dam, viewMode: 'MODIFICAR', formData: formularioDesdeDam(d), damGastos: d.numero_de_dam, cambios: false };
  }
  if (navegacion?.fromMaestro) {
    return {
      selectedId: null, viewMode: 'NUEVO', damGastos: null, cambios: true,
      formData: { ...FORMULARIO_VACIO, id_maestro: String(navegacion.fromMaestro.id_maestro || '') },
    };
  }
  return { selectedId: null, viewMode: null, formData: FORMULARIO_VACIO, damGastos: null, cambios: false };
}

const Dams = () => {
  const { avisar, confirmar } = useInteraccion();
  const location = useLocation();
  const navigate = useNavigate();
  const [inicio] = useState(() => estadoInicialDesde(location.state));

  const [selectedId, setSelectedId] = useState(inicio.selectedId);
  const [viewMode, setViewMode] = useState(inicio.viewMode);

  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 400);

  const [canalFiltro, setCanalFiltro] = useState('');
  const [aforoFiltro, setAforoFiltro] = useState('');
  const [tipoValorFiltro, setTipoValorFiltro] = useState('');
  const [mostrarFiltros, setMostrarFiltros] = useState(false);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [damGastos, setDamGastos] = useState(inicio.damGastos);

  const [isGuardando, setIsGuardando] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(inicio.cambios);
  const [modalEliminar, setModalEliminar] = useState({ open: false, id: null, motivo: '' });
  const [isExportando, setIsExportando] = useState(false);
  const [formData, setFormData] = useState(inicio.formData);

  const consultarMaestros = useCallback(() => api.get('/maestros/lookup').then((r) => r.data || []), []);
  const { datos: maestros } = useConsulta(consultarMaestros, {
    inicial: [], alFallar: (error) => avisoDeCarga(avisar, 'la lista de contenedores')(error),
  });

  const maestrosMap = useMemo(() => {
    const map = {};
    maestros.forEach(m => { map[m.id_maestro] = m; });
    return map;
  }, [maestros]);

  const consultarDams = useCallback((signal) => {
    const aforoBool = aforoFiltro === 'REALIZADO' ? true : aforoFiltro === 'PENDIENTE' ? false : undefined;
    return api.get('/dams/', {
      params: {
        search: debouncedSearch.trim() || undefined,
        page,
        limit,
        canal_control: canalFiltro || undefined,
        aforo_realizado: aforoBool,
        tipo_valor: tipoValorFiltro || undefined
      },
      signal,
    }).then((r) => r.data);
  }, [debouncedSearch, page, limit, canalFiltro, aforoFiltro, tipoValorFiltro]);
  const { datos: paginaDams, recargar: recargarDams } = useConsulta(consultarDams, {
    alFallar: (error) => avisoDeCarga(avisar, 'la lista de DAMs')(error),
  });
  const dams = paginaDams?.data || [];
  const totalPages = paginaDams?.total_paginas || 1;
  const totalRegistros = paginaDams?.total_registros || 0;
  const cargarDams = () => recargarDams().catch((error) => avisoDeCarga(avisar, 'la lista de DAMs')(error));

  const consultarGastos = useCallback(
    (signal) => api.get('/gastos/', { params: { id_dam: selectedId, limit: 100 }, signal }).then((r) => r.data?.data || []),
    [selectedId],
  );
  const { datos: gastosVinculados, cargando: isLoadingGastos, recargar: recargarGastos } = useConsulta(
    selectedId && viewMode === 'MODIFICAR' ? consultarGastos : null,
    { inicial: [], alFallar: (error) => avisoDeCarga(avisar, 'los gastos de la DAM')(error) },
  );
  const mostrarGastosDe = (numeroDam) => {
    setDamGastos(numeroDam || null);
    if (selectedId) recargarGastos().catch((error) => avisoDeCarga(avisar, 'los gastos de la DAM')(error));
  };

  useEffect(() => {
    if (location.state?.fromDam || location.state?.fromMaestro) window.history.replaceState({}, document.title);
  }, [location.state]);

  const limpiarFiltros = () => {
    setSearchTerm('');
    setCanalFiltro('');
    setAforoFiltro('');
    setTipoValorFiltro('');
    setPage(1);
  };
  const hayFiltrosActivos = !!(searchTerm || canalFiltro || aforoFiltro || tipoValorFiltro);

  const irARegistrarGasto = () => navigate('/app/gastos', {
    state: { fromDam: { id_dam: selectedId, id_maestro: Number(formData.id_maestro) || null, numero_de_dam: formData.numero_de_dam } },
  });

  const handleFormChange = (campo, valor) => {
    setFormData(prev => ({ ...prev, [campo]: valor }));
    setHasUnsavedChanges(true);
  };

  const handleSelect = async (d) => {
    if (hasUnsavedChanges && !(await confirmar({ titulo: 'Cambios sin guardar', mensaje: 'Tienes cambios sin guardar. ¿Deseas descartarlos y cambiar de registro?', textoAceptar: 'Descartar cambios', peligro: true }))) return;
    setSelectedId(d.id_dam);
    setViewMode('MODIFICAR');
    setFormData(formularioDesdeDam(d));
    setHasUnsavedChanges(false);
    mostrarGastosDe(d.numero_de_dam);
  };

  const handleNuevo = async () => {
    if (hasUnsavedChanges && !(await confirmar({ titulo: 'Cambios sin guardar', mensaje: 'Tienes cambios sin guardar. ¿Deseas descartarlos y crear uno nuevo?', textoAceptar: 'Descartar cambios', peligro: true }))) return;
    setSelectedId(null);
    setViewMode('NUEVO');
    setFormData(FORMULARIO_VACIO);
    setHasUnsavedChanges(true);
    setDamGastos(null);
  };

  const handleGuardar = async (e) => {
    e.preventDefault();
    if (!formData.id_maestro) return avisar('Debe seleccionar un Maestro de Importación.', 'advertencia');
    let numeroDam = formData.numero_de_dam.trim();
    if (viewMode === 'NUEVO' || numeroDam !== damGastos) {
      const { valor, error } = validarNumeroDam(numeroDam);
      if (error) return avisar(error, 'advertencia');
      numeroDam = valor;
    }
    const maestroObjetivo = maestrosMap[formData.id_maestro];
    const esMaestroGarantizado = maestroObjetivo?.tipo_valor === TIPO_VALOR.GARANTIZADO;
    const monto = esMaestroGarantizado
      ? validarMonto(formData.monto_valor_provisional_usd, { etiqueta: 'El monto garantizado', opcional: true })
      : { valor: null, error: null };
    if (monto.error) return avisar(monto.error, 'advertencia');

    setIsGuardando(true);
    try {
      const payload = {
        id_maestro: parseInt(formData.id_maestro, 10),
        numero_de_dam: numeroDam,
        serie: formData.serie?.trim() || null,
        canal_control: formData.canal_control || CANAL_CONTROL.VERDE,
        monto_valor_provisional_usd: esMaestroGarantizado ? monto.valor : null,
        estado_dam: formData.estado_dam || ESTADO_DAM.NUMERADA
      };

      if (viewMode === 'NUEVO') {
        const res = await api.post('/dams/', payload);
        setSelectedId(res.data.id_dam);
        setViewMode('MODIFICAR');
      } else {
        await api.put(`/dams/${selectedId}`, payload);
      }
      setFormData((prev) => ({
        ...prev,
        numero_de_dam: numeroDam,
        monto_valor_provisional_usd: esMaestroGarantizado ? prev.monto_valor_provisional_usd : '',
      }));
      setDamGastos(numeroDam);

      await recargarDams();
      setHasUnsavedChanges(false);
      avisar('✅ Declaración DAM guardada exitosamente.', 'exito');
    } catch (error) {
      avisar(`Error al guardar:\n${mensajeDeError(error, 'Error al guardar')}`, 'error');
    } finally {
      setIsGuardando(false);
    }
  };

  const handleCambiarEstadoDam = async (nuevoEstado) => {
    if (!(await confirmar({
      titulo: 'Cambiar estado de la DAM',
      mensaje: `¿Cambiar el estado de la DAM a: ${nuevoEstado}?`,
      textoAceptar: 'Cambiar estado',
    }))) return;
    try {
      await api.put(`/dams/${selectedId}`, { estado_dam: nuevoEstado });
      setFormData(prev => ({ ...prev, estado_dam: nuevoEstado }));
      cargarDams();
    } catch (err) {
      avisar(`Error al actualizar estado: ${mensajeDeError(err, 'Error desconocido')}`, 'error');
    }
  };

  const handleEliminarConfirm = async () => {
    const motivoLimpio = (modalEliminar.motivo || '').trim();
    if (motivoLimpio.length < 10) return avisar('Debe ingresar un motivo válido de al menos 10 caracteres.', 'advertencia');
    try {
      await api.delete(`/dams/${modalEliminar.id}`, { data: { motivo: motivoLimpio } });
      setModalEliminar({ open: false, id: null, motivo: '' });
      setSelectedId(null);
      setViewMode(null);
      setHasUnsavedChanges(false);
      setDamGastos(null);
      cargarDams();
      avisar('✅ Declaración DAM eliminada.', 'exito');
    } catch (error) {
      avisar(`Error al eliminar: ${mensajeDeError(error, 'Error desconocido')}`, 'error');
    }
  };

  const maestroActual = maestrosMap[formData.id_maestro];
  const esGarantizado = maestroActual?.tipo_valor === TIPO_VALOR.GARANTIZADO;

  const handleExportarExcel = async () => {
    setIsExportando(true);
    try {
      const params = {};
      if (debouncedSearch) params.search = debouncedSearch;
      if (canalFiltro) params.canal_control = canalFiltro;
      if (aforoFiltro !== '') params.aforo_realizado = aforoFiltro === 'REALIZADO';
      if (tipoValorFiltro) params.tipo_valor = tipoValorFiltro;

      await descargarExcel('/dams/exportar', params, 'Reporte_Dams.xlsx');
    } catch (error) {
      avisar(`Error al exportar reporte: ${mensajeDeError(error, 'Error desconocido')}`, 'error');
    } finally {
      setIsExportando(false);
    }
  };

  return (
    <main className="flex-1 flex overflow-hidden h-full">
      <BandejaDams
        dams={dams}
        maestrosMap={maestrosMap}
        selectedId={selectedId}
        viewMode={viewMode}
        totalRegistros={totalRegistros}
        isExportando={isExportando}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        canalFiltro={canalFiltro}
        setCanalFiltro={setCanalFiltro}
        aforoFiltro={aforoFiltro}
        setAforoFiltro={setAforoFiltro}
        tipoValorFiltro={tipoValorFiltro}
        setTipoValorFiltro={setTipoValorFiltro}
        mostrarFiltros={mostrarFiltros}
        setMostrarFiltros={setMostrarFiltros}
        hayFiltrosActivos={hayFiltrosActivos}
        limpiarFiltros={limpiarFiltros}
        page={page}
        setPage={setPage}
        limit={limit}
        setLimit={setLimit}
        totalPages={totalPages}
        onSelect={handleSelect}
        onNuevo={handleNuevo}
        onExportarExcel={handleExportarExcel}
      />

      {/* PANEL DERECHO: DETALLES (62%) */}
      <section className={`flex-1 flex-col h-full bg-slate-900 overflow-hidden ${!viewMode ? 'hidden lg:flex' : 'flex'}`}>
        {!viewMode ? (
          <div className="flex-1 flex items-center justify-center text-slate-600">
            <div className="text-center">
              <FileText size={40} className="mx-auto text-slate-600 mb-2" />
              <p className="mt-3 text-sm font-medium">Seleccione una declaración DAM de la bandeja o pulse "+ Nueva DAM".</p>
            </div>
          </div>
        ) : (
          <>
            <header className="p-4 border-b border-slate-800 bg-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <button onClick={async () => { if (!hasUnsavedChanges || await confirmar({ titulo: 'Cambios sin guardar', mensaje: '¿Descartar los cambios sin guardar?', textoAceptar: 'Descartar cambios', peligro: true })) { setViewMode(null); setHasUnsavedChanges(false); } }} className="lg:hidden p-1.5 bg-slate-700 text-slate-300 rounded hover:bg-slate-600">⬅</button>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-base font-bold font-mono text-white">
                      {viewMode === 'NUEVO' ? 'Nueva Declaración DAM' : `DAM ${formData.numero_de_dam}`}
                    </h1>
                    {hasUnsavedChanges && <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" title="Cambios sin guardar"></span>}
                  </div>
                  {viewMode === 'MODIFICAR' && (
                    <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                      ID DAM: #{selectedId} • Maestro: <span className="text-teal-400">{maestroActual?.numero_factura || formData.id_maestro}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {viewMode === 'MODIFICAR' && (
                  <>
                    <button onClick={() => irARegistrarGasto()} className="px-3 py-1.5 rounded bg-teal-600 hover:bg-teal-500 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-1.5">
                      <Banknote size={15} className="inline-block shrink-0" /> <span>+ Registrar Gasto</span>
                    </button>
                    <button onClick={() => setModalEliminar({ open: true, id: selectedId, motivo: '' })} className="px-2 py-1.5 rounded text-rose-400 hover:bg-rose-500/10 transition-colors" title="Eliminar DAM">
                      <Trash2 size={15} className="inline-block shrink-0" />
                    </button>
                  </>
                )}
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
                <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-2.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">Canal de Control</span>
                  <div className={`text-base font-bold font-mono uppercase ${formData.canal_control === CANAL_CONTROL.VERDE ? 'text-emerald-400' : formData.canal_control === CANAL_CONTROL.ROJO ? 'text-rose-400' : 'text-orange-400'}`}>
                    {formData.canal_control}
                  </div>
                </div>
                <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-2.5 col-span-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">Estado Legal de la DAM</span>
                  <div className="text-sm font-bold font-mono text-teal-300">
                    {formData.estado_dam || 'SIN NUMERAR'}
                  </div>
                </div>
                <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-2.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">Valor Provisional / Gtdo.</span>
                  <div className="text-base font-bold font-mono text-emerald-400">
                    ${formData.monto_valor_provisional_usd ? parseFloat(formData.monto_valor_provisional_usd).toFixed(2) : '0.00'}
                  </div>
                </div>
                <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-2.5">
                  <span className="text-[10px] font-bold text-slate-400 uppercase mb-1 block">Régimen Maestro</span>
                  <div className="text-base font-bold font-mono text-teal-300">
                    {maestroActual?.tipo_valor || TIPO_VALOR.DEFINITIVO}
                  </div>
                </div>
              </div>

              <form onSubmit={handleGuardar} className="space-y-4">
                <div className="bg-slate-800/30 border border-slate-700 rounded-lg p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-teal-400 border-b border-slate-700/80 pb-1.5 flex items-center gap-1.5">
                    <FileText size={15} className="inline-block shrink-0" /> <span>Datos Oficiales de la DAM</span>
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Maestro de Importación (Factura) *</label>
                      <select
                        required
                        value={formData.id_maestro}
                        onChange={e => handleFormChange('id_maestro', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-600 focus:border-teal-500 text-slate-200 text-xs rounded px-2.5 py-2 font-mono font-bold"
                      >
                        <option value="">-- Seleccionar Factura --</option>
                        {maestros.map(m => (
                          <option key={m.id_maestro} value={m.id_maestro}>
                            Factura: {m.numero_factura} ({m.tipo_valor})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">N° de DAM *</label>
                      <input
                        type="text"
                        required
                        value={formData.numero_de_dam}
                        onChange={e => handleFormChange('numero_de_dam', e.target.value)}
                        placeholder="Ej: 118-2026-10-123456"
                        className="w-full bg-slate-900 border border-slate-600 focus:border-teal-500 text-slate-100 font-mono text-xs rounded px-2.5 py-2 font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Serie</label>
                      <input
                        type="text"
                        value={formData.serie}
                        onChange={e => handleFormChange('serie', e.target.value)}
                        placeholder="001"
                        className="w-full bg-slate-900 border border-slate-600 focus:border-teal-500 text-slate-100 font-mono text-xs rounded px-2.5 py-2"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Canal de Control</label>
                      <select
                        value={formData.canal_control}
                        onChange={e => handleFormChange('canal_control', e.target.value)}
                        className="w-full bg-slate-900 border border-slate-600 focus:border-teal-500 text-slate-100 text-xs rounded px-2.5 py-2 font-bold"
                      >
                        <option value={CANAL_CONTROL.VERDE}>VERDE</option>
                        <option value={CANAL_CONTROL.NARANJA}>NARANJA</option>
                        <option value={CANAL_CONTROL.ROJO}>ROJO</option>
                      </select>
                    </div>

                    {esGarantizado && (
                      <div>
                        <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Monto Valor Garantizado (USD) *</label>
                        <InputNumero
                          step="0.01"
                          min="0"
                          required
                          value={formData.monto_valor_provisional_usd}
                          onChange={(e) => handleFormChange('monto_valor_provisional_usd', e.target.value)}
                          placeholder="0.00"
                          className="w-full bg-slate-900 border border-slate-600 focus:border-teal-500 text-emerald-400 font-mono text-xs rounded px-2.5 py-2 text-right font-bold"
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex justify-end pt-2 border-t border-slate-700">
                  <button type="submit" disabled={!hasUnsavedChanges || isGuardando} className="px-5 py-2 bg-teal-600 hover:bg-teal-500 text-white font-bold rounded text-xs transition-all disabled:opacity-50 disabled:bg-slate-700 shadow-md">
                    {isGuardando ? 'Procesando...' : (viewMode === 'NUEVO' ? 'Crear Declaración DAM' : 'Guardar Cambios')}
                  </button>
                </div>
              </form>

              {viewMode === 'MODIFICAR' && (
                <>
                  <AccionesAduanerasDam
                    estadoDam={formData.estado_dam}
                    tipoValorMaestro={maestroActual?.tipo_valor}
                    onCambiarEstado={handleCambiarEstadoDam}
                  />

                  <GastosDeLaDam
                    gastos={gastosVinculados}
                    cargando={isLoadingGastos}
                    onRegistrarGasto={irARegistrarGasto}
                    onPagarGasto={(idGasto) => navigate(`/app/pagos?gasto_id=${idGasto}`)}
                  />
                </>
              )}
            </div>
          </>
        )}
      </section>

      {modalEliminar.open && (
        <ModalEliminarDam
          motivo={modalEliminar.motivo}
          onChangeMotivo={(motivo) => setModalEliminar({ ...modalEliminar, motivo })}
          onCancelar={() => setModalEliminar({ open: false, id: null, motivo: '' })}
          onConfirmar={handleEliminarConfirm}
        />
      )}
    </main>
  );
};

export default Dams;
