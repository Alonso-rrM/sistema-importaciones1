// Validación de lo que se digita: el sistema avisa en pantalla y guarda los datos en su forma única.
import { test, expect } from '@playwright/test';
import { api, elegirOpcion, esperarAviso, iniciarSesion, vigilarErrores } from './ayudas.js';
import { CATEGORIA_PROVEEDOR } from '../src/constants/index.js';

test.describe.configure({ mode: 'serial' });

test('un RUC con el dígito verificador equivocado se avisa al digitarlo y no se guarda', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  await page.goto('/app/importadores');
  await page.getByRole('button', { name: 'Nuevo Importador' }).first().click();
  await page.getByPlaceholder('Nombre oficial o abreviado de la empresa').fill('IMPORTADOR RUC MALO');
  await page.getByPlaceholder('Ej. 20123456789').fill('20100047219');   // el correcto termina en 8
  await expect(page.getByText('su dígito verificador no corresponde').first()).toBeVisible();
  await page.locator('form button[type=submit]').click();
  await esperarAviso(page, 'dígito verificador');
  const importadores = await api(page, 'GET', '/importadores/');
  expect(importadores.find((i) => i.nombre === 'IMPORTADOR RUC MALO')).toBeUndefined();
  expect(errores).toEqual([]);
});

test('el N° de DAM se acepta con año corto y se guarda en su forma completa', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  const importador = (await api(page, 'GET', '/importadores/')).find((i) => i.nombre === 'IMPORTADORA E2E SAC');
  await api(page, 'POST', '/maestros/', { numero_factura: 'GF-E2E-VAL-1', id_importador: importador.id_importador });
  await page.goto('/app/logistica');
  await page.getByPlaceholder(/Buscar/).first().fill('GF-E2E-VAL-1');
  await page.getByText('FAC: GF-E2E-VAL-1').first().click();

  await page.getByRole('button', { name: /DAM Rápida/ }).first().click();
  const campo = page.getByPlaceholder('Ej: 118-2026-10-123456');
  const formulario = page.locator('form', { has: campo });
  await campo.fill('DAM 55');
  await formulario.locator('button[type=submit]').click();
  await esperarAviso(page, 'Formato esperado');

  await campo.fill('118-26-10-55');
  await formulario.locator('button[type=submit]').click();
  await esperarAviso(page, 'DAM registrada');
  await expect(page.getByText('118-2026-10-000055').first()).toBeVisible();

  // La misma DAM escrita de otra forma es la misma DAM: el sistema la reconoce como repetida
  await page.getByRole('button', { name: /DAM Rápida/ }).first().click();
  await campo.fill('118 2026 10 000055');
  await formulario.locator('button[type=submit]').click();
  await esperarAviso(page, 'ya está registrada');
  expect(errores).toEqual([]);
});

test('el comprobante de un proveedor nacional exige SERIE-NÚMERO y se completa con ceros', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  await page.goto('/app/gastos');
  await page.getByRole('button', { name: 'Nuevo Gasto' }).first().click();
  await elegirOpcion(page, 'Seleccione la DAM vinculada...', '118-2026-10-000001');
  await elegirOpcion(page, 'Seleccione concepto contable...', 'FLETE LOCAL');
  await elegirOpcion(page, 'Seleccione proveedor con RUC...', 'NAVIERA E2E');
  await elegirOpcion(page, 'Tipo de comprobante...', 'FACTURA');
  const monto = page.locator('form').getByPlaceholder('0.00').first();

  await page.getByPlaceholder('Ej. F001-123456').fill('F003 88');
  await monto.fill('15');
  await page.getByRole('button', { name: 'Guardar Gasto' }).click();
  await esperarAviso(page, 'SERIE-NÚMERO');

  await page.getByPlaceholder('Ej. F001-123456').fill('f003-88');
  await monto.fill('15.555');
  await page.getByRole('button', { name: 'Guardar Gasto' }).click();
  await esperarAviso(page, 'como máximo 2 decimales');

  await monto.fill('15.50');
  await page.getByRole('button', { name: 'Guardar Gasto' }).click();
  await expect(page.getByText('F003-00000088').first()).toBeVisible();
  expect(errores).toEqual([]);
});

test('un voucher con un monto mal escrito se avisa antes de enviarlo', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  await page.goto('/app/vouchers');
  await page.getByRole('button', { name: 'Nuevo Voucher' }).first().click();
  await elegirOpcion(page, 'Seleccionar banco...', 'BANCO E2E');
  await elegirOpcion(page, 'Seleccionar importador...', 'IMPORTADORA E2E SAC');
  await page.getByPlaceholder('Ej. OP-987654').fill('OP-E2E-VAL-1');
  await page.locator('form').getByPlaceholder('0.00').first().fill('100.999');
  await page.locator('form input[data-input-fecha]').first().fill(new Date().toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Guardar Voucher' }).click();
  await esperarAviso(page, 'como máximo 2 decimales');
  const vouchers = (await api(page, 'GET', '/vouchers/', null)).data;
  expect(vouchers.find((v) => v.numero_operacion === 'OP-E2E-VAL-1')).toBeUndefined();
  expect(errores).toEqual([]);
});

