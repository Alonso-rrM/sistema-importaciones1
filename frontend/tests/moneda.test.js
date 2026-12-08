// Pruebas de conversión exacta y redondeo ROUND_HALF_UP en el navegador (src/utils/moneda.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertirMonedaExacta, restarMontosExactos } from '../src/utils/moneda.js';
import { MONEDA } from '../src/constants/index.js';

test('misma moneda conserva el importe a 2 decimales', () => {
  assert.equal(convertirMonedaExacta('150', MONEDA.USD, MONEDA.USD, '3.477'), '150.00');
  assert.equal(convertirMonedaExacta('43691.98', MONEDA.PEN, MONEDA.PEN, '3.477'), '43691.98');
});

test('caso real SUNAT 3 decimales: USD 12566.00 <-> PEN 43691.98 al TC 3.477', () => {
  assert.equal(convertirMonedaExacta('12566.00', MONEDA.USD, MONEDA.PEN, '3.477'), '43691.98');
  assert.equal(convertirMonedaExacta('43691.98', MONEDA.PEN, MONEDA.USD, '3.477'), '12566.00');
  assert.equal(restarMontosExactos('12566.00', '12566.00'), '0.00');

  // Con TC 3.478 sobre S/ 43,691.98 solo se amortizan USD 12,562.39 y quedan USD 3.61
  assert.equal(convertirMonedaExacta('43691.98', MONEDA.PEN, MONEDA.USD, '3.478'), '12562.39');
  assert.equal(restarMontosExactos('12566.00', '12562.39'), '3.61');
});

test('redondeo simétrico ROUND_HALF_UP coincide con domain/finanzas.py', () => {
  assert.equal(convertirMonedaExacta('100.00', MONEDA.PEN, MONEDA.USD, '3.75'), '26.67');
  assert.equal(convertirMonedaExacta('100.00', MONEDA.PEN, MONEDA.USD, '3.00'), '33.33');
  assert.equal(convertirMonedaExacta('1.00', MONEDA.USD, MONEDA.PEN, '3.755'), '3.76');
  assert.equal(convertirMonedaExacta('1.00', MONEDA.USD, MONEDA.PEN, '3.745'), '3.75');
  assert.equal(restarMontosExactos('100.00', '105.25'), '-5.25');
});

test('entradas vacías o inválidas no rompen la vista previa', () => {
  assert.equal(convertirMonedaExacta('', MONEDA.USD, MONEDA.PEN, '3.477'), '0.00');
  assert.equal(convertirMonedaExacta('100.00', MONEDA.USD, MONEDA.PEN, '0'), '100.00');
  assert.equal(convertirMonedaExacta('100.00', MONEDA.USD, MONEDA.PEN, ''), '100.00');
});
