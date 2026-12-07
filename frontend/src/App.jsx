import { lazy } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { ThemeProvider } from './context/ThemeContext'
import ProveedorInteraccion from './components/ProveedorInteraccion'
import Login from './pages/Login'
import Setup from './pages/Setup'
import Layout from './components/Layout'
import LimiteDeErrores from './components/LimiteDeErrores'


// Cada pantalla se descarga solo al abrirla (el inicio de sesión carga más rápido)
const AdminPanel = lazy(() => import('./pages/AdminPanel'))
const Usuarios = lazy(() => import('./pages/Usuarios'))
const Proveedores = lazy(() => import('./pages/Proveedores'))
const Importadores = lazy(() => import('./pages/Importadores'))
const Agentes = lazy(() => import('./pages/Agentes'))
const Almacenes = lazy(() => import('./pages/Almacenes'))
const Bancos = lazy(() => import('./pages/Bancos'))
const Conceptos = lazy(() => import('./pages/Conceptos'))
const Comprobantes = lazy(() => import('./pages/Comprobantes'))
const Logistica = lazy(() => import('./pages/Logistica'))
const Dams = lazy(() => import('./pages/Dams'))
const Gastos = lazy(() => import('./pages/Gastos'))
const Pagos = lazy(() => import('./pages/Pagos'))
const Vouchers = lazy(() => import('./pages/Vouchers'))
const Auditoria = lazy(() => import('./pages/Auditoria'))
const Reportes = lazy(() => import('./pages/Reportes'))

function App() {
  return (
    <ThemeProvider>
      <ProveedorInteraccion>
      <BrowserRouter>
        <LimiteDeErrores>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/setup" element={<Setup />} />

          {/* Zona Corporativa */}
          <Route path="/app" element={<Layout />}>
            <Route index element={<Navigate to="logistica" replace />} />
            {/* Inteligencia y Reportes */}
            <Route path="reportes" element={<Reportes />} />

            {/* Operaciones */}
            <Route path="logistica" element={<Logistica />} />
            <Route path="dams" element={<Dams />} />

            {/* Catálogos */}
            <Route path="importadores" element={<Importadores />} />
            <Route path="proveedores" element={<Proveedores />} />
            <Route path="agentes" element={<Agentes />} />
            <Route path="almacenes" element={<Almacenes />} />

            <Route path="conceptos" element={<Conceptos />} />
            <Route path="comprobantes" element={<Comprobantes />} />
            <Route path="bancos" element={<Bancos />} />

            {/* Finanzas */}
            <Route path="vouchers" element={<Vouchers />} />
            <Route path="gastos" element={<Gastos />} />
            <Route path="pagos" element={<Pagos />} />
            <Route path="auditoria" element={<Auditoria />} />

            {/* Administración / Carga Masiva (SuperAdmin) */}
            <Route path="admin" element={<AdminPanel />} />
            <Route path="usuarios" element={<Usuarios />} />
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
        </LimiteDeErrores>
      </BrowserRouter>
      </ProveedorInteraccion>
    </ThemeProvider>
  )
}

export default App


