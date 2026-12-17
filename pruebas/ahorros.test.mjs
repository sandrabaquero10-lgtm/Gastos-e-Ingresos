import { leerMensaje } from '../js/lector.js';
import { ahorradoEn, porMesAhorro } from '../js/deudas.js';
let ok = 0, mal = 0;
const igual = (a, b, n) => { const s = JSON.stringify(a) === JSON.stringify(b); s ? ok++ : (mal++, console.log('✗', n, '→', a, 'esperaba', b)); };
const r1 = leerMensaje('Bancolombia: Trasladaste $150.000 de tu cuenta *0000 a tu Bolsillo Viaje el 15/12/2026 a las 10:20. Estamos cerca.');
igual([r1.tipo, r1.subtipo, r1.monto, r1.contraparte], ['gasto', 'bolsillo', 150000, 'Bolsillo Viaje'], 'meter al bolsillo');
const r2 = leerMensaje('Bancolombia: Pasaste $50,000.00 desde tu bolsillo Emergencias a tu cuenta *0000 el 15/12/2026 10:20.');
igual([r2.tipo, r2.monto, r2.contraparte], ['ingreso', 50000, 'Bolsillo Emergencias'], 'sacar del bolsillo');
const r3 = leerMensaje('Bancolombia: Compraste $12.410,00 en TIENDAS ARA con tu T.Deb *0000, el 09/12/2026 a las 06:07.');
igual(r3.subtipo, 'compra', 'lo demás igual');
const meta = { id: 5, saldo: 100000, saldo_desde: '2026-12-01T00:00:00Z', cuota: 1000000, proximo_pago: '2027-05-30' };
const movs = [
  { deuda_id: 5, tipo: 'gasto', monto: 200000, fecha: '2026-12-05T10:00:00Z' },
  { deuda_id: 5, tipo: 'ingreso', monto: 50000, fecha: '2026-12-10T10:00:00Z' },
  { deuda_id: 5, tipo: 'gasto', monto: 999, fecha: '2026-11-20T10:00:00Z' },
  { deuda_id: 6, tipo: 'gasto', monto: 999, fecha: '2026-12-05T10:00:00Z' },
];
igual(ahorradoEn(meta, movs), 250000, 'ahorrado');
igual(porMesAhorro(meta, 250000, '2026-12-15'), { meses: 5, monto: 150000 }, 'por mes (15 dic a 30 may: 5 meses)');
igual(porMesAhorro({ ...meta, saldo: 0, cuota: 270000, proximo_pago: '2027-01-16' }, 0, '2026-12-17'), { meses: 1, monto: 270000 }, 'en un mes es 1 mes');
igual(porMesAhorro({ ...meta, cuota: 270000, proximo_pago: '2026-12-25' }, 0, '2026-12-17').meses, 1, 'menos de un mes cuenta 1');
igual(porMesAhorro({ ...meta, cuota: 300000, proximo_pago: '2027-03-17' }, 0, '2026-12-17').meses, 3, 'tres meses');
igual(porMesAhorro(meta, 1000000, '2026-12-15'), null, 'meta cumplida');
console.log(`${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
