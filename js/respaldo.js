// ─────────────────────────────────────────────────────────────
//  COPIA DE SEGURIDAD · Un Excel con todos tus datos, que se guarda
//  en tu Google Drive (siempre el MISMO archivo: cada copia reemplaza
//  la anterior) o se descarga al celular.
// ─────────────────────────────────────────────────────────────
export const NOMBRE_ARCHIVO = 'Mis cuentas - copia de seguridad.xlsx';
const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TROZO = 30000; // una celda de Excel aguanta máximo 32.767 letras

// Arma el libro de Excel: hojas legibles + una hoja "_datos" con TODO en formato exacto (para restaurar).
export function armarLibro(XLSX, d) {
  const cat = (id) => d.categorias.find((c) => c.id === id);
  const deuda = (id) => d.deudas.find((x) => x.id === id);
  const libro = XLSX.utils.book_new();
  const hoja = (filas, anchos, nombre) => {
    const h = XLSX.utils.json_to_sheet(filas.length ? filas : [{ '': 'Sin datos' }]);
    h['!cols'] = anchos.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(libro, h, nombre);
  };
  hoja(d.movimientos.map((m) => ({
    Fecha: m.fecha || m.creado_en, Tipo: m.subtipo === 'saldo_inicial' ? 'Saldo inicial' : m.tipo || '', Subtipo: m.subtipo || '',
    Monto: Number(m.monto) || 0, Descripción: m.contraparte || '', 'Personal/Trabajo': m.ambito || '',
    Categoría: cat(m.categoria_id)?.nombre || '', Deuda: m.deuda_id ? deuda(m.deuda_id)?.nombre || '' : '',
    Nota: m.nota || '', Estado: m.estado, 'Mensaje original': m.texto_original || '',
  })), [22, 10, 14, 12, 30, 14, 22, 14, 24, 14, 60], 'Movimientos');
  const deudas = d.deudas.filter((x) => x.tipo !== 'servicio');
  hoja(deudas.map((x) => ({
    Nombre: x.nombre, Tipo: x.tipo === 'me_deben' ? 'Me debe' : x.tipo === 'ahorro' ? 'Ahorro (meta)' : x.tipo, 'Debías (base)': Number(x.saldo) || 0, Desde: x.saldo_desde,
    Cuota: Number(x.cuota) || '', 'Próximo pago': x.proximo_pago || '', 'Cómo sale en el SMS': (x.claves || []).join(', '),
  })), [20, 10, 14, 22, 12, 14, 24], 'Deudas');
  hoja(d.compras.map((c) => ({
    Deuda: deuda(c.deuda_id)?.nombre || '', Compra: c.nombre, Valor: Number(c.valor) || '', Cuotas: c.cuotas_total, Pagadas: c.cuotas_pagadas,
  })), [18, 28, 12, 8, 8], 'Compras a cuotas');
  hoja(d.deudas.filter((x) => x.tipo === 'servicio').map((x) => ({
    Servicio: x.nombre, 'Próximo pago': x.proximo_pago || '', 'Fecha calculada': x.estimado ? 'Sí' : 'No', 'Cómo sale en el SMS': (x.claves || []).join(', '),
  })), [20, 14, 14, 24], 'Servicios');
  hoja(d.categorias.map((c) => ({ Nombre: c.nombre, Ámbito: c.ambito, Tipo: c.tipo, Ícono: c.icono, Activa: c.activa ? 'Sí' : 'No' })), [26, 10, 10, 6, 8], 'Categorías');
  // Todo exacto, para poder restaurar.
  const json = JSON.stringify({ version: 1, hecho: new Date().toISOString(), ...d });
  const filas = [];
  for (let i = 0; i < json.length; i += TROZO) filas.push({ datos: json.slice(i, i + TROZO) });
  const h = XLSX.utils.json_to_sheet(filas);
  XLSX.utils.book_append_sheet(libro, h, '_datos');
  return libro;
}

