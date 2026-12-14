/**
 * Proveedor de sesión de interfaz: mantiene `usuario` e `idRol` reactivos en React
 * y los sincroniza con `utils/session.js` para cualquier módulo fuera de React.
 */
import { useCallback, useMemo, useState } from 'react';
import { AuthContext } from './auth';
import { guardarUsuario, limpiarSesionLocal, obtenerUsuario } from '../utils/session';

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(() => obtenerUsuario());

  const actualizarUsuario = useCallback((nuevoUsuario) => {
    if (nuevoUsuario) {
      guardarUsuario(nuevoUsuario);
      setUsuario({
        id_usuario: nuevoUsuario.id_usuario,
        username: nuevoUsuario.username,
        id_rol: nuevoUsuario.id_rol,
      });
    } else {
      limpiarSesionLocal();
      setUsuario(null);
    }
  }, []);

  const limpiarUsuario = useCallback(() => {
    limpiarSesionLocal();
    setUsuario(null);
  }, []);

  const valor = useMemo(
    () => ({
      usuario,
      idRol: usuario?.id_rol ?? null,
      actualizarUsuario,
      limpiarUsuario,
    }),
    [usuario, actualizarUsuario, limpiarUsuario],
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}
