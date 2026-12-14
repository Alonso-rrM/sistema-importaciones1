/**
 * Desplegable buscable unificado sobre `react-select` v5 en modo `unstyled` con clases Tailwind nativas.
 * - Renderiza el menú en un portal (`document.body`, `zIndex: 9999`) con `menuPlacement="auto"`:
 *   nunca se recorta dentro de drawers, modales o paneles con `overflow-y-auto`.
 * - Soporta modo claro y modo oscuro reales sin parches `!important`, conservando foco de teclado
 *   (`↑`/`↓`) y resaltado de opción seleccionada.
 */
import Select from 'react-select';

const ACENTO = {
  teal: {
    bordeFoco: 'border-teal-500 ring-1 ring-teal-500',
    opcionSel: 'bg-teal-600 text-white font-semibold',
    opcionFoco: 'bg-teal-50 text-teal-900 dark:bg-slate-800 dark:text-teal-200',
  },
  morado: {
    bordeFoco: 'border-purple-500 ring-1 ring-purple-500',
    opcionSel: 'bg-purple-600 text-white font-semibold',
    opcionFoco: 'bg-purple-50 text-purple-900 dark:bg-slate-700 dark:text-purple-200',
  },
};

const ESTILOS_PORTAL = {
  menuPortal: (base) => ({ ...base, zIndex: 9999 }),
  input: (base) => ({ ...base, 'input:focus': { boxShadow: 'none' } }),
};

export default function SelectBuscable({
  acento = 'teal',
  menuPortalTarget,
  styles,
  classNames,
  ...props
}) {
  const paleta = ACENTO[acento] || ACENTO.teal;
  const portal = menuPortalTarget !== undefined
    ? menuPortalTarget
    : (typeof document !== 'undefined' ? document.body : null);

  return (
    <Select
      unstyled
      classNamePrefix="rs"
      menuPortalTarget={portal}
      menuPosition="fixed"
      menuPlacement="auto"
      styles={{ ...ESTILOS_PORTAL, ...styles }}
      classNames={{
        control: ({ isFocused, isDisabled }) =>
          `min-h-[38px] px-2.5 py-1 rounded-lg border text-xs transition-colors flex items-center justify-between gap-1 ${
            isDisabled
              ? 'bg-slate-100 border-slate-200 text-slate-400 dark:bg-slate-950/60 dark:border-slate-800 dark:text-slate-500 cursor-not-allowed'
              : `bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100 cursor-pointer ${
                  isFocused
                    ? paleta.bordeFoco
                    : 'border-slate-300 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500'
                }`
          }`,
        valueContainer: () => 'gap-1 flex-1 min-w-0',
        singleValue: () => 'text-xs text-slate-900 dark:text-slate-100 truncate',
        placeholder: () => 'text-xs text-slate-400 dark:text-slate-500 truncate',
        input: () => 'text-xs text-slate-900 dark:text-slate-100 [&_input]:!border-0 [&_input]:!ring-0 [&_input]:!shadow-none [&_input]:!bg-transparent [&_input]:!p-0',
        indicatorsContainer: () => 'flex items-center gap-1 text-slate-400 dark:text-slate-400',
        clearIndicator: () => 'p-0.5 rounded hover:text-rose-500 cursor-pointer',
        dropdownIndicator: () => 'p-0.5 rounded hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer',
        indicatorSeparator: () => 'bg-slate-200 dark:bg-slate-700 my-1 w-px',
        menu: () => 'mt-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl overflow-hidden',
        menuList: () => 'py-1 max-h-60 overflow-y-auto',
        group: () => 'py-1',
        groupHeading: () => 'px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400 bg-slate-50 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800',
        option: ({ isSelected, isFocused, isDisabled }) =>
          `px-3 py-2 text-xs transition-colors ${
            isDisabled
              ? 'text-slate-400 dark:text-slate-600 cursor-not-allowed'
              : isSelected
                ? `${paleta.opcionSel} cursor-pointer`
                : isFocused
                  ? `${paleta.opcionFoco} cursor-pointer`
                  : 'text-slate-700 dark:text-slate-200 cursor-pointer'
          }`,
        noOptionsMessage: () => 'px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400 text-center',
        loadingMessage: () => 'px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400 text-center',
        ...classNames,
      }}
      {...props}
    />
  );
}
