import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ROL } from '../constants';
import EncabezadoPagos from '../pages/pagos/EncabezadoPagos';
import CockpitEjecutivo from '../pages/reportes/CockpitEjecutivo';

describe('EncabezadoPagos', () => {
  it('muestra el botón Traer de SUNAT para Tesorería y ejecuta la consulta', () => {
    const onConsultarSunat = vi.fn();
    render(
      <MemoryRouter>
        <EncabezadoPagos
          tcOficial={null}
          onRegistrarTc={vi.fn()}
          onConsultarSunat={onConsultarSunat}
          consultandoSunat={false}
          esUsuarioOperaciones={false}
          userRole={ROL.FINANZAS}
        />
      </MemoryRouter>,
    );

    const boton = screen.getByRole('button', { name: /Traer de SUNAT/i });
    fireEvent.click(boton);
    expect(onConsultarSunat).toHaveBeenCalledTimes(1);
  });

  it('oculta los controles de edición de TC en modo consulta (Logística)', () => {
    render(
      <MemoryRouter>
        <EncabezadoPagos
          tcOficial={{ precio_venta: '3.500' }}
          onRegistrarTc={vi.fn()}
          onConsultarSunat={vi.fn()}
          consultandoSunat={false}
          esUsuarioOperaciones={true}
          userRole={ROL.OPERACIONES}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByRole('button', { name: /Traer de SUNAT/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Modo Consulta/i)).toBeInTheDocument();
  });
});

describe('CockpitEjecutivo', () => {
  it('muestra las 4 etapas físicas reales y el indicador de levante separado', () => {
    render(
      <CockpitEjecutivo
        pipeline={{
          en_transito: 0,
          en_puerto: 1,
          en_almacen_temporal_y_retiro: 2,
          en_almacen_final: 1,
          con_levante: 3,
          total_contenedores: 4,
        }}
        semaforoUSD={{ HASTA_7_DIAS: 100, DE_8_A_30_DIAS: 0, MAS_DE_30_DIAS: 0, total_deuda: 100 }}
        semaforoPEN={{ HASTA_7_DIAS: 0, DE_8_A_30_DIAS: 0, MAS_DE_30_DIAS: 0, total_deuda: 0 }}
        etapas={{
          FIJO_DESPACHO: { total_equiv_usd: 1000 },
          POST_LEVANTE: { total_equiv_usd: 0 },
          EXTRAORDINARIO: { total_equiv_usd: 0 },
        }}
        loading={false}
      />,
    );

    expect(screen.getByText('4 Contenedores')).toBeInTheDocument();
    expect(screen.getByText('3. En Almacén Temporal / Retiro')).toBeInTheDocument();
    expect(screen.getByText('4. En Almacén (Recibido)')).toBeInTheDocument();
    expect(screen.getByText('75% liberados')).toBeInTheDocument();
  });
});