// Lee la hoja "_datos" de una copia (para restaurar).
export function leerRespaldo(XLSX, libro) {
  const h = libro.Sheets._datos;
  if (!h) throw new Error('Este archivo no es una copia de seguridad de Mis cuentas.');
  return JSON.parse(XLSX.utils.sheet_to_json(h).map((f) => f.datos).join(''));
}

// ── Google Drive ──
// Permiso "drive.file": la app SOLO puede ver los archivos que ella misma creó (no el resto de tu Drive).
const ALCANCE = 'https://www.googleapis.com/auth/drive.file';

function cargarGoogle() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((ok, falla) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = ok; s.onerror = () => falla(new Error('No se pudo conectar con Google. Revisa tu internet.'));
    document.head.append(s);
  });
}
export const prepararGoogle = (clientId) => (clientId ? cargarGoogle().catch(() => {}) : Promise.resolve());

// El permiso de Google dura ~1 hora: se guarda en este celular para no pedirlo a cada rato.
const CLAVE_TOKEN = 'mis-cuentas-google';
function guardarToken(alcance, token, segundos) {
  try {
    const t = JSON.parse(localStorage.getItem(CLAVE_TOKEN) || '{}');
    t[alcance] = { token, vence: Date.now() + (segundos - 120) * 1000 };
    localStorage.setItem(CLAVE_TOKEN, JSON.stringify(t));
  } catch { /* sin espacio: no pasa nada */ }
}
export function tokenGuardado(alcance = ALCANCE) {
  try {
    const t = JSON.parse(localStorage.getItem(CLAVE_TOKEN) || '{}')[alcance];
    return t && t.vence > Date.now() ? t.token : null;
  } catch { return null; }
}
export function olvidarToken(alcance = ALCANCE) {
  try { const t = JSON.parse(localStorage.getItem(CLAVE_TOKEN) || '{}'); delete t[alcance]; localStorage.setItem(CLAVE_TOKEN, JSON.stringify(t)); } catch { /* nada */ }
}

// Pide permiso a Google (la primera vez sale la ventanita de tu cuenta de Google).
export async function pedirPermiso(clientId, alcance = ALCANCE) {
  await cargarGoogle();
  return new Promise((ok, falla) => {
    const cliente = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: alcance,
      callback: (r) => {
        if (r.error) return falla(new Error('Google no dio permiso: ' + r.error));
        guardarToken(alcance, r.access_token, Number(r.expires_in) || 3600);
        ok(r.access_token);
      },
      error_callback: (e) => falla(new Error(e?.type === 'popup_closed' ? 'Cerraste la ventana de Google.' : 'No se pudo conectar con Google.')),
    });
    cliente.requestAccessToken({ prompt: '' });
  });
}

// Sube la copia: si ya existe (idArchivo o por nombre) la REEMPLAZA; si no, la crea. Devuelve el id del archivo.
export async function subirADrive(blob, token, idArchivo, f = fetch) {
  const auth = { Authorization: 'Bearer ' + token };
  const revisar = async (r) => { if (!r.ok) throw new Error(`Google Drive respondió ${r.status}`); return r.json(); };
  let id = idArchivo;
  if (id) {
    const r = await f(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,trashed`, { headers: auth });
    if (!r.ok || (await r.json()).trashed) id = null; // la borraste del Drive: se crea otra
  }
  if (!id) {
    const q = encodeURIComponent(`name='${NOMBRE_ARCHIVO}' and trashed=false`);
    const r = await revisar(await f(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`, { headers: auth }));
    id = r.files?.[0]?.id || null;
  }
  if (id) {
    await revisar(await f(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media&fields=id`, {
      method: 'PATCH', headers: { ...auth, 'Content-Type': TIPO_XLSX }, body: blob,
    }));
    return id;
  }
  const cuerpo = new FormData();
  cuerpo.append('metadata', new Blob([JSON.stringify({ name: NOMBRE_ARCHIVO, mimeType: TIPO_XLSX })], { type: 'application/json' }));
  cuerpo.append('file', blob);
  const r = await revisar(await f('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST', headers: auth, body: cuerpo,
  }));
  return r.id;
}
