// Pruebas del lector con mensajes reales. Ejecutar: node pruebas/lector.test.mjs
import { leerMensaje, leerMonto, sugerir, normalizarClave } from '../js/lector.js';
import assert from 'node:assert/strict';

const casos = [
  ['Bancolombia: Compraste $3.900,00 en DLO*GOOGLE GOOGLEONE con tu T.Deb *1111, el 08/12/2026 a las 01:31. Si tienes dudas, encuentranos aqui: 6045109095 o 018000931987. Estamos cerca.',
    { tipo: 'gasto', subtipo: 'compra', monto: 3900, contraparte: 'DLO*GOOGLE GOOGLEONE', fecha: '2026-12-08T01:31:00-05:00' }],
  ['Bancolombia: Compraste $12.410,00 en TIENDAS ARA con tu T.Deb *1111, el 07/12/2026 a las 18:07. Si tienes dudas, encuentranos aqui: 6045109095 o 018000931987. Estamos cerca.',
    { tipo: 'gasto', monto: 12410, contraparte: 'TIENDAS ARA', fecha: '2026-12-07T18:07:00-05:00' }],
  ['Bancolombia: Compraste $66.800,00 en DROGUERIA FARMAKARIN con tu T.Deb *1111, el 07/12/2026 a las 09:21. Si tienes dudas, encuentranos aqui: 6045109095 o 018000931987. Estamos cerca.',
    { tipo: 'gasto', monto: 66800, contraparte: 'DROGUERIA FARMAKARIN' }],
  ['Bancolombia: Transferiste $15,500 desde tu cuenta *2222 a la cuenta *90000000001 el 07/12/2026 a las 09:30. ¿Dudas? Llamanos al 018000931987. Estamos cerca.',
    { tipo: 'gasto', subtipo: 'transferencia', monto: 15500, contraparte: 'Cuenta *90000000001', pregunta: true, fecha: '2026-12-07T09:30:00-05:00' }],
  ['Bancolombia: ANA, transferiste $13,000.00 a la llave @3000000001 desde tu cuenta *2222 a PEDRO PABLO RUIZ GOMEZ el 06/12/26 a las 12:53. Con Bre-b es de una y gratis. Dudas al 018000912345.',
    { tipo: 'gasto', subtipo: 'transferencia', monto: 13000, contraparte: 'PEDRO PABLO RUIZ GOMEZ', pregunta: true, fecha: '2026-12-06T12:53:00-05:00' }],
  ['Bancolombia: Transferiste $70,000.00 desde tu cuenta *2222 a la cuenta *3000000002 el 05/12/26 a las 15:18. ¿Dudas? Llamanos al 018000931987. Estamos cerca.',
    { tipo: 'gasto', monto: 70000, contraparte: 'Cuenta *3000000002' }],
  ['Tu compra del paquete de $35.000 30 dias 30GB  Win Sports Prime Video Movil fue exitosa! Puedes seguir comprando en el *611#, *260 o en clarodigital.co/PagoDigital',
    { estado: 'ignorado' }],
  ['Bancolombia: Compraste $29.900,00 en CapCut con tu T.Deb *1111, el 05/12/2026 a las 00:03. Si tienes dudas, encuentranos aqui: 6045109095 o 018000931987. Estamos cerca.',
    { monto: 29900, contraparte: 'CapCut' }],
  ['Bancolombia: Compraste $41.350,00 en EPC*EPIC GAMES STORE con tu T.Deb *1111, el 30/11/2026 a las 20:50. Si tienes dudas, encuentranos aqui: 6045109095 o 018000931987. Estamos cerca.',
    { monto: 41350, contraparte: 'EPC*EPIC GAMES STORE', fecha: '2026-11-30T20:50:00-05:00' }],
  ['Bancolombia: Recargaste 35,000.00 a Saldo desde tu cuenta *2222 el 03/12/2026 13:57 ¿Dudas? Llama al 018000945555 y las resolvemos.',
    { tipo: 'gasto', subtipo: 'recarga', monto: 35000, contraparte: 'Recarga celular', fecha: '2026-12-03T13:57:00-05:00' }],
  ['Bancolombia: ANA, recibiste una transferencia de MARIO LOPEZ RESTREPO por $215,000.00 en tu cuenta *2222 conectada a la llave 1000000000 el 05/12/26 a las 06:23. Con llaves es de una y gratis. Dudas al 018000912345.',
    { tipo: 'ingreso', subtipo: 'transferencia', monto: 215000, contraparte: 'MARIO LOPEZ RESTREPO', pregunta: false, fecha: '2026-12-05T06:23:00-05:00' }],
  ['Bancolombia: Recibiste una consignacion por $735,000 desde el corresponsal MULTIPAGAS RIOSUCIO en RIOSUCIO, el 01/12/26 17:16. Si tienes dudas, llamanos: 018000931987. A tu lado siempre.',
    { tipo: 'ingreso', subtipo: 'consignacion', monto: 735000, contraparte: 'Consignación · MULTIPAGAS RIOSUCIO en RIOSUCIO', fecha: '2026-12-01T17:16:00-05:00' }],
  ['Bancolombia: ANA, recibiste una transferencia de CAMILA ANDREA ROJAS PEREZ por $320,000.00 en tu cuenta *2222 conectada a la llave 1000000000 el 30/11/26 a las 11:35. Con llaves es de una y gratis. Dudas al 018000912345.',
    { tipo: 'ingreso', monto: 320000, contraparte: 'CAMILA ANDREA ROJAS PEREZ' }],
  ['Bancolombia: Pagaste $56,763.00 a Empocaldas desde tu producto *2222 el 17/11/2026 13:09. ¿Dudas? Llamanos al 6045109095. Estamos cerca',
    { tipo: 'gasto', subtipo: 'pago', monto: 56763, contraparte: 'Empocaldas', fecha: '2026-11-17T13:09:00-05:00' }],
  ['Bancolombia: Pagaste $50,000.00 a P A ADDI desde tu producto 2222 el 30/11/2026 21:06:58. ¿Dudas? Llamanos al 6045109095. Estamos cerca',
    { tipo: 'gasto', subtipo: 'pago', monto: 50000, contraparte: 'P A ADDI', fecha: '2026-11-30T21:06:00-05:00' }],
  ['Bancolombia: Pagaste $56,704.00 a Efigas gas natu desde tu producto *2222 el 16/11/2026 06:06. ¿Dudas? Llamanos al 6045109095. Estamos cerca',
    { tipo: 'gasto', monto: 56704, contraparte: 'Efigas gas natu' }],
  ['Bancolombia: Retiraste $220,000 en nuestro corresponsal MULTIPAGAS RIOSUCIO en RIOSUCIO, el 01/12/26 a las 08:57. Si tienes dudas, hablemos: 018000931987. A tu lado siempre.',
    { tipo: 'gasto', subtipo: 'retiro', monto: 220000, contraparte: 'Retiro · MULTIPAGAS RIOSUCIO en RIOSUCIO', pregunta: true, fecha: '2026-12-01T08:57:00-05:00' }],
  // Un mensaje inventado con formato desconocido → debe quedar "por revisar", sin perderse.
  ['Bancolombia: Te informamos un movimiento por $48.000 en tu cuenta *2222 el 02/12/2026 a las 10:00.',
    { estado: 'revisar', monto: 48000, fecha: '2026-12-02T10:00:00-05:00' }],
];