test('un gasto del Estado lleva su C.D.A. y se avisa si no corresponde a la DAM', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  await page.goto('/app/gastos');
  await page.getByRole('button', { name: 'Nuevo Gasto' }).first().click();
  await elegirOpcion(page, 'Seleccione la DAM vinculada...', '118-2026-10-000001');
  await elegirOpcion(page, 'Seleccione concepto contable...', 'PERCEPCION');
  await elegirOpcion(page, 'Seleccione proveedor con RUC...', 'SUNAT');
  await elegirOpcion(page, 'Tipo de comprobante...', 'FACTURA');
  await page.locator('form').getByPlaceholder('0.00').first().fill('90');
  const documento = page.getByPlaceholder('Ej. F001-123456');

  // Un comprobante no es un C.D.A.
  await documento.fill('F001-88');
  await page.getByRole('button', { name: 'Guardar Gasto' }).click();
  await esperarAviso(page, 'El C.D.A.');

  // C.D.A. de otra DAM: se advierte y se puede volver a revisar
  await documento.fill('118-26-10-999999-25-4-01');
  await page.getByRole('button', { name: 'Guardar Gasto' }).click();
  const dialogo = page.locator('[data-dialogo]');
  await expect(dialogo.getByText('pertenece a la DAM 118-2026-10-999999')).toBeVisible();
  await dialogo.locator('[data-dialogo-cancelar]').click();

  // C.D.A. de su DAM, escrito con año de 4 dígitos: se guarda como lo imprime SUNAT
  await documento.fill('118-2026-10-000001-25-4-01');
  await page.getByRole('button', { name: 'Guardar Gasto' }).click();
  await expect(page.getByText('118-26-10-000001-25-4-01').first()).toBeVisible();
  expect(errores).toEqual([]);
});

test('el proveedor rápido permite registrar una entidad del Estado', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  await page.goto('/app/gastos');
  await page.getByRole('button', { name: 'Nuevo Gasto' }).first().click();
  await page.getByTitle('Registrar nuevo proveedor (+)').click();
  await page.getByRole('button', { name: /Estado \/ Tributo/ }).click();
  await page.getByPlaceholder('Ej. 20123456789').fill('20100130204');
  await page.getByPlaceholder('Ej. DISTRIBUIDORA LOGÍSTICA S.A.C.').fill('ENTIDAD DEL ESTADO RAPIDA');
  await page.locator('[role=dialog] button[type=submit]').click();
  await expect(page.locator('[role=dialog][aria-modal=true]')).toBeHidden();
  const creado = (await api(page, 'GET', '/proveedores/')).find((p) => p.nombre === 'ENTIDAD DEL ESTADO RAPIDA');
  expect(creado.categoria).toBe(CATEGORIA_PROVEEDOR.ESTADO_O_TRIBUTO);
  expect(errores).toEqual([]);
});

test('si la consulta a SUNAT falla se muestra el motivo y el proveedor se puede guardar igual', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  // Se simula la respuesta de SUNAT (las pruebas no salen a internet)
  await page.route('**/sunat/ruc/**', (ruta) => ruta.fulfill({
    status: 400, contentType: 'application/json', body: JSON.stringify({ detail: 'El RUC tiene condición NO HABIDO.' }),
  }));
  await page.goto('/app/proveedores');
  await page.getByRole('button', { name: 'Nuevo Proveedor' }).first().click();
  await page.getByPlaceholder('Ej. 20987654321').fill('20616053702');
  await page.getByRole('button', { name: /Validar SUNAT/ }).click();
  await esperarAviso(page, 'NO HABIDO');
  await esperarAviso(page, 'guardar igual');

  await page.getByPlaceholder('Nombre oficial o abreviado del proveedor').fill('PROVEEDOR SIN CONSULTA SUNAT');
  await page.locator('form button[type=submit]').click();
  await esperarAviso(page, 'registrado exitosamente');
  expect(errores).toEqual([]);
});

test('un Documento de Cobranza de proveedor nacional acepta su número libre y guarda la fecha de emisión', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  // La base de pruebas se crea sin migraciones: el tipo de número libre se registra por la API
  await api(page, 'POST', '/tipos-documento/', {
    nombre_documento: 'DOCUMENTO DE COBRANZA', multiplicador_financiero: 1, exige_formato_comprobante: false });
  await page.goto('/app/gastos');
  await page.getByRole('button', { name: 'Nuevo Gasto' }).first().click();
  await elegirOpcion(page, 'Seleccione la DAM vinculada...', '118-2026-10-000001');
  await elegirOpcion(page, 'Seleccione concepto contable...', 'FLETE LOCAL');
  await elegirOpcion(page, 'Seleccione proveedor con RUC...', 'NAVIERA E2E');
  await elegirOpcion(page, 'Tipo de comprobante...', 'DOCUMENTO DE COBRANZA');
  await page.getByPlaceholder('Ej. F001-123456').fill('LIMA261100260');
  await page.locator('form').getByPlaceholder('0.00').first().fill('87');
  const emision = new Date(Date.now() - 40 * 86400000).toISOString().slice(0, 10);   // hace 40 días
  await page.locator('form input[data-input-fecha]').first().fill(emision);
  await page.getByRole('button', { name: 'Guardar Gasto' }).click();
  await expect(page.getByText('LIMA261100260').first()).toBeVisible();
  const respuesta = await api(page, 'GET', '/gastos/?antiguedad=MAS_DE_30_DIAS&limit=100');
  const gastos = respuesta.data ?? respuesta;
  expect(gastos.some((g) => g.numero_documento === 'LIMA261100260' && String(g.fecha_emision).startsWith(emision))).toBe(true);
  expect(errores).toEqual([]);
});
