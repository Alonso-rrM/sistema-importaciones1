// Operaciones desde las pantallas: crear un expediente (contenedor) con su DAM, y crear y eliminar un voucher.
import { test, expect } from '@playwright/test';
import { api, campoTrasRotulo, elegirOpcion, esperarAviso, iniciarSesion, vigilarErrores } from './ayudas.js';

test.describe.configure({ mode: 'serial' });

test('crear un expediente y registrarle una DAM desde Logística', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  await page.goto('/app/logistica');

  await page.getByRole('button', { name: /\+ Nuevo/ }).first().click();
  await campoTrasRotulo(page, 'N° Factura *').fill('GF-E2E-UI-1');
  await page.getByText('Importador', { exact: true }).last().locator('xpath=following::select[1]').selectOption({ label: 'IMPORTADORA E2E SAC' });
  await page.getByRole('button', { name: 'Crear Expediente' }).click();
  await expect(page.getByText('Expediente Factura GF-E2E-UI-1')).toBeVisible();

  // Se reintenta por si la pantalla todavía está refrescando el expediente recién creado
  await expect(async () => {
    await page.getByRole('button', { name: /DAM Rápida/ }).first().click();
    await expect(page.getByPlaceholder('Ej: 118-2026-10-123456')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15000 });
  await page.getByPlaceholder('Ej: 118-2026-10-123456').fill('118-2026-10-000099');
  await page.locator('form', { has: page.getByPlaceholder('Ej: 118-2026-10-123456') }).locator('button[type=submit]').click();
  await expect(page.getByText('118-2026-10-000099').first()).toBeVisible();
  expect(errores).toEqual([]);
});

test('crear un voucher y eliminarlo con su motivo', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  await page.goto('/app/vouchers');

  await page.getByRole('button', { name: 'Nuevo Voucher' }).first().click();
  await elegirOpcion(page, 'Seleccionar banco...', 'BANCO E2E');
  await elegirOpcion(page, 'Seleccionar importador...', 'IMPORTADORA E2E SAC');
  await page.getByPlaceholder('Ej. OP-987654').fill('OP-E2E-UI-9');
  await page.locator('form').getByPlaceholder('0.00').first().fill('500');
  await page.locator('form input[data-input-fecha]').first().fill(new Date().toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Guardar Voucher' }).click();
  await expect(page.getByText('OP-E2E-UI-9').first()).toBeVisible();

  await page.getByText('OP-E2E-UI-9').first().click();
  await page.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByPlaceholder('Explique detalladamente la razón').fill('Prueba de extremo a extremo: voucher de prueba');
  await page.getByRole('button', { name: 'Confirmar Eliminación' }).click();
  await expect(page.getByText('OP-E2E-UI-9')).toHaveCount(0);
  expect(errores).toEqual([]);
});

test('desde Logística, "Ver detalle" abre la DAM con sus gastos', async ({ page }) => {
  const errores = vigilarErrores(page);
  await iniciarSesion(page);
  await page.goto('/app/logistica');
  await page.getByText('GF-E2E-1', { exact: false }).first().click();
  await page.getByRole('button', { name: 'Ver detalle ➔' }).first().click();
  await expect(page).toHaveURL(/\/app\/dams/);
  await expect(page.getByText('DAM 118-2026-10-000001').first()).toBeVisible();
  await expect(page.getByText('FLETE LOCAL').first()).toBeVisible();   // gastos vinculados a la DAM
  expect(errores).toEqual([]);
});

test('en DAMs, seleccionar una DAM muestra sus gastos', async ({ page }) => {
  await iniciarSesion(page);
  await page.goto('/app/dams');
  await page.getByText('118-2026-10-000001').first().click();
  await expect(page.getByText('TRIBUTOS').first()).toBeVisible();
});

test('en Vouchers, reversar un pago devuelve el saldo al voucher', async ({ page }) => {
  await iniciarSesion(page);
  const importador = (await api(page, 'GET', '/importadores/')).find((i) => i.nombre === 'IMPORTADORA E2E SAC');
  const banco = (await api(page, 'GET', '/bancos/'))[0];
  const flete = (await api(page, 'GET', '/gastos/', null)).data.find((g) => g.concepto_nombre === 'FLETE LOCAL' && g.moneda === 'USD');
  const voucher = await api(page, 'POST', '/vouchers/', {
    banco_id: banco.id_banco, id_importador: importador.id_importador, numero_operacion: 'OP-E2E-VR',
    monto_total: '300.00', moneda: 'USD', fecha_transferencia: new Date().toISOString().slice(0, 10),
  });
  await api(page, 'POST', '/pagos/', { id_gasto: flete.id_gasto, voucher_id: voucher.id_voucher, moneda: 'USD', importe: '50.00', tipo_cambio: '1' });

  await page.goto('/app/vouchers');
  await page.getByPlaceholder('Buscar por Nº de Operación').fill('OP-E2E-VR');
  await page.getByText('OP-E2E-VR').first().click();
  await expect(page.getByText('Pagos Financiados por este Voucher')).toBeVisible();
  await page.getByRole('button', { name: 'Reversar' }).first().click();
  await page.getByPlaceholder('Justifique la razón de reversión').fill('Prueba e2e: reversar desde Vouchers');
  await page.getByRole('button', { name: 'Confirmar Reversión' }).click();
  await expect(page.getByText('Este voucher no tiene pagos vinculados activos')).toBeVisible();
});

test('modificar el número de operación de un voucher', async ({ page }) => {
  await iniciarSesion(page);
  await page.goto('/app/vouchers');
  await page.getByPlaceholder('Buscar por Nº de Operación').fill('OP-E2E-VR');
  await page.getByText('OP-E2E-VR').first().click();
  await page.getByRole('button', { name: 'Modificar' }).click();
  await page.getByPlaceholder('Ej. OP-987654').fill('OP-E2E-VR-2');
  await page.getByRole('button', { name: 'Guardar Voucher' }).click();
  await esperarAviso(page, 'actualizado exitosamente');
  await page.getByPlaceholder('Buscar por Nº de Operación').fill('OP-E2E-VR-2');
  await expect(page.getByText('OP-E2E-VR-2').first()).toBeVisible();
});
