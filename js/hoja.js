// ─────────────────────────────────────────────────────────────
//  HOJA "PENDIENTES" EN GOOGLE SHEETS
//  La app copia sola un resumen (lo que falta clasificar, pagos y cobros
//  pendientes, últimos movimientos) a UNA hoja de Google Sheets en tu Drive,
//  para que otras herramientas (ej: Claude) puedan leerla y avisarte.
//  Siempre es la MISMA hoja: cada copia reemplaza el contenido anterior.
// ─────────────────────────────────────────────────────────────
export const NOMBRE_HOJA = 'Mis cuentas - Pendientes';
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TIPO_SHEETS = 'application/vnd.google-apps.spreadsheet';

// d = datos ya calculados por la app (ver datosHoja en app.js).
export function armarHoja(XLSX, d) {
  const libro = XLSX.utils.book_new();
  const hoja = (filas, anchos, nombre, vacio) => {
    const h = XLSX.utils.json_to_sheet(filas.length ? filas : [{ '': vacio }]);
    h['!cols'] = anchos.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(libro, h, nombre);
  };
  const r = d.resumen;
  hoja([
    { Dato: 'Actualizado (hora Colombia)', Valor: r.actualizado },
    { Dato: 'Movimientos sin clasificar', Valor: r.sinClasificar },
    { Dato: 'Ingresos sin clasificar', Valor: r.ingresosSin },
    { Dato: 'Gastos sin clasificar', Valor: r.gastosSin },
    { Dato: 'Pagos vencidos', Valor: r.vencidos },
    { Dato: 'Pagos de hoy a 7 días', Valor: r.proximos7 },
    { Dato: 'Personas que te deben (con saldo)', Valor: r.personasDeben },
    { Dato: 'Total que te deben', Valor: r.totalTeDeben },
    { Dato: 'Saldo disponible', Valor: r.saldo ?? '' },
    { Dato: 'Último SMS del banco', Valor: r.ultimoSms || '' },
    { Dato: 'Nota', Valor: 'Se actualiza cuando abres la app Mis cuentas. Los SMS que lleguen con la app cerrada aparecen aquí la próxima vez que la abras.' },
  ], [34, 60], 'Resumen');
  hoja(d.sinClasificar, [18, 9, 12, 32, 18], 'Sin clasificar', 'Todo está clasificado ✓');
  hoja(d.pagos, [12, 26, 12, 16, 12], 'Pagos pendientes', 'No hay pagos pendientes');
  hoja(d.teDeben, [22, 12, 12, 14, 18], 'Te deben', 'Nadie te debe');
  hoja(d.deudas, [22, 12, 12, 14], 'Deudas', 'Sin deudas');
  hoja(d.movimientos, [18, 9, 12, 32, 24, 14, 16], 'Movimientos', 'Sin movimientos');
  return libro;
}

// Sube la hoja como Google Sheets (no como Excel). Si ya existe la reemplaza; si no (o la borraste), la crea.
// Devuelve el id de la hoja.
export async function subirHoja(blob, token, idHoja, f = fetch) {
  const auth = { Authorization: 'Bearer ' + token };
  const revisar = async (r) => {
    if (r.status === 401) throw new Error('permiso-vencido');
    if (!r.ok) throw new Error(`Google Drive respondió ${r.status}`);
    return r.json();
  };
  let id = idHoja;
  if (id) {
    const r = await f(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,trashed`, { headers: auth });
    if (r.status === 401) throw new Error('permiso-vencido');
    if (!r.ok || (await r.json()).trashed) id = null;
  }
  if (!id) {
    const q = encodeURIComponent(`name='${NOMBRE_HOJA}' and mimeType='${TIPO_SHEETS}' and trashed=false`);
    id = (await revisar(await f(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`, { headers: auth }))).files?.[0]?.id || null;
  }
  if (id) {
    const r = await f(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media&fields=id`, {
      method: 'PATCH', headers: { ...auth, 'Content-Type': TIPO_XLSX }, body: blob,
    });
    if (r.ok) return (await r.json()).id;
    if (r.status === 401) throw new Error('permiso-vencido');
    // Si Google no deja reemplazar el contenido, se crea una nueva y la vieja va a la papelera.
    const nueva = await crear(blob, auth, f, revisar);
    await f(`https://www.googleapis.com/drive/v3/files/${id}`, { method: 'PATCH', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }).catch(() => {});
    return nueva;
  }
  return crear(blob, auth, f, revisar);
}

async function crear(blob, auth, f, revisar) {
  const limite = 'mis-cuentas-' + Date.now();
  const cuerpo = new Blob([
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify({ name: NOMBRE_HOJA, mimeType: TIPO_SHEETS }),
    `\r\n--${limite}\r\nContent-Type: ${TIPO_XLSX}\r\n\r\n`, blob, `\r\n--${limite}--`,
  ]);
  return (await revisar(await f('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', headers: { ...auth, 'Content-Type': `multipart/related; boundary=${limite}` }, body: cuerpo,
  }))).id;
}