let ok = 0;
for (const [texto, esperado] of casos) {
  const r = leerMensaje(texto);
  try {
    if (!esperado.estado) assert.equal(r.estado, 'por_clasificar', 'estado');
    for (const [k, v] of Object.entries(esperado)) assert.deepEqual(r[k], v, k);
    ok++;
    console.log('✅', (r.tipo || r.estado).padEnd(8), String(r.monto ?? '').padStart(7), '·', r.contraparte ?? '(ignorado/revisar)');
  } catch (e) {
    console.log('❌', texto.slice(0, 70), '\n   ', e.message, '\n   obtenido:', JSON.stringify(r));
  }
}

// Montos en todos los formatos
assert.equal(leerMonto('$1.234.567,89'), 1234567.89);
assert.equal(leerMonto('$1,234,567.89'), 1234567.89);
assert.equal(leerMonto('$15,500'), 15500);
assert.equal(leerMonto('3.900'), 3900);
// Aprendizaje
const reglas = [{ clave: 'CHEC', categoria_id: 1 }, { clave: normalizarClave('TIENDAS ARA'), categoria_id: 2 }];
assert.equal(sugerir('Tiendas Ara', reglas).categoria_id, 2);
assert.equal(sugerir('CHEC ESP', reglas).categoria_id, 1);
assert.equal(sugerir('CHECHO', reglas), null);

console.log(`\n${ok}/${casos.length} mensajes leídos correctamente`);
if (ok !== casos.length) process.exit(1);
assert.equal(sugerir('EPC*EPIC GAMES STORE', [{ clave: 'EPIC GAMES', categoria_id: 9 }]).categoria_id, 9);
assert.equal(sugerir('DLO*GOOGLE GOOGLEONE', [{ clave: 'GOOGLEONE', categoria_id: 7 }]).categoria_id, 7);
console.log('✅ sugerencias');
