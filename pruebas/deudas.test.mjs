import { esRecurrente, teDebe, faltaDe, sugerirDeuda, sumarMes, siguientePago, planDeudas, estadoServicio, serviciosNuevos } from '../js/deudas.js';
let ok = 0, mal = 0;
const igual = (a, b, n) => { const s = JSON.stringify(a) === JSON.stringify(b); s ? ok++ : (mal++, console.log('✗', n, '→', a, 'esperaba', b)); };

const deudas = [
  { id: 1, nombre: 'Addi', claves: ['ADDI'] },
  { id: 2, nombre: 'Sistecrédito', claves: ['SISTECREDITO', 'SISTE CREDITO'] },
  { id: 3, nombre: 'Amigo', claves: ['CARLOS'] },
];
igual(sugerirDeuda('P A ADDI', deudas)?.id, 1, 'addi en sms');
igual(sugerirDeuda('Sistecrédito S.A.S', deudas)?.id, 2, 'sistecredito con tilde');
igual(sugerirDeuda('CARLOS ANDRES PEREZ', deudas)?.id, 3, 'persona por nombre');
igual(sugerirDeuda('PADDINGTON', deudas), null, 'no confunde palabras');
igual(sugerirDeuda('', deudas), null, 'vacío');

igual(sumarMes('2027-01-31'), '2027-02-28', 'fin de mes');
igual(sumarMes('2026-12-06'), '2027-01-06', 'cambio de año');
igual(siguientePago('2027-01-01', '2026-12-30T10:00:00-05:00'), '2027-02-01', 'pago cerca → mes siguiente');
igual(siguientePago('2027-01-01', '2026-11-20T10:00:00-05:00'), '2027-01-01', 'pago muy antes → se queda');
igual(siguientePago('2027-01-01', '2027-01-05T10:00:00-05:00'), '2027-02-01', 'pago tarde → mes siguiente');

const d = { id: 1, saldo: 300000, saldo_desde: '2026-12-08T10:00:30-05:00' };
const movs = [
  { deuda_id: 1, tipo: 'gasto', monto: 100000, fecha: '2026-12-08T10:00:00-05:00' }, // mismo minuto: cuenta
  { deuda_id: 1, tipo: 'gasto', monto: 50000, fecha: '2026-12-01T10:00:00-05:00' },  // antes: no cuenta
  { deuda_id: 2, tipo: 'gasto', monto: 70000, fecha: '2026-12-09T10:00:00-05:00' },  // otra deuda
];
igual(faltaDe(d, movs), 200000, 'falta');

const p = planDeudas([
  { id: 'a', nombre: 'Addi', falta: 313472, cuota: 131286, proximo_pago: '2027-01-01' },
  { id: 's', nombre: 'Siste', falta: 413748, cuota: 103437, proximo_pago: '2027-01-06' },
  { id: 'r', nombre: 'Rubén', falta: 1000000 },
  { id: 'j', nombre: 'Juan', falta: 800000 },
], 500000, '2027-01');
igual(p.meses[0].pagos.map((x) => [x.nombre, Math.round(x.monto)]), [['Addi', 131286], ['Siste', 103437], ['Juan', 265277]], 'enero');
igual(p.meses.reduce((s, m) => s + m.total, 0), 313472 + 413748 + 1000000 + 800000, 'paga todo');
igual(p.alcanza, true, 'alcanza');
console.log('fin:', p.fin, p.meses.length, 'meses');
igual(planDeudas([{ id: 1, falta: 100, cuota: 300 }], 0, '2027-01').alcanza, false, 'sin mensual');
// Servicios
const dia = (iso) => new Date(new Date(iso).getTime() - 5 * 36e5).toISOString().slice(0, 10);
const gas = { id: 9, nombre: 'Efigas', tipo: 'servicio', claves: ['EFIGAS'], proximo_pago: '2026-12-21', estimado: false };
igual(estadoServicio(gas, [], dia), { proximo: '2026-12-21', estimado: false, monto: null, ultimo: null, pagos: 0 }, 'fecha escrita, sin pagos');
const pagosGas = [
  { tipo: 'gasto', monto: 56704, contraparte: 'Efigas gas natu', fecha: '2026-11-16T11:06:00Z' },
  { tipo: 'gasto', monto: 60000, contraparte: 'Efigas gas natu', fecha: '2026-10-15T11:06:00Z' },
];
igual(estadoServicio(gas, pagosGas, dia).proximo, '2026-12-21', 'pago viejo no mueve la fecha escrita');
const pagoNuevo = [{ tipo: 'gasto', monto: 58000, contraparte: 'Efigas gas natu', fecha: '2026-12-19T15:00:00Z' }, ...pagosGas];
igual(estadoServicio(gas, pagoNuevo, dia), { proximo: '2027-01-19', estimado: true, monto: 58235, ultimo: '2026-12-19', pagos: 3 }, 'pagó → mes siguiente, promedio');
igual(estadoServicio({ ...gas, proximo_pago: null }, pagosGas, dia).proximo, '2026-12-16', 'sin fecha → último + 1 mes');
const nombreDe = (c) => ({ nombre: c.split(' ')[0], clave: c.split(' ')[0].toUpperCase() });
igual(serviciosNuevos([{ tipo: 'gasto', categoria_id: 4, contraparte: 'Empocaldas' }, { tipo: 'gasto', categoria_id: 4, contraparte: 'Efigas gas natu' }, { tipo: 'gasto', categoria_id: 2, contraparte: 'Tienda' }],
  [gas], 4, nombreDe), [{ nombre: 'Empocaldas', clave: 'EMPOCALDAS' }], 'servicios nuevos');

