import { subirHoja, NOMBRE_HOJA } from '../js/hoja.js';
let ok = 0, mal = 0;
const igual = (a, b, n) => { const s = JSON.stringify(a) === JSON.stringify(b); s ? ok++ : (mal++, console.log('✗', n, '→', a, 'esperaba', b)); };
const falso = (respuestas) => { const pedidas = []; const f = async (url, op = {}) => { pedidas.push([op.method || 'GET', url]); const r = respuestas.shift(); return { ok: r.status < 300, status: r.status, json: async () => r.json }; }; f.pedidas = pedidas; return f; };
// Nueva: no hay id ni hoja con ese nombre → crea como Google Sheets
let f = falso([{ status: 200, json: { files: [] } }, { status: 200, json: { id: 'N1' } }]);
igual(await subirHoja(new Blob(['x']), 'T', null, f), 'N1', 'crea');
igual(f.pedidas[1][0] === 'POST' && f.pedidas[1][1].includes('uploadType=multipart'), true, 'multipart');
igual(decodeURIComponent(f.pedidas[0][1]).includes(NOMBRE_HOJA), true, 'busca por nombre');
// Existe: reemplaza contenido
f = falso([{ status: 200, json: { id: 'A', trashed: false } }, { status: 200, json: { id: 'A' } }]);
igual(await subirHoja(new Blob(['x']), 'T', 'A', f), 'A', 'reemplaza');
igual(f.pedidas[1][0], 'PATCH', 'patch');
// Si no deja reemplazar: crea nueva y manda la vieja a la papelera
f = falso([{ status: 200, json: { id: 'A', trashed: false } }, { status: 400, json: {} }, { status: 200, json: { id: 'B' } }, { status: 200, json: {} }]);
igual(await subirHoja(new Blob(['x']), 'T', 'A', f), 'B', 'recrea');
// Permiso vencido
let err = null;
try { await subirHoja(new Blob(['x']), 'T', 'A', falso([{ status: 401, json: {} }])); } catch (e) { err = e.message; }
igual(err, 'permiso-vencido', '401');
console.log(`${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
