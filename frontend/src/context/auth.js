import { createContext, useContext } from 'react';

export const AuthContext = createContext(null);

/** Estado reactivo del usuario autenticado (nombre y rol sincronizados con /me). */
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
};
