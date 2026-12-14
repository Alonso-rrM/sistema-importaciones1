/**
 * Selector de fecha personalizado del ERP (reemplaza el <input type="date"> nativo de Chrome):
 * - Acepta escritura directa (`dd/mm/aaaa` o `aaaa-mm-dd`) y selección visual en calendario moderno.
 * - Calendario en español con selector limpio de mes/año, atajos «Hoy» y «Limpiar», y soporte `min`/`max`.
 * - Renderizado en Portal (`document.body`, `z-[9999]`) con volteo automático para no recortarse en drawers ni modales.
 * - `Escape` cierra únicamente el calendario sin cerrar el modal o formulario padre.
 */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { fechaLocalISO, hoyLocalISO, isoAVisual, parsearTextoFecha } from '../utils/fechas';

const MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const DIAS_SEMANA = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const ANCHO_POPOVER = 276;
const ALTO_ESTIMADO_POPOVER = 324;

function enRango(iso, min, max) {
  if (!iso) return true;
  if (min && iso < min) return false;
  if (max && iso > max) return false;
  return true;
}

function mesInicialDesde(valorIso) {
  const iso = parsearTextoFecha(valorIso) || hoyLocalISO();
  const [anio, mes] = iso.split('-').map(Number);
  return { anio, mes: mes - 1 };
}

/** Construye las 42 celdas (6 semanas lunes→domingo) del calendario mensual. */
function construirCeldasMes(anio, mes) {
  const primerDia = new Date(anio, mes, 1);
  // 0 = lunes, ..., 6 = domingo
  const offsetLunes = (primerDia.getDay() + 6) % 7;
  const celdas = [];
  for (let i = 0; i < 42; i += 1) {
    const fecha = new Date(anio, mes, 1 - offsetLunes + i);
    celdas.push({
      iso: fechaLocalISO(fecha),
      dia: fecha.getDate(),
      delMes: fecha.getMonth() === mes,
    });
  }
  return celdas;
}

function calcularPosicion(elemento) {
  if (!elemento || typeof window === 'undefined') return { top: 80, left: 20 };
  const rect = elemento.getBoundingClientRect();
  const espacioAbajo = window.innerHeight - rect.bottom;
  const abrirArriba = espacioAbajo < ALTO_ESTIMADO_POPOVER && rect.top > ALTO_ESTIMADO_POPOVER;
  const top = abrirArriba
    ? Math.max(8, rect.top - ALTO_ESTIMADO_POPOVER - 6)
    : Math.min(window.innerHeight - ALTO_ESTIMADO_POPOVER - 8, rect.bottom + 6);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - ANCHO_POPOVER - 8));
  return { top, left };
}

