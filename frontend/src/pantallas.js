// Pantallas que se descargan al abrirlas (el inicio de sesión carga rápido). Después de entrar, el resto se
// descarga en segundo plano (`precargarPantallas`), así al navegar entre pantallas ya están listas y no aparece "Cargando...".
import { lazy } from 'react'

const cargarAdminPanel = () => import('./pages/AdminPanel')
export const AdminPanel = lazy(cargarAdminPanel)
const cargarUsuarios = () => import('./pages/Usuarios')
export const Usuarios = lazy(cargarUsuarios)
const cargarProveedores = () => import('./pages/Proveedores')
export const Proveedores = lazy(cargarProveedores)
const cargarImportadores = () => import('./pages/Importadores')
export const Importadores = lazy(cargarImportadores)
const cargarAgentes = () => import('./pages/Agentes')
export const Agentes = lazy(cargarAgentes)
const cargarAlmacenes = () => import('./pages/Almacenes')
export const Almacenes = lazy(cargarAlmacenes)
const cargarBancos = () => import('./pages/Bancos')
export const Bancos = lazy(cargarBancos)
const cargarConceptos = () => import('./pages/Conceptos')
export const Conceptos = lazy(cargarConceptos)
const cargarComprobantes = () => import('./pages/Comprobantes')
export const Comprobantes = lazy(cargarComprobantes)
const cargarLogistica = () => import('./pages/Logistica')
export const Logistica = lazy(cargarLogistica)
const cargarDams = () => import('./pages/Dams')
export const Dams = lazy(cargarDams)
const cargarGastos = () => import('./pages/Gastos')
export const Gastos = lazy(cargarGastos)
const cargarPagos = () => import('./pages/Pagos')
export const Pagos = lazy(cargarPagos)
const cargarVouchers = () => import('./pages/Vouchers')
export const Vouchers = lazy(cargarVouchers)
const cargarAuditoria = () => import('./pages/Auditoria')
export const Auditoria = lazy(cargarAuditoria)
const cargarReportes = () => import('./pages/Reportes')
export const Reportes = lazy(cargarReportes)

let precargadas = false

/** Descarga todas las pantallas en segundo plano, cuando el navegador está desocupado. Se llama una sola vez. */
export function precargarPantallas() {
  if (precargadas) return
  precargadas = true
  const descargar = () => [cargarAdminPanel, cargarUsuarios, cargarProveedores, cargarImportadores, cargarAgentes, cargarAlmacenes, cargarBancos, cargarConceptos, cargarComprobantes, cargarLogistica, cargarDams, cargarGastos, cargarPagos, cargarVouchers, cargarAuditoria, cargarReportes].forEach((cargar) => cargar().catch(() => { precargadas = false }))
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(descargar, { timeout: 3000 })
  else setTimeout(descargar, 500)
}
