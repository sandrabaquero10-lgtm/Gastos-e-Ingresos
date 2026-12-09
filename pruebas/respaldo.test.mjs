import { subirADrive } from '../js/respaldo.js';
let ok = 0, mal = 0;
const igual = (a, b, n) => { const s = JSON.stringify(a) === JSON.stringify(b); s ? ok++ : (mal++, console.log('✗', n, '→', JSON.stringify(a), 'esperaba', JSON.stringify(b))); };
// Google Drive de mentiras
function drive(archivos) {
  const llamadas = [];
  const f = async (url, op = {}) => {
    const metodo = op.method || 'GET';
    llamadas.push(metodo + ' ' + url.replace('https://www.googleapis.com', '').split('?')[0]);
    const json = (x) => ({ ok: true, status: 200, json: async () => x });
    let m;
    if (metodo === 'GET' && (m = /files\/([^?]+)\?/.exec(url))) {
      const a = archivos.find((x) => x.id === m[1]);
      return a ? json({ id: a.id, trashed: !!a.trashed }) : { ok: false, status: 404, json: async () => ({}) };
    }
    if (metodo === 'GET') return json({ files: archivos.filter((x) => !x.trashed).map((x) => ({ id: x.id })) });
    if (metodo === 'PATCH') { const id = /files\/([^?]+)\?/.exec(url)[1]; archivos.find((x) => x.id === id).version++; return json({ id }); }
    if (metodo === 'POST') { archivos.push({ id: 'nuevo', version: 1 }); return json({ id: 'nuevo' }); }
  };
  return { f, llamadas, archivos };
}
const blob = new Blob(['x']);
let d = drive([]);
igual(await subirADrive(blob, 't', null, d.f), 'nuevo', 'primera vez: crea');
igual(d.archivos.length, 1, 'un archivo');
igual(await subirADrive(blob, 't', 'nuevo', d.f), 'nuevo', 'segunda: mismo archivo');
igual([d.archivos.length, d.archivos[0].version], [1, 2], 'reemplazó, no duplicó');
d = drive([{ id: 'viejo', version: 1 }]);
igual(await subirADrive(blob, 't', null, d.f), 'viejo', 'sin id guardado: lo encuentra por nombre y lo reemplaza');
d = drive([{ id: 'borrado', version: 1, trashed: true }]);
igual(await subirADrive(blob, 't', 'borrado', d.f), 'nuevo', 'si lo botaste a la papelera, crea otro');
console.log(`${ok} bien, ${mal} mal`);
process.exit(mal ? 1 : 0);
