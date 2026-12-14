import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClientProvider } from '@tanstack/react-query'
import queryClient from './services/queryClient'
import { ThemeProvider } from './context/ThemeContext'
import { AuthProvider } from './context/AuthContext'
import ProveedorInteraccion from './components/ProveedorInteraccion'
import Login from './pages/Login'
import Setup from './pages/Setup'
import Layout from './components/Layout'
import LimiteDeErrores from './components/LimiteDeErrores'
import RutaProtegida from './components/RutaProtegida'
import { ROL } from './constants'
import { AdminPanel, Usuarios, Proveedores, Importadores, Agentes, Almacenes, Bancos, Conceptos, Comprobantes, Logistica, Dams, Gastos, Pagos, Vouchers, Auditoria, Reportes } from './pantallas'

const ROLES_AUDITORIA = [ROL.SUPERADMIN, ROL.AUDITOR]
const ROLES_ADMIN = [ROL.SUPERADMIN]

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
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
                  <Route path="auditoria" element={<RutaProtegida roles={ROLES_AUDITORIA}><Auditoria /></RutaProtegida>} />

                  {/* Administración / Carga Masiva (SuperAdmin) */}
                  <Route path="admin" element={<RutaProtegida roles={ROLES_ADMIN}><AdminPanel /></RutaProtegida>} />
                  <Route path="usuarios" element={<RutaProtegida roles={ROLES_ADMIN}><Usuarios /></RutaProtegida>} />
                </Route>

                <Route path="*" element={<Navigate to="/login" replace />} />
              </Routes>
            </LimiteDeErrores>
          </BrowserRouter>
        </ProveedorInteraccion>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

export default App


