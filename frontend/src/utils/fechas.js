/**
 * Utilidades de fechas y zonas horarias (única fuente de verdad en el frontend).
 * Evita el clásico bug de `new Date().toISOString().split('T')[0]` en Perú (UTC-5),
 * donde entre 19:00 y 23:59 hora local se genera la fecha de MAÑANA.
 */

/** Convierte un objeto Date a 'YYYY-MM-DD' usando el calendario LOCAL del navegador. */
export function fechaLocalISO(fecha = new Date()) {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Fecha de hoy en formato 'YYYY-MM-DD' según la hora local del equipo (nunca UTC). */
export function hoyLocalISO() {
  return fechaLocalISO(new Date());
}

/**
 * Parsea un timestamp ISO proveniente del backend (que guarda UTC sin sufijo 'Z')
 * respetando offsets si ya los trae (`Z`, `+00:00`, `-05:00`). Devuelve `Date | null`.
 */
export function parsearFechaUtc(valor) {
  if (!valor) return null;
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor;
  const texto = String(valor).trim();
  if (!texto) return null;
  // Fecha pura YYYY-MM-DD: interpretar como fecha local sin corrimiento de huso
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    const [y, m, d] = texto.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const tieneZona = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(texto);
  const fecha = new Date(tieneZona ? texto : `${texto}Z`);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

/** Formatea una fecha/hora UTC del backend a hora local peruana (`dd/mm/yyyy HH:mm`). */
export function formatearFechaHoraLocal(valor) {
  const fecha = parsearFechaUtc(valor);
  if (!fecha) return '-';
  return fecha.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Formatea una fecha (o timestamp UTC) a fecha local peruana (`dd/mm/yyyy`). */
export function formatearFechaLocal(valor) {
  const fecha = parsearFechaUtc(valor);
  if (!fecha) return '-';
  return fecha.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}
