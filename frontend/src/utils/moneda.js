/**
 * Utilidades exactas de conversión y aritmética monetaria en el navegador (sin errores de coma flotante).
 * Replican la regla única del backend (`domain/finanzas.py` y `services/pagos.py`): redondeo simétrico
 * SUNAT (`ROUND_HALF_UP`) a 2 decimales para montos y soporte de tipos de cambio de 3 decimales (hasta 4).
 */
import { MONEDA } from '../constants/index.js';

/** Convierte un texto decimal no negativo a entero escalado por 10^decimales (ROUND_HALF_UP), o null si es inválido. */
function aEnteroEscalado(valor, decimales) {
  const texto = String(valor ?? '').trim();
  if (!/^\d+(\.\d+)?$/.test(texto)) return null;
  const [enteros, frac = ''] = texto.split('.');
  const rellenada = frac.padEnd(decimales + 1, '0');
  let base = BigInt(enteros + rellenada.slice(0, decimales));
  if (Number(rellenada[decimales]) >= 5) base += 1n;
  return base;
}

/** Formatea una cantidad entera de centavos (BigInt, puede ser negativa) como texto con 2 decimales ("43691.98"). */
function formatearCentavos(centavos) {
  const negativo = centavos < 0n;
  const abs = negativo ? -centavos : centavos;
  const s = abs.toString().padStart(3, '0');
  return `${negativo ? '-' : ''}${s.slice(0, -2)}.${s.slice(-2)}`;
}

/** División entera no negativa con redondeo simétrico ROUND_HALF_UP. */
function dividirHalfUp(numerador, denominador) {
  return (2n * numerador + denominador) / (2n * denominador);
}

/**
 * Convierte un monto entre USD y PEN con redondeo ROUND_HALF_UP a 2 decimales, idéntico al servidor.
 * Devuelve texto con 2 decimales (ej. convertirMonedaExacta('12566.00', 'USD', 'PEN', '3.477') -> '43691.98').
 */
export function convertirMonedaExacta(monto, de, a, tc) {
  const centavos = aEnteroEscalado(monto, 2);
  if (centavos === null) return '0.00';
  if (de === a) return formatearCentavos(centavos);
  const tcDiezmilesimas = aEnteroEscalado(tc, 4);
  if (!tcDiezmilesimas || tcDiezmilesimas <= 0n) return formatearCentavos(centavos);
  if (de === MONEDA.USD && a === MONEDA.PEN) {
    return formatearCentavos(dividirHalfUp(centavos * tcDiezmilesimas, 10000n));
  }
  if (de === MONEDA.PEN && a === MONEDA.USD) {
    return formatearCentavos(dividirHalfUp(centavos * 10000n, tcDiezmilesimas));
  }
  return formatearCentavos(centavos);
}

/** Resta exacta de dos montos con 2 decimales (minuendo - sustraendo), sin deriva binaria. */
export function restarMontosExactos(minuendo, sustraendo) {
  const a = aEnteroEscalado(minuendo, 2) ?? 0n;
  const b = aEnteroEscalado(sustraendo, 2) ?? 0n;
  return formatearCentavos(a - b);
}

/** Suma exacta de una lista de montos con 2 decimales, sin deriva binaria. */
export function sumarMontosExactos(montos) {
  let total = 0n;
  for (const m of montos) {
    total += aEnteroEscalado(m, 2) ?? 0n;
  }
  return formatearCentavos(total);
}

/** True si el texto representa un tipo de cambio positivo válido (hasta 4 decimales). */
export function tcEsValido(tc) {
  const texto = String(tc ?? '').trim();
  if (!/^\d{1,2}(\.\d{1,4})?$/.test(texto)) return false;
  const escalado = aEnteroEscalado(texto, 4);
  return escalado !== null && escalado > 0n;
}
