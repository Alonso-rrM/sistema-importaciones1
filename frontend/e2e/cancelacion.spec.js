// Al cambiar la búsqueda, la petición anterior se CANCELA (antes seguía cargando el servidor aunque se descartara).
import { test, expect } from '@playwright/test';
import { iniciarSesion } from './ayudas.js';

test('al cambiar la búsqueda de Gastos se cancela la petición anterior', async ({ page }) => {
  await iniciarSesion(page);
  const canceladas = [];
  page.on('requestfailed', (peticion) => {
    if (peticion.url().includes('/gastos/')) canceladas.push(peticion.failure()?.errorText);
  });
  // El servidor "tarda": así la primera petición sigue en vuelo cuando se cambia el texto
  await page.route('**/gastos/?*', async (ruta) => {
    await new Promise((resolver) => setTimeout(resolver, 1500));
    await ruta.continue().catch(() => {});
  });
  await page.goto('/app/gastos');
  const buscar = page.getByPlaceholder(/Buscar/).first();
  await buscar.fill('F001');
  await page.waitForTimeout(900);      // pasa la espera de la búsqueda y la petición sale
  await buscar.fill('F001-0');
  await expect.poll(() => canceladas.length, { timeout: 8000 }).toBeGreaterThan(0);
});

test('el tipo de cambio de Reportes viaja como texto', async ({ page }) => {
  await iniciarSesion(page);
  const enviados = [];
  page.on('request', (peticion) => {
    if (peticion.url().includes('/reportes/analytics-cockpit')) enviados.push(new URL(peticion.url()).searchParams.get('tipo_cambio_referencial'));
  });
  await page.goto('/app/reportes');
  await expect.poll(() => enviados.length).toBeGreaterThan(0);
  expect(enviados[0]).toBe('3.800');   // con parseFloat habría viajado "3.8"
});
