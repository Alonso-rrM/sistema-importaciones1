import { useEffect, useState } from 'react';

/** Aviso mientras se descarga una pantalla. Aparece solo si tarda más de 300 ms: una carga rápida no parpadea. */
export default function EsperaDePantalla() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const temporizador = setTimeout(() => setVisible(true), 300);
    return () => clearTimeout(temporizador);
  }, []);
  return visible ? <p className="p-8 text-sm text-slate-400">Cargando...</p> : null;
}
