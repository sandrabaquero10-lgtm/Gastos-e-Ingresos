// Textos como los que saca el lector (OCR) de capturas reales, con nombres cambiados.
import { leerCaptura, juntarCapturas, leerFechaTexto } from '../js/captura.js';
let ok = 0, mal = 0;
const igual = (a, b, n) => { const s = JSON.stringify(a) === JSON.stringify(b); s ? ok++ : (mal++, console.log('✗', n, '→', JSON.stringify(a), 'esperaba', JSON.stringify(b))); };
const hoy = new Date('2026-12-08T12:00:00');

const lista = `12:00 en --- Ball 7 ED
$ 131.286
Paga hasta el 01 de ene.
Mis créditos
Ofrecido por Adelante Soluciones Financieras S.A.S.
Cupo disponible (1) $ 186.528
Cupo que has gastado $ 313.472
30 nov 2026
Recibimos tu pago -$ 50.000
28 nov 2026
| Tienda Uno $ 175.000
Capital pendiente $ 175.000
28 nov 2026
Tienda Dos $ 79.600
Capital pendiente $ 70.565
1nov 2026
Tienda Tres $ 100.000
Capital pendiente $ 67.907`;
const detalle = `12:02 en --- 3al = E
Tienda Tres
ID del crédito: a0000000
Crédito activo
Capital abonado Capital pendiente
$ 32.093 $ 67.907 (1)
Resumen
Valor de la compra $ 100.000
Nro. de cuotas 3
Fecha de compra 1de nov. de 2026
Capital pagado $ 32.093`;
const detalleBajado = `Capital abonado Capital pendiente
$ 32.093 $ 67.907 ()
Valor de la compra $ 100.000
Nro. de cuotas 3
Fecha de compra 1de nov. de 2026
Fianza pagada O $ 3.997
Próximo pago 1 de ene. de 2027`;
const sinAbono = `Tienda Uno
ID del crédito: e0000000
Capital abonado Capital pendiente
$O $175.000
Valor de la compra $ 175.000
Nro. de cuotas 4`;
const siste = `< Detalle del crédito
Zapatería Centro 16
Al día
Valor del crédito $370.400
Fecha de compra 06/12/2026
O Próxima fecha de pago 06/01/2027
Pago mínimo $103.437
Pago total $370.400
Cuotas pendientes 4de4
Plan de pagos >
Pagaré >`;

const a = leerCaptura(lista, hoy);
igual([a.entidad, a.cuota, a.proximo_pago], ['Addi', 131286, '2027-01-01'], 'lista addi');
igual(a.compras.map((c) => [c.nombre, c.valor, c.falta]), [['Tienda Uno', 175000, 175000], ['Tienda Dos', 79600, 70565], ['Tienda Tres', 100000, 67907]], 'compras de la lista');
const d = leerCaptura(detalle, hoy);
igual(d.compras, [{ nombre: 'Tienda Tres', valor: 100000, cuotas_total: 3, cuotas_pagadas: 1, falta: 67907 }], 'detalle');
igual(leerCaptura(sinAbono, hoy).compras[0].cuotas_pagadas, 0, '$O se lee como $0');
const s = leerCaptura(siste, hoy);
igual([s.entidad, s.cuota, s.proximo_pago], ['Sistecrédito', 103437, '2027-01-06'], 'sistecrédito');
igual(s.compras, [{ nombre: 'Zapatería Centro 16', valor: 370400, cuotas_total: 4, cuotas_pagadas: 0, falta: 413748 }], 'sistecrédito compra');
const j = juntarCapturas([leerCaptura(detalleBajado, hoy), a, d, leerCaptura(sinAbono, hoy)].map((x) => x));
igual(j.compras.map((c) => [c.nombre, c.cuotas_total, c.cuotas_pagadas]), [['Tienda Uno', 4, 0], ['Tienda Dos', null, null], ['Tienda Tres', 3, 1]], 'juntar');
igual(leerFechaTexto('01 de ene.', hoy), '2027-01-01', 'fecha sin año');
igual(leerFechaTexto('15 de dic.', hoy), '2026-12-15', 'fecha sin año este mes');
igual(leerFechaTexto('1de nov. de 2026', hoy), '2026-11-01', 'fecha pegada');
console.log(`${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