export default function InputFecha({
  value = '',
  onChange,
  min,
  max,
  disabled = false,
  required = false,
  acento = 'teal',
  placeholder = 'dd/mm/aaaa',
  className = '',
  id,
  name,
  'aria-label': ariaLabel,
}) {
  const contenedorRef = useRef(null);
  const popoverRef = useRef(null);
  const [abierto, setAbierto] = useState(false);
  const [textoEditando, setTextoEditando] = useState(null);
  const [vista, setVista] = useState(() => mesInicialDesde(value));
  const [posicion, setPosicion] = useState({ top: 0, left: 0 });

  const esMorado = acento === 'morado';
  const hoy = hoyLocalISO();
  const valorMostrado = textoEditando !== null ? textoEditando : isoAVisual(value);

  const emitirCambio = (nuevoIso) => {
    onChange?.(nuevoIso);
  };

  const abrirCalendario = () => {
    if (disabled) return;
    setVista(mesInicialDesde(value));
    setPosicion(calcularPosicion(contenedorRef.current));
    setAbierto(true);
  };

  const cerrarCalendario = useEffectEvent(() => setAbierto(false));

  useEffect(() => {
    if (!abierto) return undefined;

    const alHacerClicFuera = (e) => {
      if (contenedorRef.current?.contains(e.target) || popoverRef.current?.contains(e.target)) return;
      cerrarCalendario();
    };
    const alPresionarTecla = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        cerrarCalendario();
      }
    };
    const alRedimensionarOScroll = (e) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) return;
      if (contenedorRef.current) setPosicion(calcularPosicion(contenedorRef.current));
    };

    document.addEventListener('mousedown', alHacerClicFuera);
    window.addEventListener('keydown', alPresionarTecla, true);
    window.addEventListener('resize', alRedimensionarOScroll);
    window.addEventListener('scroll', alRedimensionarOScroll, true);
    return () => {
      document.removeEventListener('mousedown', alHacerClicFuera);
      window.removeEventListener('keydown', alPresionarTecla, true);
      window.removeEventListener('resize', alRedimensionarOScroll);
      window.removeEventListener('scroll', alRedimensionarOScroll, true);
    };
  }, [abierto]);

  const manejarTexto = (e) => {
    const crudo = e.target.value;
    setTextoEditando(crudo);
    if (!crudo.trim()) {
      emitirCambio('');
      return;
    }
    const iso = parsearTextoFecha(crudo);
    if (iso && enRango(iso, min, max)) {
      emitirCambio(iso);
      setVista(mesInicialDesde(iso));
    }
  };

  const manejarBlur = () => {
    if (textoEditando !== null) {
      const iso = parsearTextoFecha(textoEditando);
      if (iso && enRango(iso, min, max)) {
        emitirCambio(iso);
      } else if (!textoEditando.trim()) {
        emitirCambio('');
      }
    }
    setTextoEditando(null);
  };

  const elegirDia = (iso) => {
    if (!enRango(iso, min, max)) return;
    emitirCambio(iso);
    setTextoEditando(null);
    setAbierto(false);
  };

  const cambiarMes = (delta) => {
    setVista((v) => {
      const d = new Date(v.anio, v.mes + delta, 1);
      return { anio: d.getFullYear(), mes: d.getMonth() };
    });
  };

  const anioBase = Number(hoy.slice(0, 4));
  const aniosDisponibles = [];
  for (let a = anioBase - 8; a <= anioBase + 3; a += 1) aniosDisponibles.push(a);
  if (!aniosDisponibles.includes(vista.anio)) aniosDisponibles.push(vista.anio);
  aniosDisponibles.sort((a, b) => a - b);

  const celdas = abierto ? construirCeldasMes(vista.anio, vista.mes) : [];
  const claseBordeFoco = esMorado ? 'focus:border-purple-500' : 'focus:border-teal-500';
  const claseDiaActivo = esMorado ? 'bg-purple-600 text-white font-bold shadow-sm' : 'bg-teal-600 text-white font-bold shadow-sm';
  const claseHoy = esMorado
    ? 'ring-1 ring-purple-500 text-purple-600 dark:text-purple-300 font-bold'
    : 'ring-1 ring-teal-500 text-teal-600 dark:text-teal-300 font-bold';

  return (
    <div ref={contenedorRef} className="relative w-full">
      <input
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        data-input-fecha="true"
        aria-label={ariaLabel}
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        value={valorMostrado}
        onChange={manejarTexto}
        onBlur={manejarBlur}
        onFocus={() => { if (!abierto && !disabled) abrirCalendario(); }}
        style={{ paddingRight: !required && !disabled && value ? '3.4rem' : '2.1rem' }}
        className={`w-full font-mono ${claseBordeFoco} ${className}`}
      />
      <div className="absolute inset-y-0 right-1.5 flex items-center gap-0.5">
        {!required && !disabled && value && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { emitirCambio(''); setTextoEditando(null); }}
            className="p-1 rounded text-slate-400 hover:text-rose-500 dark:hover:text-rose-400 cursor-pointer"
            aria-label="Limpiar fecha"
            title="Limpiar fecha"
          >
            <X size={12} />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => (abierto ? setAbierto(false) : abrirCalendario())}
          className={`p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-40 cursor-pointer ${
            abierto ? (esMorado ? 'text-purple-500' : 'text-teal-500') : ''
          }`}
          aria-label="Abrir calendario"
          title="Elegir fecha en calendario"
        >
          <Calendar size={14} />
        </button>
      </div>

      {abierto && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Selector de fecha"
          style={{ top: posicion.top, left: posicion.left, width: ANCHO_POPOVER }}
          className="erp-calendario-popover fixed z-[9999] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl p-3 select-none animate-fadeIn"
        >
          {/* CABECERA: NAVEGACIÓN + SELECTORES LIMPIOS DE MES Y AÑO */}
          <div className="flex items-center justify-between gap-1.5 mb-2.5">
            <button
              type="button"
              onClick={() => cambiarMes(-1)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              aria-label="Mes anterior"
            >
              <ChevronLeft size={15} />
            </button>

            <div className="flex items-center gap-1 flex-1 justify-center">
              <select
                aria-label="Mes"
                value={vista.mes}
                onChange={(e) => setVista((v) => ({ ...v, mes: Number(e.target.value) }))}
                className="text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 px-1.5 py-1 cursor-pointer focus:outline-none"
              >
                {MESES.map((nombre, idx) => (
                  <option key={nombre} value={idx}>{nombre}</option>
                ))}
              </select>

              <select
                aria-label="Año"
                value={vista.anio}
                onChange={(e) => setVista((v) => ({ ...v, anio: Number(e.target.value) }))}
                className="text-xs font-mono font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 px-1.5 py-1 cursor-pointer focus:outline-none"
              >
                {aniosDisponibles.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => cambiarMes(1)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              aria-label="Mes siguiente"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          {/* DÍAS DE LA SEMANA */}
          <div className="grid grid-cols-7 gap-0.5 mb-1 text-center">
            {DIAS_SEMANA.map((d) => (
              <span key={d} className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 py-1">
                {d}
              </span>
            ))}
          </div>

          {/* GRILLA DE DÍAS */}
          <div className="grid grid-cols-7 gap-0.5">
            {celdas.map((c) => {
              const seleccionado = value && value.slice(0, 10) === c.iso;
              const esHoy = c.iso === hoy;
              const bloqueado = !enRango(c.iso, min, max);
              return (
                <button
                  key={c.iso}
                  type="button"
                  disabled={bloqueado}
                  onClick={() => elegirDia(c.iso)}
                  className={`h-8 w-full rounded-lg text-xs transition-colors flex items-center justify-center ${
                    bloqueado
                      ? 'opacity-35 cursor-not-allowed'
                      : seleccionado
                        ? `${claseDiaActivo} cursor-pointer`
                        : esHoy
                          ? `${claseHoy} hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer`
                          : c.delMes
                            ? 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                            : 'text-slate-400 dark:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                  }`}
                >
                  {c.dia}
                </button>
              );
            })}
          </div>

          {/* PIE: ATAJOS HOY Y LIMPIAR */}
          <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px]">
            {enRango(hoy, min, max) ? (
              <button
                type="button"
                onClick={() => elegirDia(hoy)}
                className={`font-bold cursor-pointer ${
                  esMorado
                    ? 'text-purple-600 dark:text-purple-400 hover:underline'
                    : 'text-teal-600 dark:text-teal-400 hover:underline'
                }`}
              >
                Hoy ({isoAVisual(hoy)})
              </button>
            ) : <span />}
            {!required && value && (
              <button
                type="button"
                onClick={() => { emitirCambio(''); setTextoEditando(null); setAbierto(false); }}
                className="text-slate-500 hover:text-rose-500 font-semibold cursor-pointer"
              >
                Limpiar
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
