import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { ROL } from '../constants';
import { fechaLocalISO, parsearFechaUtc } from '../utils/fechas';
import { tcEsValido } from '../utils/moneda';
import InputNumero from '../components/InputNumero';
import ModalBase from '../components/ModalBase';
import SelectBuscable from '../components/SelectBuscable';
import RutaProtegida from '../components/RutaProtegida';
import { AuthProvider } from '../context/AuthContext';
import ProveedorInteraccion from '../components/ProveedorInteraccion';
import useConsulta from '../hooks/useConsulta';
import { useBancos } from '../hooks/useCatalogosCompartidos';
import { crearQueryClient } from '../services/queryClient';
import api from '../services/api';
import { guardarUsuario, limpiarSesionLocal } from '../utils/session';

describe('utils/fechas y utils/moneda', () => {
  it('fechaLocalISO usa componentes locales sin desplazar el día por UTC', () => {
    const fechaLocal = new Date(2026, 11, 13, 23, 30, 0); // 13 dic 2026 23:30 hora local
    expect(fechaLocalISO(fechaLocal)).toBe('2026-12-13');
  });

  it('parsearFechaUtc interpreta cadenas naive como UTC y respeta zonas explícitas', () => {
    const naive = parsearFechaUtc('2026-06-15T12:00:00');
    const conZ = parsearFechaUtc('2026-06-15T12:00:00Z');
    const conOffset = parsearFechaUtc('2026-06-15T07:00:00-05:00');
    expect(naive.getTime()).toBe(conZ.getTime());
    expect(conOffset.getTime()).toBe(conZ.getTime());
  });

  it('tcEsValido rechaza 0, negativos y texto vacío', () => {
    expect(tcEsValido('3.750')).toBe(true);
    expect(tcEsValido('0')).toBe(false);
    expect(tcEsValido('-3.5')).toBe(false);
    expect(tcEsValido('')).toBe(false);
  });
});

describe('InputNumero', () => {
  it('bloquea teclas e, E, +, - y quita el foco con la rueda del mouse', () => {
    render(<InputNumero aria-label="Monto" value="100" onChange={() => {}} />);
    const input = screen.getByLabelText('Monto');
    input.focus();
    expect(document.activeElement).toBe(input);

    for (const tecla of ['e', 'E', '+', '-']) {
      const evento = new KeyboardEvent('keydown', { key: tecla, cancelable: true, bubbles: true });
      input.dispatchEvent(evento);
      expect(evento.defaultPrevented).toBe(true);
    }

    fireEvent.wheel(input);
    expect(document.activeElement).not.toBe(input);
  });
});

