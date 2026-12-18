import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CATEGORIA_PROVEEDOR, FORMA_PAGO_VOUCHER, MONEDA, ROL, STATUS_LLEGADA } from '../constants';
import api from '../services/api';
import ModalVisorAdjunto from '../components/ModalVisorAdjunto';
import FormularioVoucher from '../pages/vouchers/FormularioVoucher';
import EncabezadoPagos from '../pages/pagos/EncabezadoPagos';
import CockpitEjecutivo from '../pages/reportes/CockpitEjecutivo';
import PanelAlertasOperativas from '../pages/reportes/PanelAlertasOperativas';
import SeccionGastosOperativos from '../pages/reportes/SeccionGastosOperativos';
import SeccionRankingProveedores from '../pages/reportes/SeccionRankingProveedores';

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

describe('PanelAlertasOperativas', () => {
  it('muestra estado al día cuando no existen alertas', () => {
    render(
      <MemoryRouter>
        <PanelAlertasOperativas
          alertas={{
            resumen: { total_alertas: 0, total_demurrage: 0, total_demurrage_criticas: 0, total_deudas_vencidas: 0, deuda_vencida_usd: 0, deuda_vencida_pen: 0 },
            riesgo_demurrage: [],
            deudas_vencidas: [],
          }}
          loading={false}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('0 alertas activas')).toBeInTheDocument();
  });

  it('muestra alertas de demurrage y deudas vencidas con acción de pago', () => {
    render(
      <MemoryRouter>
        <PanelAlertasOperativas
          alertas={{
            resumen: { total_alertas: 2, total_demurrage: 1, total_demurrage_criticas: 1, total_deudas_vencidas: 1, deuda_vencida_usd: 450, deuda_vencida_pen: 0 },
            riesgo_demurrage: [{
              id_maestro: 1, numero_factura: 'FAC-999', importador_nombre: 'IMP DEMO', almacen_nombre: 'NEPTUNIA',
              status_llegada: STATUS_LLEGADA.EN_PUERTO, fecha_arribo: '2026-11-20', dias_desde_arribo: 18, severidad: 'CRITICA',
            }],
            deudas_vencidas: [{
              id_gasto: 77, dias_antiguedad: 42, maestro_factura: 'FAC-999', proveedor_nombre: 'NAVIERA X',
              concepto_nombre: 'ALMACENAJE', numero_documento: 'F001-00000099', moneda: MONEDA.USD, saldo_pendiente: 450,
            }],
          }}
          loading={false}
        />
      </MemoryRouter>,
    );
    expect(screen.getByText('FAC-999')).toBeInTheDocument();
    expect(screen.getByText('18 días')).toBeInTheDocument();
    expect(screen.getByText('ALMACENAJE')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pagar' })).toBeInTheDocument();
  });
});

describe('SeccionGastosOperativos y SeccionRankingProveedores', () => {
  it('muestra los gastos operativos sin FOB ni Flete separados del CFR y permite filtrar', () => {
    const onExportar = vi.fn();
    render(
      <SeccionGastosOperativos
        data={{
          resumen: {
            total_contenedores: 1, suma_gastos_operativos_usd: 1200, suma_fijos_despacho_usd: 600,
            suma_post_levante_usd: 300, suma_extraordinarios_usd: 300, suma_pendiente_operativo_usd: 500,
            suma_cfr_usd: 12000, porcentaje_operativo_sobre_cfr: 10, porcentaje_extraordinarios: 25,
          },
          contenedores: [{
            id_maestro: 10, numero_factura: 'FAC-OP-1', n_cont_fisico: 'MSCU123', importador_nombre: 'IMP UNO',
            almacen_nombre: 'NEPTUNIA', status_llegada: STATUS_LLEGADA.EN_PUERTO, fijos_despacho_usd: 600, post_levante_usd: 300,
            extraordinarios_usd: 300, total_gastos_operativos_usd: 1200, operativos_nativo_usd: 900,
            operativos_nativo_pen: 1200, cfr_usd: 12000, porcentaje_operativo_sobre_cfr: 10, costo_puesto_total_usd: 13200,
          }],
        }}
        loading={false}
        isExportando={false}
        onExportar={onExportar}
      />,
    );
    expect(screen.getByText('FAC-OP-1')).toBeInTheDocument();
    expect(screen.getByText('10.0%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Exportar Excel/i }));
    expect(onExportar).toHaveBeenCalledTimes(1);
  });

  it('muestra ranking de proveedores y deuda pendiente', () => {
    render(
      <SeccionRankingProveedores
        data={{
          resumen: { total_proveedores: 1, total_facturado_equiv_usd: 900, total_pendiente_equiv_usd: 200 },
          proveedores: [{
            id_proveedor: 5, nombre: 'NAVIERA PACIFICO S.A.C.', ruc: '20100070970', categoria: CATEGORIA_PROVEEDOR.NACIONAL,
            cantidad_gastos: 2, total_usd: 900, total_pen: 0, total_equiv_usd: 900,
            pendiente_equiv_usd: 200, porcentaje_pagado: 77.78,
          }],
        }}
        loading={false}
        isExportando={false}
        onExportar={vi.fn()}
      />,
    );
    expect(screen.getByText('NAVIERA PACIFICO S.A.C.')).toBeInTheDocument();
    expect(screen.getByText('78%')).toBeInTheDocument();
  });
});

describe('ModalVisorAdjunto', () => {
  it('muestra el nombre original del PDF y lo renderiza en iframe sin cambiarle el nombre', async () => {
    const spyGet = vi.spyOn(api, 'get').mockResolvedValue({
      data: new Blob(['%PDF-1.4 demo'], { type: 'application/pdf' }),
    });
    const spyCreate = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-pdf');
    const spyRevoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      render(
        <ModalVisorAdjunto
          adjunto={{
            id_adjunto: 42,
            nombre_original: 'Factura_Naviera_2026.pdf',
            tipo_mime: 'application/pdf',
            tamano_bytes: 2048,
          }}
          onCerrar={vi.fn()}
        />,
      );

      expect(screen.getByText('Factura_Naviera_2026.pdf')).toBeInTheDocument();
      const iframe = await waitFor(() => {
        const el = document.querySelector('iframe[title="Factura_Naviera_2026.pdf"]');
        expect(el).not.toBeNull();
        return el;
      });
      expect(iframe).toHaveAttribute('src', 'blob:mock-pdf');
      expect(screen.getByRole('button', { name: /Descargar/i })).toHaveAttribute(
        'title',
        'Descargar como Factura_Naviera_2026.pdf',
      );
    } finally {
      spyGet.mockRestore();
      spyCreate.mockRestore();
      spyRevoke.mockRestore();
    }
  });
});

describe('FormularioVoucher (medio / forma de pago)', () => {
  it('cambia a Ventanilla (Efectivo) y permite generar referencia automática para tickets sin N° de operación', () => {
    let estado = {
      banco_id: 1,
      id_importador: 1,
      numero_operacion: '',
      forma_pago: FORMA_PAGO_VOUCHER.TRANSFERENCIA,
      monto_total: '4412.00',
      moneda: MONEDA.USD,
      fecha_transferencia: '2026-12-18',
    };
    const setFormData = vi.fn((nuevo) => { estado = nuevo; });

    const { rerender } = render(
      <FormularioVoucher
        formData={estado}
        setFormData={setFormData}
        viewMode="NUEVO"
        isGuardando={false}
        handleGuardar={vi.fn()}
        handleCancelarEdicion={vi.fn()}
        opcionesBancos={[{ value: 1, label: 'SCOTIABANK' }]}
        opcionesImportadores={[{ value: 1, label: 'T-IMPORTA PERU SAC' }]}
        tienePagos={false}
      />,
    );

    expect(screen.getByText('N° de Operación Bancaria *')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Ventanilla \(Efectivo\)/i }));
    expect(estado.forma_pago).toBe(FORMA_PAGO_VOUCHER.VENTANILLA_EFECTIVO);

    rerender(
      <FormularioVoucher
        formData={estado}
        setFormData={setFormData}
        viewMode="NUEVO"
        isGuardando={false}
        handleGuardar={vi.fn()}
        handleCancelarEdicion={vi.fn()}
        opcionesBancos={[{ value: 1, label: 'SCOTIABANK' }]}
        opcionesImportadores={[{ value: 1, label: 'T-IMPORTA PERU SAC' }]}
        tienePagos={false}
      />,
    );

    expect(screen.getByText('N° Póliza / C.D.A. / Ref. *')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Generar ref\./i }));
    expect(estado.numero_operacion).toMatch(/^EFEC-20261218-\d{6}$/);
  });
});
