import { Filter, Layers, Search, X } from 'lucide-react';
import Paginador from '../../components/Paginador';
import { ESTADO_PAGO, MONEDA } from '../../constants';

export const FILTRO_PENDIENTES = `${ESTADO_PAGO.PENDIENTE},${ESTADO_PAGO.PARCIAL}`;

/**
 * Bandeja de obligaciones (gastos) por pagar:
 * - Búsqueda por contenedor físico, factura, DAM, documento, concepto, proveedor o importador.
 * - Filtros rápidos por Importador y Proveedor (ideal cuando llega una liquidación agrupada).
 * - Canasta persistente de Pago por Lote: mantiene visibles los gastos ya marcados al cambiar de contenedor.
 */
export default function BandejaObligaciones({
  gastos, cargando, seleccionado, onSeleccionar,
  busqueda, setBusqueda, filtro, setFiltro,
  importadores = [], importadorFiltro = '', setImportadorFiltro,
  proveedores = [], proveedorFiltro = '', setProveedorFiltro,
  pagina, setPagina, limite, setLimite, totalPaginas, totalRegistros,
  loteIds, loteGastos = [], onToggleLote, onQuitarDeLote, onLimpiarLote, permitirLote,
}) {
  const idImportadorLote = loteGastos[0]?.id_importador ?? null;
  const nombreImportadorLote = loteGastos[0]?.importador_nombre || '';
  const contenedoresEnLote = new Set(
    loteGastos.map((g) => g.id_maestro ?? g.maestro_factura ?? g.id_gasto),
  ).size;
  const hayFiltrosExtra = Boolean(importadorFiltro || proveedorFiltro);

  return (
    <section className="lg:col-span-5 flex flex-col bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl min-h-0">

      {/* BARRA DE BÚSQUEDA Y FILTROS RÁPIDOS */}
      <div className="p-3.5 border-b border-slate-800 bg-slate-900/60 space-y-2.5 shrink-0">
        <div className="relative">
          <input
            type="text"
            value={busqueda}
            onChange={(e) => { setBusqueda(e.target.value); setPagina(1); }}
            placeholder="Buscar contenedor, factura, DAM, doc., proveedor..."
            className="w-full pl-9 pr-7 py-2 text-xs bg-slate-950 border border-slate-700 rounded-lg text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-purple-500 focus:border-purple-500 transition-all"
          />
          <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 text-xs">
            <Search size={14} className="inline-block shrink-0" />
          </span>
          {busqueda && (
            <button
              type="button"
              onClick={() => { setBusqueda(''); setPagina(1); }}
              className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 hover:text-white text-xs cursor-pointer"
              aria-label="Limpiar búsqueda"
            >
              ✕
            </button>
          )}
        </div>

        {/* FILTROS POR ESTADO DE PAGO */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => { setFiltro(FILTRO_PENDIENTES); setPagina(1); }}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${filtro === FILTRO_PENDIENTES
                ? 'bg-purple-600 text-white shadow'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Pendientes{filtro === FILTRO_PENDIENTES ? ` (${totalRegistros})` : ''}
            </button>
            <button
              type="button"
              onClick={() => { setFiltro(''); setPagina(1); }}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${filtro === ''
                ? 'bg-purple-600 text-white shadow'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Todos{filtro === '' ? ` (${totalRegistros})` : ''}
            </button>
            <button
              type="button"
              onClick={() => { setFiltro(ESTADO_PAGO.PAGADO); setPagina(1); }}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${filtro === ESTADO_PAGO.PAGADO
                ? 'bg-purple-600 text-white shadow'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              Liquidados{filtro === ESTADO_PAGO.PAGADO ? ` (${totalRegistros})` : ''}
            </button>
          </div>
          {hayFiltrosExtra && (
            <button
              type="button"
              onClick={() => {
                setImportadorFiltro?.('');
                setProveedorFiltro?.('');
                setPagina(1);
              }}
              className="text-[10px] text-rose-400 hover:text-rose-300 font-semibold cursor-pointer"
            >
              ✕ Limpiar filtros
            </button>
          )}
        </div>

        {/* FILTROS RÁPIDOS POR IMPORTADOR Y PROVEEDOR */}
        {setImportadorFiltro && setProveedorFiltro && (
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={importadorFiltro}
              onChange={(e) => { setImportadorFiltro(e.target.value); setPagina(1); }}
              aria-label="Filtrar por importador"
              className="w-full py-1 px-2 text-[11px] bg-slate-950 border border-slate-700 rounded-md text-slate-300 focus:outline-none focus:border-purple-500 truncate"
            >
              <option value="">Todos los Importadores</option>
              {importadores.map((imp) => (
                <option key={imp.id_importador} value={imp.id_importador}>{imp.nombre}</option>
              ))}
            </select>

            <select
              value={proveedorFiltro}
              onChange={(e) => { setProveedorFiltro(e.target.value); setPagina(1); }}
              aria-label="Filtrar por proveedor"
              className="w-full py-1 px-2 text-[11px] bg-slate-950 border border-slate-700 rounded-md text-slate-300 focus:outline-none focus:border-purple-500 truncate"
            >
              <option value="">Todos los Proveedores</option>
              {proveedores.map((p) => (
                <option key={p.id_proveedor} value={p.id_proveedor}>{p.nombre}</option>
              ))}
            </select>
          </div>
        )}

        {/* CANASTA PERSISTENTE DE PAGO POR LOTE (visible incluso al buscar otros contenedores) */}
        {permitirLote && loteGastos.length > 0 && (
          <div className="p-2.5 rounded-lg bg-purple-500/15 border border-purple-500/35 space-y-2" data-canasta-lote>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-1.5 font-bold text-purple-200 min-w-0">
                <Layers size={13} className="text-purple-400 shrink-0" />
                <span className="truncate">
                  Canasta: {loteGastos.length} {loteGastos.length === 1 ? 'gasto' : 'gastos'} · {contenedoresEnLote} {contenedoresEnLote === 1 ? 'contenedor' : 'contenedores'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {setImportadorFiltro && idImportadorLote && String(importadorFiltro) !== String(idImportadorLote) && (
                  <button
                    type="button"
                    onClick={() => { setImportadorFiltro(String(idImportadorLote)); setPagina(1); }}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-600/30 hover:bg-purple-600/45 text-purple-200 border border-purple-500/40 text-[10px] font-semibold cursor-pointer"
                    title={`Filtrar la bandeja solo para ${nombreImportadorLote}`}
                  >
                    <Filter size={10} />
                    <span>Solo importador</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLimpiarLote}
                  className="underline font-semibold text-purple-300 hover:text-white text-[11px] cursor-pointer"
                >
                  Vaciar
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto pr-0.5">
              {loteGastos.map((item) => {
                const sim = item.moneda === MONEDA.PEN ? 'S/' : '$';
                const monto = parseFloat(item.saldo_pendiente ?? item.monto_original ?? 0).toFixed(2);
                return (
                  <span
                    key={item.id_gasto}
                    className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-slate-900 border border-purple-500/40 text-[10px] text-slate-200 max-w-full"
                    title={`${item.maestro_factura || 'S/F'} · ${item.concepto_nombre || 'Gasto'} · ${item.proveedor_nombre || ''}`}
                  >
                    <span className="font-mono font-bold text-purple-300 shrink-0">{item.maestro_factura || `#${item.id_gasto}`}</span>
                    <span className="truncate max-w-[110px]">{item.concepto_nombre || 'Gasto'}</span>
                    <span className="font-mono text-emerald-400 shrink-0">{sim}{monto}</span>
                    {onQuitarDeLote && (
                      <button
                        type="button"
                        onClick={() => onQuitarDeLote(item.id_gasto)}
                        className="p-0.5 rounded-full text-slate-400 hover:text-rose-400 cursor-pointer"
                        aria-label={`Quitar gasto #${item.id_gasto} de la canasta`}
                      >
                        <X size={10} />
                      </button>
                    )}
                  </span>
                );
              })}
            </div>

            <p className="text-[10px] text-purple-200/80 leading-snug">
              Cambia el buscador o proveedor para sumar gastos de otros contenedores de <strong>{nombreImportadorLote}</strong> sin perder esta selección.
            </p>
          </div>
        )}
      </div>

      {/* LISTA DE OBLIGACIONES */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80 p-2 space-y-1 min-h-0">
        {cargando && gastos.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
            <div className="w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
            <span>Cargando obligaciones financieras...</span>
          </div>
        ) : gastos.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            No se encontraron obligaciones financieras con los criterios seleccionados.
          </div>
        ) : (
          gastos.map((g) => {
            const isSelected = seleccionado?.id_gasto === g.id_gasto;
            const enLote = Boolean(loteIds?.has(g.id_gasto));
            const puedeIrEnLote = permitirLote && g.estado_pago !== ESTADO_PAGO.PAGADO;
            const otroImportador = Boolean(idImportadorLote && g.id_importador !== idImportadorLote);
            const saldoNum = parseFloat(g.saldo_pendiente ?? g.monto_original);
            const originalNum = parseFloat(g.monto_original);
            const simboloMoneda = g.moneda === MONEDA.PEN ? 'S/' : '$';

            return (
              <div
                key={g.id_gasto}
                onClick={() => onSeleccionar(g)}
                className={`p-3 rounded-lg cursor-pointer transition-all border ${enLote
                  ? 'bg-purple-950/40 border-purple-500/60 shadow-sm'
                  : isSelected
                    ? 'row-selected'
                    : 'bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/70 border-slate-200 dark:border-slate-800/80'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {puedeIrEnLote && (
                      <input
                        type="checkbox"
                        checked={enLote}
                        disabled={otroImportador}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => onToggleLote(g)}
                        aria-label={`Seleccionar gasto #${g.id_gasto} para pago por lote`}
                        title={otroImportador
                          ? `Pertenece a otro importador (el lote actual es de ${nombreImportadorLote})`
                          : 'Agregar a la canasta de pago por lote (puede mezclar varios contenedores del mismo importador)'}
                        className="w-4 h-4 rounded border-slate-400 dark:border-slate-600 bg-white dark:bg-slate-950 text-purple-600 checked:bg-purple-600 checked:border-purple-600 focus:ring-purple-500 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      />
                    )}
                    <span className="font-mono font-bold text-xs text-purple-400">#{g.id_gasto}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${g.estado_pago === ESTADO_PAGO.PENDIENTE
                      ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                      : g.estado_pago === ESTADO_PAGO.PARCIAL
                        ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                        : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    }`}>
                      {g.estado_pago}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                      {g.moneda}
                    </span>
                  </div>

                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block">Saldo Restante</span>
                    <span className="font-mono font-bold text-xs text-rose-400 tabular-nums">
                      {simboloMoneda} {saldoNum.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="mt-2 text-xs">
                  <div className="font-semibold text-slate-200 truncate">
                    {g.concepto_nombre || 'Gasto General'}
                  </div>
                  {g.observaciones && (
                    <div className="text-[11px] text-amber-400/90 italic truncate mt-0.5" title={g.observaciones}>
                      💬 {g.observaciones}
                    </div>
                  )}
                  <div className="text-[11px] text-slate-400 truncate flex items-center gap-1.5 mt-0.5">
                    <span>🏢</span>
                    <span className="truncate">{g.proveedor_nombre || 'Proveedor Sin Especificar'}</span>
                  </div>
                </div>

                <div className="mt-2 pt-2 border-t border-slate-800/60 flex items-center justify-between text-[11px] text-slate-400">
                  <div className="flex items-center gap-2 truncate">
                    <span className="bg-slate-800 px-1.5 py-0.5 rounded font-mono text-[10px] text-slate-300">
                      DAM: {g.dam_numero || 'N/A'}
                    </span>
                    <span className="truncate text-slate-500 font-mono text-[10px]">
                      F: {g.maestro_factura || 'N/A'}
                    </span>
                    {g.numero_documento && (
                      <span className="truncate text-slate-400 font-mono text-[10px]" title={g.tipo_doc_nombre || 'Documento'}>
                        Doc: {g.numero_documento}
                      </span>
                    )}
                  </div>
                  <div className="text-right text-[10px] font-mono text-slate-400">
                    Deuda: {simboloMoneda} {originalNum.toFixed(2)}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* PAGINADOR DE LA BANDEJA */}
      <div className="p-2 border-t border-slate-800 bg-slate-900/90 shrink-0">
        <Paginador
          page={pagina}
          totalPages={totalPaginas}
          setPage={setPagina}
          limit={limite}
          setLimit={setLimite}
          totalRegistros={totalRegistros}
        />
      </div>
    </section>
  );
}
