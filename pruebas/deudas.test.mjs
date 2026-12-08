import { faltaDe, sugerirDeuda, sumarMes, siguientePago, planDeudas } from '../js/deudas.js';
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
console.log(`${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
