/** Metadatos y utilidades para el medio / forma de pago de un voucher. */
import { FORMA_PAGO_VOUCHER } from '../../constants';

export const OPCIONES_FORMA_PAGO = Object.freeze([
  {
    value: FORMA_PAGO_VOUCHER.TRANSFERENCIA,
    label: 'Transferencia bancaria',
    corto: 'Transferencia',
    badge: null,
  },
  {
    value: FORMA_PAGO_VOUCHER.VENTANILLA_EFECTIVO,
    label: 'Ventanilla (Efectivo)',
    corto: 'Efectivo',
    badge: 'EFECTIVO',
  },
  {
    value: FORMA_PAGO_VOUCHER.AGENTE_BANCARIO,
    label: 'Agente bancario',
    corto: 'Agente',
    badge: 'AGENTE',
  },
]);

const POR_VALOR = Object.fromEntries(OPCIONES_FORMA_PAGO.map((o) => [o.value, o]));

export function infoFormaPago(valor) {
  return POR_VALOR[valor] || POR_VALOR[FORMA_PAGO_VOUCHER.TRANSFERENCIA];
}

export function esPagoPresencial(valor) {
  return valor === FORMA_PAGO_VOUCHER.VENTANILLA_EFECTIVO || valor === FORMA_PAGO_VOUCHER.AGENTE_BANCARIO;
}

/** Genera una referencia única de ticket cuando el comprobante físico no trae N° de operación ni C.D.A. */
export function generarReferenciaTicket(formaPago, fechaISO = '') {
  const prefijo = formaPago === FORMA_PAGO_VOUCHER.AGENTE_BANCARIO ? 'AGTE' : 'EFEC';
  const ahora = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const fechaLimpia = /^\d{4}-\d{2}-\d{2}$/.test(fechaISO)
    ? fechaISO.replace(/-/g, '')
    : `${ahora.getFullYear()}${pad(ahora.getMonth() + 1)}${pad(ahora.getDate())}`;
  const hora = `${pad(ahora.getHours())}${pad(ahora.getMinutes())}${pad(ahora.getSeconds())}`;
  return `${prefijo}-${fechaLimpia}-${hora}`;
}

/** Etiqueta legible del voucher en los selectores de Pagos (muestra [Efectivo] o [Agente] si corresponde). */
export function etiquetaVoucherSelector(nombreBanco, voucher) {
  const info = infoFormaPago(voucher.forma_pago);
  const tag = info.badge ? ` [${info.corto}]` : '';
  const prefijoRef = esPagoPresencial(voucher.forma_pago) ? 'Ref' : 'Op';
  return `${nombreBanco || 'Banco'}${tag} · ${prefijoRef}: ${voucher.numero_operacion} (Saldo: ${voucher.moneda} ${parseFloat(voucher.saldo_disponible).toFixed(2)})`;
}
