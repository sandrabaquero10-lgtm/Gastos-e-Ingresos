import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mesAnterior, compararMeses, detectarSuscripciones, sugerirPresupuestos } from '../js/analisis.js';

const g = (mes, d, monto, cat, clave, subtipo = 'compra') => ({ mes, dia: `${mes}-${d}`, tipo: 'gasto', monto, cat, clave, nombre: clave, subtipo });
const i = (mes, monto) => ({ mes, dia: `${mes}-05`, tipo: 'ingreso', monto, cat: 9, clave: 'CLIENTE', nombre: 'Cliente' });

test('mesAnterior cruza de año', () => {
  assert.equal(mesAnterior('2027-01'), '2026-12');
  assert.equal(mesAnterior('2027-03', 3), '2026-12');
});

test('compararMeses: totales, porcentaje y categorías que subieron', () => {
  const movs = [g('2026-11', '03', 100000, 1, 'A'), g('2026-11', '04', 50000, 2, 'B'), i('2026-11', 1000000),
    g('2026-12', '03', 180000, 1, 'A'), g('2026-12', '04', 20000, 2, 'B'), i('2026-12', 900000)];
  const c = compararMeses(movs, '2026-12');
  assert.equal(c.actual.gas, 200000);
  assert.equal(c.gastoPct, 33);
  assert.equal(c.ingresoPct, -10);
  assert.equal(c.subidas[0].cat, '1');
  assert.equal(c.bajadas[0].dif, -30000);
  assert.equal(compararMeses(movs, '2026-11').hayAnterior, false);
});

test('suscripciones: mismo valor dos meses seguidos sí; mercado variable no', () => {
  const movs = [
    g('2026-10', '08', 16900, 3, 'STREAMFLIX'), g('2026-11', '08', 16900, 3, 'STREAMFLIX'), g('2026-12', '08', 16900, 3, 'STREAMFLIX'),
    g('2026-11', '02', 233000, 4, 'MERCADO'), g('2026-12', '02', 210000, 4, 'MERCADO'),
    g('2026-11', '02', 12000, 4, 'TIENDA'), g('2026-11', '09', 12000, 4, 'TIENDA'), g('2026-11', '19', 12000, 4, 'TIENDA'), g('2026-12', '02', 12000, 4, 'TIENDA'),
    g('2026-11', '15', 40000, 5, 'AMIGO', 'transferencia'), g('2026-12', '15', 40000, 5, 'AMIGO', 'transferencia'),
    g('2026-12', '20', 9900, 7, 'NUBE'),
    g('2026-05', '01', 30000, 3, 'VIEJA'), g('2026-06', '01', 30000, 3, 'VIEJA'),
  ];
  const s = detectarSuscripciones(movs, { catSuscripciones: 7, mesActual: '2026-12' });
  assert.deepEqual(s.map((x) => x.clave), ['STREAMFLIX', 'NUBE']);
  assert.equal(s[0].meses, 3);
  const sin = detectarSuscripciones(movs, { catSuscripciones: 7, mesActual: '2026-12', ignorar: ['STREAMFLIX'] });
  assert.deepEqual(sin.map((x) => x.clave), ['NUBE']);
});

test('suscripción en dólares que varía un poco sigue contando', () => {
  const movs = [g('2026-11', '08', 41000, 3, 'APP'), g('2026-12', '08', 43500, 3, 'APP')];
  assert.equal(detectarSuscripciones(movs, { mesActual: '2026-12' }).length, 1);
});

test('presupuestos: necesita 2 meses completos', () => {
  const movs = [g('2026-11', '03', 100000, 1, 'A'), g('2026-12', '03', 50000, 1, 'A')];
  const r = sugerirPresupuestos(movs, '2026-12');
  assert.equal(r.meses, 1);
  assert.deepEqual(r.sugeridos, {});
});

test('presupuestos: promedio de los últimos meses, redondeado a miles, sin el mes actual', () => {
  const movs = [g('2026-09', '03', 999999, 1, 'A'),
    g('2026-10', '03', 100000, 1, 'A'), g('2026-11', '03', 120500, 1, 'A'), g('2026-12', '03', 110000, 1, 'A'),
    g('2026-11', '05', 60000, 8, 'DEUDA'), g('2027-01', '03', 500000, 1, 'A')];
  const r = sugerirPresupuestos(movs, '2027-01', { excluir: [8] });
  assert.equal(r.meses, 3);
  assert.equal(r.sugeridos[1], 111000); // (100000+120500+110000)/3 = 110167 → 111000
});

test('compararMeses en curso: solo hasta el mismo día, e ignora categorías', () => {
  const movs = [g('2026-11', '03', 100000, 1, 'A'), g('2026-11', '25', 400000, 1, 'A'), g('2026-11', '04', 70000, 'sin', 'X'),
    g('2026-12', '05', 80000, 1, 'A')];
  const c = compararMeses(movs, '2026-12', { hastaDia: 9, ignorar: ['sin'] });
  assert.equal(c.anterior.gas, 170000);
  assert.equal(c.bajadas.length, 1);
  assert.equal(c.bajadas[0].cat, '1');
});