// ── Te deben ──
{
  const daniel = { id: 9, tipo: 'me_deben', saldo: 0, saldo_desde: '2026-12-09T15:00:00Z', cuota: 7000, proximo_pago: '2027-01-05' };
  const pago = (f, monto) => ({ deuda_id: 9, tipo: 'ingreso', monto, fecha: f });
  igual(teDebe(daniel, [], '2026-12-20'), { debe: 0, cobros: 0, pagado: 0, prestado: 0, proximo: '2027-01-05' }, 'al día');
  igual(teDebe(daniel, [], '2027-01-05').debe, 7000, 'se suma el mes el día del cobro');
  igual(teDebe(daniel, [], '2027-03-10'), { debe: 21000, cobros: 3, pagado: 0, prestado: 0, proximo: '2027-04-05' }, 'tres meses');
  igual(teDebe(daniel, [pago('2027-03-10T12:00:00Z', 14000)], '2027-03-10').debe, 7000, 'pagó dos meses');
  igual(teDebe(daniel, [pago('2026-12-09T12:00:00Z', 14000)], '2026-12-20').debe, 0, 'pago anterior a la base no cuenta');
  igual(teDebe(daniel, [pago('2027-01-06T12:00:00Z', 21000)], '2027-01-10').debe, -14000, 'adelantó');
  const prestamo = { id: 9, tipo: 'me_deben', saldo: 50000, saldo_desde: '2026-12-01T00:00:00Z', cuota: null, proximo_pago: null };
  igual(teDebe(prestamo, [pago('2026-12-05T12:00:00Z', 20000), { deuda_id: 9, tipo: 'gasto', monto: 999, fecha: '2026-12-06' }], '2026-12-20'),
    { debe: 30999, cobros: 0, pagado: 20000, prestado: 999, proximo: null }, 'préstamo sin cuota + lo que pagaste por la persona');
}
// ── Deuda que se suma cada semana (ej: psicóloga) ──
{
  const psico = { id: 7, tipo: 'persona', saldo: 0, saldo_desde: '2026-12-13T15:00:00Z', cuota: 80000, frecuencia: 'semana', proximo_pago: '2026-12-16' };
  const abono = (f, monto) => ({ deuda_id: 7, tipo: 'gasto', monto, fecha: f });
  igual(esRecurrente(psico), true, 'es recurrente');
  igual(faltaDe(psico, [], '2026-12-15'), 0, 'antes de la primera sesión');
  igual(faltaDe(psico, [], '2026-12-16'), 80000, 'el día de la sesión se suma');
  igual(teDebe(psico, [], '2027-01-01'), { debe: 240000, cobros: 3, pagado: 0, prestado: 0, proximo: '2027-01-06' }, 'tres semanas');
  igual(faltaDe(psico, [abono('2026-12-31T20:00:00Z', 160000)], '2027-01-01'), 80000, 'pagó dos sesiones');
  igual(faltaDe({ ...psico, frecuencia: null, saldo: 50000 }, [], '2027-01-01'), 50000, 'sin frecuencia no se suma');
}
// ── Por cada cita del calendario ──
{
  const psico = { id: 7, tipo: 'persona', saldo: 50000, saldo_desde: '2026-12-13T15:00:00Z', cuota: 50000 };
  const citas = ['2026-12-10T15:00:00-05:00', '2026-12-15T17:00:00-05:00', '2026-12-19T09:00:00-05:00', '2026-12-30T10:00:00-05:00'];
  igual(teDebe(psico, [], '2026-12-20', citas).cobros, 2, 'cuenta solo las citas desde la base hasta hoy');
  igual(teDebe(psico, [{ deuda_id: 7, tipo: 'gasto', monto: 100000, fecha: '2026-12-20T12:00:00Z' }], '2026-12-20', citas).debe, 50000, 'resta pagos');
  igual(teDebe(psico, [], '2026-12-20', []).debe, 50000, 'sin citas queda la base');
}
console.log(`${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
