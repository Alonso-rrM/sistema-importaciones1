/**
 * Input numérico blindado para montos y tipos de cambio:
 * - Desactiva el cambio accidental con la rueda del mouse (onWheel -> blur).
 * - Bloquea notación científica ('e', 'E'), '+' y '-' (salvo permitirNegativo=true).
 * - Conserva el valor como texto para enviarlo exacto al backend (regla 14).
 */
export default function InputNumero({
  permitirNegativo = false,
  onWheel,
  onKeyDown,
  min,
  ...props
}) {
  const handleWheel = (e) => {
    e.currentTarget.blur();
    onWheel?.(e);
  };

  const handleKeyDown = (e) => {
    const bloqueadas = permitirNegativo ? ['e', 'E', '+'] : ['e', 'E', '+', '-'];
    if (bloqueadas.includes(e.key)) {
      e.preventDefault();
      return;
    }
    onKeyDown?.(e);
  };

  return (
    <input
      type="number"
      inputMode="decimal"
      min={min ?? (permitirNegativo ? undefined : '0')}
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
      {...props}
    />
  );
}
