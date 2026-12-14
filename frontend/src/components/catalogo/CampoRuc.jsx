/** Campo de RUC / Tax ID con botón de consulta SUNAT para contribuyentes nacionales. */
import { validarRuc } from '../../utils/validaciones';

const CLASE_ENTRADA = 'flex-1 text-xs bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-white font-mono focus:outline-none focus:border-teal-500';

export default function CampoRuc({ campo, valor, onCambio, consulta, esInternacional = false }) {
  // Para proveedores del exterior se acepta Tax ID alfanumérico (sin validar módulo 11 ni SUNAT).
  const error = !esInternacional && valor.length === 11 ? validarRuc(valor).error : null;

  const manejarCambio = (e) => {
    const crudo = e.target.value;
    onCambio(esInternacional ? crudo.toUpperCase() : crudo.replace(/\D/g, ''));
  };

  return (
    <div>
      <div className="flex gap-2">
        <input
          type="text"
          maxLength={esInternacional ? 30 : 11}
          value={valor}
          onChange={manejarCambio}
          placeholder={esInternacional ? 'Tax ID / Identificación fiscal exterior (opcional)' : campo.placeholder}
          aria-invalid={Boolean(error)}
          className={CLASE_ENTRADA}
        />
        {!esInternacional && (
          <button
            type="button"
            onClick={() => consulta.consultar(valor)}
            disabled={consulta.consultando || valor.length !== 11}
            className="px-3 py-2 bg-teal-600/20 hover:bg-teal-600/30 disabled:opacity-40 text-teal-300 border border-teal-500/30 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {consulta.consultando ? (
              <>
                <div className="w-3 h-3 border-2 border-teal-300 border-t-transparent rounded-full animate-spin" />
                <span>Consultando...</span>
              </>
            ) : (
              <>
                <span>🔍</span>
                <span>Validar SUNAT</span>
              </>
            )}
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-[11px] text-rose-400">{error}</p>}
    </div>
  );
}