describe('ModalBase (pila de Escape sin colisiones)', () => {
  it('al presionar Escape cierra únicamente el modal superior y deja el inferior intacto', () => {
    const cerrarInferior = vi.fn();
    const cerrarSuperior = vi.fn();

    render(
      <>
        <ModalBase abierto onCerrar={cerrarInferior}>
          <div>Modal Inferior</div>
        </ModalBase>
        <ModalBase abierto onCerrar={cerrarSuperior}>
          <div>Modal Superior</div>
        </ModalBase>
      </>,
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(cerrarSuperior).toHaveBeenCalledTimes(1);
    expect(cerrarInferior).not.toHaveBeenCalled();
  });

  it('no cierra el modal con Escape si existe un diálogo de confirmación [data-dialogo] encima', () => {
    const cerrar = vi.fn();
    render(
      <>
        <ModalBase abierto onCerrar={cerrar}>
          <div>Formulario</div>
        </ModalBase>
        <div data-dialogo="confirmar">¿Confirmar C.D.A.?</div>
      </>,
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(cerrar).not.toHaveBeenCalled();
  });
});

describe('SelectBuscable', () => {
  it('despliega opciones en portal y permite seleccionar una opción', () => {
    const onChange = vi.fn();
    const opciones = [
      { value: 1, label: 'BCP - Dólares' },
      { value: 2, label: 'BBVA - Soles' },
    ];
    render(
      <SelectBuscable
        inputId="select-banco"
        options={opciones}
        value={null}
        onChange={onChange}
        placeholder="Seleccione banco..."
      />,
    );

    const combobox = screen.getByRole('combobox');
    fireEvent.mouseDown(combobox);
    fireEvent.keyDown(combobox, { key: 'ArrowDown' });

    const opcion = screen.getByText('BBVA - Soles');
    fireEvent.click(opcion);
    expect(onChange).toHaveBeenCalledWith(opciones[1], expect.anything());
  });
});

describe('useConsulta (descarte de respuestas tardías y limpieza al pausar)', () => {
  function DemoConsulta({ consultar }) {
    const { datos, cargando } = useConsulta(consultar, { inicial: 'VACIO' });
    return (
      <div>
        <span data-testid="estado">{cargando ? 'CARGANDO' : 'LISTO'}</span>
        <span data-testid="datos">{datos}</span>
      </div>
    );
  }

  it('vuelve al valor inicial cuando la consulta pasa a null (sin datos fantasma)', async () => {
    const consulta = () => Promise.resolve('DATO_A');
    const { rerender } = render(<DemoConsulta consultar={consulta} />);

    await waitFor(() => expect(screen.getByTestId('datos')).toHaveTextContent('DATO_A'));

    rerender(<DemoConsulta consultar={null} />);
    expect(screen.getByTestId('datos')).toHaveTextContent('VACIO');
    expect(screen.getByTestId('estado')).toHaveTextContent('LISTO');
  });

  it('descarta la respuesta de una consulta anterior si llega después de la más reciente', async () => {
    let resolverPrimera;
    let resolverSegunda;
    const primera = () => new Promise((res) => { resolverPrimera = res; });
    const segunda = () => new Promise((res) => { resolverSegunda = res; });

    const { rerender } = render(<DemoConsulta consultar={primera} />);
    rerender(<DemoConsulta consultar={segunda} />);

    await act(async () => { resolverSegunda('DATO_NUEVO'); });
    expect(screen.getByTestId('datos')).toHaveTextContent('DATO_NUEVO');

    await act(async () => { resolverPrimera('DATO_VIEJO'); });
    expect(screen.getByTestId('datos')).toHaveTextContent('DATO_NUEVO');
  });
});

describe('RutaProtegida y AuthProvider', () => {
  beforeEach(() => {
    limpiarSesionLocal();
  });

  it('redirige a Logística si el rol no está autorizado para la ruta', () => {
    guardarUsuario({ id_usuario: 2, username: 'logistica', id_rol: ROL.OPERACIONES });
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/app/usuarios']}>
          <Routes>
            <Route path="/app/logistica" element={<div>Pantalla Logística</div>} />
            <Route
              path="/app/usuarios"
              element={(
                <RutaProtegida roles={[ROL.SUPERADMIN]}>
                  <div>Pantalla Usuarios</div>
                </RutaProtegida>
              )}
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(screen.getByText('Pantalla Logística')).toBeInTheDocument();
    expect(screen.queryByText('Pantalla Usuarios')).not.toBeInTheDocument();
  });

  it('permite ingresar cuando el rol coincide con la lista autorizada', () => {
    guardarUsuario({ id_usuario: 1, username: 'admin', id_rol: ROL.SUPERADMIN });
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/app/usuarios']}>
          <Routes>
            <Route path="/app/logistica" element={<div>Pantalla Logística</div>} />
            <Route
              path="/app/usuarios"
              element={(
                <RutaProtegida roles={[ROL.SUPERADMIN]}>
                  <div>Pantalla Usuarios</div>
                </RutaProtegida>
              )}
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(screen.getByText('Pantalla Usuarios')).toBeInTheDocument();
  });
});

describe('Caché compartido de catálogos (TanStack Query)', () => {
  function ConsumidorBancos({ etiqueta }) {
    const { datos } = useBancos();
    return <span data-testid={etiqueta}>{datos.map((b) => b.nombre).join(',')}</span>;
  }

  it('comparte la misma consulta entre dos componentes sin duplicar llamadas HTTP', async () => {
    const spyGet = vi.spyOn(api, 'get').mockResolvedValue({
      data: [{ id_banco: 1, nombre: 'BCP' }, { id_banco: 2, nombre: 'Interbank' }],
    });
    const clientePrueba = crearQueryClient();

    try {
      render(
        <QueryClientProvider client={clientePrueba}>
          <ProveedorInteraccion>
            <ConsumidorBancos etiqueta="panel-a" />
            <ConsumidorBancos etiqueta="panel-b" />
          </ProveedorInteraccion>
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('panel-a')).toHaveTextContent('BCP,Interbank');
        expect(screen.getByTestId('panel-b')).toHaveTextContent('BCP,Interbank');
      });
      expect(spyGet).toHaveBeenCalledTimes(1);
    } finally {
      spyGet.mockRestore();
      clientePrueba.clear();
    }
  });
});
