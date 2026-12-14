/** Guardia de ruta RBAC: redirige a Logística si el rol del usuario no tiene permiso para el módulo. */
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/auth';

export default function RutaProtegida({ roles, children }) {
  const { usuario, idRol } = useAuth();
  if (!usuario) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(idRol)) return <Navigate to="/app/logistica" replace />;
  return children;
}
