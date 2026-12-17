import { buscarCitas, coincideCita } from '../js/calendario.js';
let ok = 0, mal = 0;
const igual = (a, b, n) => { const s = JSON.stringify(a) === JSON.stringify(b); s ? ok++ : (mal++, console.log('✗', n, '→', a, 'esperaba', b)); };
igual(coincideCita('Sesión de Psicología', 'psicologia'), true, 'sin tildes');
igual(coincideCita('Cita psicóloga Marta', 'Marta'), true, 'por nombre');
igual(coincideCita('Martes de yoga', 'marta'), false, 'no confunde');
igual(coincideCita('Sesión', 'yuli@correo.com', ['YULI@correo.com']), true, 'por correo');
igual(coincideCita('Sesión', 'yuli@correo.com', ['otra@correo.com']), false, 'otro correo no');
igual(coincideCita('Algo', 'Sesion Yulieth, yuli@correo.com', ['yuli@correo.com']), true, 'palabra o correo');
igual(coincideCita('Sesión Yulieth', 'Sesion Yulieth, yuli@correo.com', []), true, 'palabra o correo (título)');
const eventos = [
  { id: 'a', summary: 'Sesión psicología', start: { dateTime: '2026-12-15T17:00:00-05:00' } },
  { id: 'b', summary: 'Sesión psicología', status: 'cancelled', start: { dateTime: '2026-12-18T17:00:00-05:00' } },
  { id: 'c', summary: 'Sesión psicología', attendees: [{ self: true, responseStatus: 'declined' }], start: { dateTime: '2026-12-20T17:00:00-05:00' } },
  { id: 'd', summary: 'Almuerzo', start: { dateTime: '2026-12-16T12:00:00-05:00' } },
  { id: 'e', summary: 'Psicología', start: { date: '2026-12-11' } },
  { id: 'f', summary: 'Cita', organizer: { email: 'doc@x.com' }, start: { dateTime: '2026-12-19T10:00:00-05:00' } },
];
let pedidas = [];
const falso = async (url, op) => { pedidas.push([url, op.headers.Authorization]); return { ok: true, status: 200, json: async () => ({ items: eventos }) }; };
const r = await buscarCitas('TOK', 'psicologia', '2026-12-01T00:00:00Z', '2027-02-01T00:00:00Z', falso);
igual(r.map((c) => c.id), ['e', 'a'], 'filtra canceladas, rechazadas y otras; ordena');
igual((await buscarCitas('TOK', 'doc@x.com', 'a', 'b', falso)).map((c) => c.id), ['f'], 'busca por quien la manda');
igual(pedidas[0][1], 'Bearer TOK', 'manda el permiso');
igual(pedidas[0][0].includes('calendars/primary/events') && pedidas[0][0].includes('singleEvents=true'), true, 'url');
let err = null;
try { await buscarCitas('T', 'x', 'a', 'b', async () => ({ ok: false, status: 403 })); } catch (e) { err = e.message; }
igual(/no está activado/.test(err), true, 'error 403 claro');
console.log(`${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
