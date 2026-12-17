// ─────────────────────────────────────────────────────────────
//  GOOGLE CALENDAR · cuenta las citas (ej: sesiones con la psicóloga)
//  Permiso de SOLO LECTURA de los eventos: la app no puede crear, cambiar ni borrar nada.
// ─────────────────────────────────────────────────────────────
import { normalizarClave } from './lector.js';

export const ALCANCE_CALENDARIO = 'https://www.googleapis.com/auth/calendar.events.readonly';

// ¿Es una de las citas que buscamos? Lo que escribiste puede ser:
//  · un correo (ej: psicologa@gmail.com) → la cita la mandó o la organiza esa persona
//  · una palabra del título (sin importar tildes ni mayúsculas)
// Puedes poner varias separadas por coma: basta con que una coincida.
export const coincideCita = (titulo, palabra, correos = []) => String(palabra || '').split(',').some((parte) => {
  const t = parte.trim();
  if (t.includes('@')) return correos.some((c) => String(c || '').toLowerCase() === t.toLowerCase());
  const p = normalizarClave(t);
  return !!p && ` ${normalizarClave(titulo)} `.includes(` ${p}`);
});
const correosDe = (e) => [e.organizer?.email, e.creator?.email, ...(e.attendees || []).filter((a) => !a.self).map((a) => a.email)];

// Citas entre dos fechas (ISO) que coincidan (por palabra o por correo). No cuenta las canceladas ni las que rechazaste.
// Devuelve [{ id, inicio, titulo }] ordenadas.
export async function buscarCitas(token, palabra, desde, hasta, f = fetch) {
  const citas = [];
  let pagina = '';
  for (let i = 0; i < 10; i++) {
    const q = new URLSearchParams({ timeMin: desde, timeMax: hasta, singleEvents: 'true', orderBy: 'startTime', maxResults: '250' }); // se filtra aquí (con o sin tildes)
    if (pagina) q.set('pageToken', pagina);
    const r = await f(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, { headers: { Authorization: 'Bearer ' + token } });
    if (r.status === 403) throw new Error('Google Calendar no está activado en tu proyecto de Google Cloud (o no diste el permiso).');
    if (!r.ok) throw new Error(`Google Calendar respondió ${r.status}`);
    const datos = await r.json();
    for (const e of datos.items || []) {
      if (e.status === 'cancelled') continue;
      if ((e.attendees || []).some((a) => a.self && a.responseStatus === 'declined')) continue;
      if (!coincideCita(e.summary || '', palabra, correosDe(e))) continue;
      const inicio = e.start?.dateTime || (e.start?.date ? e.start.date + 'T12:00:00-05:00' : null);
      if (inicio) citas.push({ id: e.id, inicio, titulo: e.summary || '' });
    }
    pagina = datos.nextPageToken;
    if (!pagina) break;
  }
  return citas.sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio));
}
