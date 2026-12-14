import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { ESTADO_PAGO, MONEDA, ROL } from '../constants';
import { fechaLocalISO, isoAVisual, parsearFechaUtc, parsearTextoFecha } from '../utils/fechas';
import { tcEsValido } from '../utils/moneda';
import InputNumero from '../components/InputNumero';
import InputFecha from '../components/InputFecha';
import ModalBase from '../components/ModalBase';
import SelectBuscable from '../components/SelectBuscable';
import RutaProtegida from '../components/RutaProtegida';
import { AuthProvider } from '../context/AuthContext';
import ProveedorInteraccion from '../components/ProveedorInteraccion';
import BandejaObligaciones from '../pages/pagos/BandejaObligaciones';
import PanelPagoLote from '../pages/pagos/PanelPagoLote';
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

  it('ignora CanceledError cuando recargar es abortado por una nueva recarga o desmontaje', async () => {
    let recargarFn;
    let contador = 0;
    const consulta = (signal) => new Promise((res, rej) => {
      contador += 1;
      const actual = contador;
      if (actual === 1) {
        res('INICIAL');
        return;
      }
      signal.addEventListener('abort', () => {
        const err = new Error('canceled');
        err.name = 'CanceledError';
        err.code = 'ERR_CANCELED';
        rej(err);
      });
    });

    function DemoRecargar() {
      const { datos, recargar } = useConsulta(consulta, { inicial: 'VACIO' });
      recargarFn = recargar;
      return <span data-testid="datos">{datos}</span>;
    }

    const { unmount } = render(<DemoRecargar />);
    await waitFor(() => expect(screen.getByTestId('datos')).toHaveTextContent('INICIAL'));

    const promesa = recargarFn();
    unmount();
    await expect(promesa).resolves.toBeUndefined();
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

describe('Canasta de Pago por Lote Multi-Contenedor', () => {
  const gastoContA = {
    id_gasto: 101, id_maestro: 1, maestro_factura: 'FAC-101', dam_numero: '118-2026-10-000001',
    id_importador: 10, importador_nombre: 'IMP ALFA S.A.C.', proveedor_nombre: 'NEPTUNIA',
    concepto_nombre: 'ALMACENAJE', numero_documento: 'F001-000001',
    moneda: MONEDA.USD, monto_original: '500.00', saldo_pendiente: '500.00', estado_pago: ESTADO_PAGO.PENDIENTE,
  };
  const gastoContB = {
    id_gasto: 202, id_maestro: 2, maestro_factura: 'FAC-202', dam_numero: '118-2026-10-000002',
    id_importador: 10, importador_nombre: 'IMP ALFA S.A.C.', proveedor_nombre: 'AGENCIA ADUANAS',
    concepto_nombre: 'COMISIÓN AGENCIA', numero_documento: 'F002-000002',
    moneda: MONEDA.PEN, monto_original: '400.00', saldo_pendiente: '400.00', estado_pago: ESTADO_PAGO.PENDIENTE,
  };
  const gastoOtroImportador = {
    id_gasto: 303, id_maestro: 3, maestro_factura: 'FAC-303', dam_numero: '118-2026-10-000003',
    id_importador: 99, importador_nombre: 'OTRO IMP S.A.C.', proveedor_nombre: 'NEPTUNIA',
    concepto_nombre: 'FLETE', numero_documento: 'F003-000003',
    moneda: MONEDA.USD, monto_original: '100.00', saldo_pendiente: '100.00', estado_pago: ESTADO_PAGO.PENDIENTE,
  };

  it('mantiene visibles en la canasta los contenedores ya elegidos al cambiar el filtro y bloquea otros importadores', () => {
    const onQuitarDeLote = vi.fn();
    render(
      <BandejaObligaciones
        gastos={[gastoContB, gastoOtroImportador]}
        cargando={false}
        seleccionado={null}
        onSeleccionar={vi.fn()}
        busqueda="FAC-202"
        setBusqueda={vi.fn()}
        filtro=""
        setFiltro={vi.fn()}
        pagina={1}
        setPagina={vi.fn()}
        limite={20}
        setLimite={vi.fn()}
        totalPaginas={1}
        totalRegistros={2}
        loteIds={new Set([101, 202])}
        loteGastos={[gastoContA, gastoContB]}
        onToggleLote={vi.fn()}
        onQuitarDeLote={onQuitarDeLote}
        onLimpiarLote={vi.fn()}
        permitirLote
      />,
    );

    // Aunque la bandeja ahora solo muestra FAC-202, FAC-101 sigue visible en la Canasta
    expect(screen.getByText(/Canasta: 2 gastos · 2 contenedores/i)).toBeInTheDocument();
    expect(screen.getByText('FAC-101')).toBeInTheDocument();

    // Quitar FAC-101 directo desde el chip de la canasta
    fireEvent.click(screen.getByRole('button', { name: /Quitar gasto #101 de la canasta/i }));
    expect(onQuitarDeLote).toHaveBeenCalledWith(101);

    // El gasto de otro importador queda bloqueado para el lote actual
    const checkOtro = screen.getByLabelText('Seleccionar gasto #303 para pago por lote');
    expect(checkOtro).toBeDisabled();
  });

  it('PanelPagoLote muestra el conteo de contenedores, proveedores y subtotales USD/PEN', async () => {
    const spyGet = vi.spyOn(api, 'get').mockResolvedValue({ data: { data: [] } });
    try {
      render(
        <ProveedorInteraccion>
          <PanelPagoLote
            gastos={[gastoContA, gastoContB]}
            bancos={[{ id_banco: 1, nombre: 'BCP' }]}
            tcSugerido="3.750"
            esUsuarioOperaciones={false}
            onPagoRegistrado={vi.fn()}
            onQuitarGasto={vi.fn()}
            onLimpiarLote={vi.fn()}
          />
        </ProveedorInteraccion>,
      );

      expect(screen.getByText('2 contenedores')).toBeInTheDocument();
      expect(screen.getByText('USD $500.00')).toBeInTheDocument();
      expect(screen.getByText('PEN S/ 400.00')).toBeInTheDocument();
      expect(screen.getByText('FAC-101')).toBeInTheDocument();
      expect(screen.getByText('FAC-202')).toBeInTheDocument();
      await waitFor(() => expect(spyGet).toHaveBeenCalled());
    } finally {
      spyGet.mockRestore();
    }
  });
});

describe('InputFecha (calendario personalizado en portal)', () => {
  it('convierte fechas entre ISO y visual dd/mm/aaaa y valida fechas inexistentes', () => {
    expect(isoAVisual('2026-09-13')).toBe('13/09/2026');
    expect(parsearTextoFecha('13/09/2026')).toBe('2026-09-13');
    expect(parsearTextoFecha('2026-09-13')).toBe('2026-09-13');
    expect(parsearTextoFecha('31/02/2026')).toBeNull();
  });

  it('abre el calendario, elige un día respetando max y cierra solo el calendario con Escape', () => {
    const onChange = vi.fn();
    const cerrarModal = vi.fn();

    render(
      <ModalBase abierto onCerrar={cerrarModal}>
        <InputFecha
          aria-label="Fecha prueba"
          value="2026-09-10"
          max="2026-09-15"
          onChange={onChange}
        />
      </ModalBase>,
    );

    const input = screen.getByLabelText('Fecha prueba');
    expect(input).toHaveValue('10/09/2026');

    fireEvent.click(screen.getByRole('button', { name: 'Abrir calendario' }));
    expect(screen.getByRole('dialog', { name: 'Selector de fecha' })).toBeInTheDocument();

    // El día 20 supera max="2026-09-15" y debe estar deshabilitado
    const boton20 = screen.getAllByRole('button', { name: '20' })[0];
    expect(boton20).toBeDisabled();

    // Pulsar Escape cierra únicamente el calendario y deja abierto el modal padre
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Selector de fecha' })).not.toBeInTheDocument();
    expect(cerrarModal).not.toHaveBeenCalled();

    // Volver a abrir y seleccionar el día 12
    fireEvent.click(screen.getByRole('button', { name: 'Abrir calendario' }));
    fireEvent.click(screen.getAllByRole('button', { name: '12' })[0]);
    expect(onChange).toHaveBeenCalledWith('2026-09-12');
  });

  it('acepta escritura directa ISO (compatibilidad con pegado y E2E)', () => {
    const onChange = vi.fn();
    render(<InputFecha aria-label="Fecha directa" value="" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Fecha directa'), { target: { value: '2026-08-25' } });
    expect(onChange).toHaveBeenCalledWith('2026-08-25');
  });
});


