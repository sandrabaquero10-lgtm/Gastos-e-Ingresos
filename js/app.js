// ─────────────────────────────────────────────────────────────
//  MIS CUENTAS · La app (pantallas e interacción)
// ─────────────────────────────────────────────────────────────
import { crearDatos } from './datos.js';
import { leerMensaje, normalizarClave, sugerir } from './lector.js';

const $ = (sel, el = document) => el.querySelector(sel);
const raiz = $('#app');

const est = {
  datos: null,
  vista: 'bandeja',
  mes: null,         // se define al iniciar
  filtro: 'todos',
  categorias: [],
  reglas: [],
  movimientos: [],
  notas: {},        // notas escritas en la bandeja antes de guardar
  ambitoTarjeta: {}, // ámbito elegido en cada tarjeta de la bandeja
};

// ── Utilidades de formato ──
const fmtPesos = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 });
const pesos = (n) => fmtPesos.format(Math.round(n || 0)).replace(/\s/g, ' ');
const TZ = 'America/Bogota';
const fmtDia = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ });
const fmtCorta = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: TZ });
const fmtHora = new Intl.DateTimeFormat('es-CO', { hour: 'numeric', minute: '2-digit', timeZone: TZ });
const fmtMes = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: TZ });
const partesBogota = (d) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date(d)).map((p) => [p.type, p.value]));
function mesDe(d) { const p = partesBogota(d); return `${p.year}-${p.month}`; }
function diaDe(d) { const p = partesBogota(d); return `${p.year}-${p.month}-${p.day}`; }
function aInputFecha(d) { const p = partesBogota(d); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; }
function deInputFecha(v) { return v ? new Date(v + ':00-05:00').toISOString() : new Date().toISOString(); }
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fechaMov = (m) => m.fecha || m.creado_en;
const categoria = (id) => est.categorias.find((c) => c.id === id);
const pendientes = () => est.movimientos.filter((m) => m.estado === 'por_clasificar' || m.estado === 'revisar');

// ── Saldo actual ──
// El saldo inicial se guarda como un movimiento especial que NO cuenta en los reportes.
// Saldo actual = saldo inicial + ingresos − gastos registrados después de esa fecha.
const esSaldo = (m) => m.subtipo === 'saldo_inicial';
// "Entre mis cuentas" (ej: pasar plata a Nequi): mueve el saldo pero NO cuenta como gasto ni ingreso.
const esInterno = (m) => m.subtipo === 'entre_cuentas';
const SUBTIPOS_INTERNOS = ['transferencia', 'consignacion', 'entre_cuentas'];
const movReales = () => est.movimientos.filter((m) => !esSaldo(m) && m.estado !== 'nuevo');
const saldoInicial = () => est.movimientos.find(esSaldo);
function saldoActual() {
  const base = saldoInicial();
  if (!base) return null;
  const desde = new Date(base.fecha).getTime();
  let total = Number(base.monto) || 0;
  for (const m of movReales()) {
    if (!m.tipo || !m.monto || new Date(fechaMov(m)).getTime() < desde) continue;
    total += (m.tipo === 'ingreso' ? 1 : -1) * Number(m.monto);
  }
  return total;
}

function tarjetaSaldo() {
  const base = saldoInicial();
  if (!base) {
    return `
      <section class="saldo saldo-vacio">
        <div><small>Saldo actual</small><p>Dile a la app cuánto tienes hoy y llevará tu saldo al día.</p></div>
        <button class="btn btn-primario btn-chico" data-accion="saldo">Agregar saldo</button>
      </section>`;
  }
  const v = saldoActual();
  return `
    <section class="saldo">
      <div>
        <small>Saldo actual</small>
        <b class="${v < 0 ? 'negativo' : ''}">${v < 0 ? '−' : ''}${pesos(Math.abs(v))}</b>
        <p>Desde ${fmtCorta.format(new Date(base.fecha))}: ${pesos(base.monto)} + lo que entró − lo que salió</p>
      </div>
      <button class="btn btn-suave btn-chico" data-accion="saldo">Ajustar</button>
    </section>`;
}

async function ajustarSaldo() {
  const base = saldoInicial();
  const actual = base ? saldoActual() : null;
  const promesa = dialogo({
    titulo: base ? 'Ajustar saldo' : 'Tu saldo actual',
    cuerpo: `
      <p class="ayuda">Escribe cuánto dinero tienes <b>hoy</b> en tu cuenta Bancolombia.
        Puedes verlo en la app del banco. Desde este momento la app sumará lo que entre y restará lo que salga.</p>
      <label class="campo-monto">¿Cuánto tienes hoy?
        <div class="monto-input"><span>$</span><input name="monto" inputmode="numeric" required placeholder="0" value="${actual != null ? Math.round(Math.max(0, actual)).toLocaleString('es-CO') : ''}"></div>
      </label>
      <p class="ayuda">💡 Esto <b>no</b> cuenta como ingreso en tus reportes del mes.</p>`,
    aceptar: 'Guardar saldo',
  });
  const inMonto = dialogo.ultimo.querySelector('[name=monto]');
  inMonto.addEventListener('input', () => {
    const n = inMonto.value.replace(/\D/g, '');
    inMonto.value = n ? Number(n).toLocaleString('es-CO') : '';
  });
  setTimeout(() => inMonto.focus(), 50);
  const r = await promesa;
  if (!r) return;
  const monto = Number(String(r.monto).replace(/\D/g, ''));
  const ahora = new Date(); ahora.setSeconds(0, 0); // al minuto, igual que la hora de los SMS
  const datos = { monto, fecha: ahora.toISOString() };
  if (base) {
    Object.assign(base, await est.datos.actualizarMovimiento(base.id, datos));
  } else {
    est.movimientos.unshift(await est.datos.crearMovimiento({
      ...datos, tipo: 'ingreso', subtipo: 'saldo_inicial', contraparte: 'Saldo inicial',
      estado: 'clasificado', origen: 'manual', pregunta: false,
    }));
  }
  aviso('Saldo guardado');
  pintar();
}
const DIAS_RECORDATORIO = 3;
const viejo = (m) => Date.now() - new Date(m.creado_en).getTime() > DIAS_RECORDATORIO * 864e5;

function aviso(texto, tipo = 'ok') {
  const t = document.createElement('div');
  t.className = `toast toast-${tipo}`;
  t.textContent = texto;
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('visible'));
  setTimeout(() => { t.classList.remove('visible'); setTimeout(() => t.remove(), 300); }, 2600);
}

async function intentar(fn) {
  try { return await fn(); } catch (e) { console.error(e); aviso(e.message || 'Algo salió mal', 'error'); }
}

// ── Inicio ──
async function iniciar() {
  est.mes = mesDe(new Date());
  est.datos = await crearDatos();
  const sesion = await est.datos.sesion();
  if (!sesion) return pantallaEntrar();
  est.correo = sesion.user?.email || '';
  if (huellaActiva()) return pantallaBloqueo();
  await cargar();
}

// ── Desbloqueo con huella (o el bloqueo de pantalla del celular) ──
// Usa el sensor del propio celular mediante WebAuthn. La huella nunca sale del celular.
const LLAVE_HUELLA = 'mis-cuentas-huella';
const huellaActiva = () => !!localStorage.getItem(LLAVE_HUELLA);
const aB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const azar = (n) => crypto.getRandomValues(new Uint8Array(n));

async function huellaDisponible() {
  try {
    return !!(window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch { return false; }
}

async function activarHuella() {
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: azar(32),
    rp: { name: 'Mis cuentas', id: location.hostname },
    user: { id: azar(16), name: est.correo || 'mis-cuentas', displayName: 'Mis cuentas' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
    timeout: 60000,
  } });
  localStorage.setItem(LLAVE_HUELLA, aB64(cred.rawId));
}

async function verificarHuella() {
  await navigator.credentials.get({ publicKey: {
    challenge: azar(32),
    rpId: location.hostname,
    allowCredentials: [{ type: 'public-key', id: deB64(localStorage.getItem(LLAVE_HUELLA)) }],
    userVerification: 'required',
    timeout: 60000,
  } });
}

function pantallaBloqueo() {
  est.bloqueada = true;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  raiz.innerHTML = `
    <main class="entrar">
      <div class="entrar-caja">
        <div class="marca-grande">${logo()}</div>
        <h1>Mis cuentas</h1>
        <p class="sub">Desbloquea para ver tus movimientos.</p>
        <button class="btn btn-primario btn-ancho btn-huella" id="b-huella">
          <svg viewBox="0 0 24 24" class="ico"><path d="M12 11v3a8 8 0 0 1-1.5 4.7M8.5 7.5A5 5 0 0 1 17 11v2.5a12 12 0 0 1-.6 3.8M7 11a5 5 0 0 1 .3-1.7M7 14a11 11 0 0 1-1 4.3M20 13v-2a8 8 0 0 0-13.6-5.7M4 15.5V11a8 8 0 0 1 .5-2.8"/></svg>
          Desbloquear con huella
        </button>
        <p class="error" id="err-huella" hidden></p>
        <button class="enlace" id="b-clave" style="margin-top:18px">Usar contraseña</button>
      </div>
    </main>`;
  const intentarHuella = async () => {
    try {
      await verificarHuella();
      est.bloqueada = false;
      await cargar();
    } catch (e) {
      const p = $('#err-huella');
      if (p) { p.hidden = false; p.textContent = 'No se pudo verificar. Toca el botón para intentar de nuevo.'; }
    }
  };
  $('#b-huella').addEventListener('click', intentarHuella);
  $('#b-clave').addEventListener('click', async () => {
    localStorage.removeItem(LLAVE_HUELLA);
    est.bloqueada = false;
    await est.datos.salir();
    pantallaEntrar();
  });
  intentarHuella();
}

async function cargar() {
  raiz.innerHTML = `<div class="cargando"><div class="punto"></div></div>`;
  const d = await est.datos.cargarTodo();
  Object.assign(est, d);
  await procesarNuevos();
  pintar();
}

// Los SMS llegan "crudos"; aquí se leen con el lector y quedan listos para clasificar.
async function procesarNuevos() {
  const nuevos = est.movimientos.filter((m) => m.estado === 'nuevo');
  for (const m of nuevos) {
    const r = leerMensaje(m.texto_original);
    const cambios = r.estado === 'ignorado'
      ? { estado: 'revisar', pregunta: true }
      : { estado: r.estado, tipo: r.tipo, subtipo: r.subtipo, monto: r.monto, contraparte: r.contraparte,
          fecha: r.fecha || m.creado_en, pregunta: r.pregunta };
    Object.assign(m, await est.datos.actualizarMovimiento(m.id, cambios));
  }
  est.movimientos.sort((a, b) => (fechaMov(b) || '').localeCompare(fechaMov(a) || ''));
}

// ── Pantalla de inicio de sesión ──
function pantallaEntrar() {
  const demo = est.datos.modo === 'demo';
  raiz.innerHTML = `
    <main class="entrar">
      <div class="entrar-caja">
        <div class="marca-grande">${logo()}</div>
        <h1>Mis cuentas</h1>
        <p class="sub">Tus ingresos y gastos, en orden y sin esfuerzo.</p>
        <form id="f-entrar">
          <label>Correo<input name="email" type="email" autocomplete="email" required ${demo ? 'value="demo@ejemplo.co"' : ''}></label>
          <label>Contraseña<input name="clave" type="password" autocomplete="current-password" required ${demo ? 'value="demo"' : ''}></label>
          <button class="btn btn-primario btn-ancho" type="submit">Entrar</button>
          <p class="error" id="err-entrar" hidden></p>
        </form>
        ${demo ? '<p class="nota-demo">Modo demostración: los datos son de ejemplo y se guardan solo en este navegador.</p>' : ''}
      </div>
    </main>`;
  $('#f-entrar').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const btn = e.target.querySelector('button');
    btn.disabled = true; btn.textContent = 'Entrando…';
    try {
      await est.datos.entrar(f.get('email').trim(), f.get('clave'));
      await cargar();
    } catch (err) {
      const p = $('#err-entrar'); p.hidden = false; p.textContent = err.message;
      btn.disabled = false; btn.textContent = 'Entrar';
    }
  });
}

function logo() {
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="14" fill="var(--acento)"/>
    <path d="M14 30.5c2.6 3 6 4.5 10 4.5 5.5 0 9-2.6 9-6.6 0-3.6-2.6-5.3-8.4-6.4-4.2-.8-5.6-1.6-5.6-3.3 0-1.7 1.8-3 4.6-3 2.6 0 4.7 1 6.3 2.8" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M24 9.5v4M24 34.5v4" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></svg>`;
}

// ── Estructura general ──
const VISTAS = [
  { id: 'bandeja', nombre: 'Bandeja', icono: '<path d="M4 13h4l2 3h4l2-3h4M5.5 5h13l1.5 8v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5z"/>' },
  { id: 'movimientos', nombre: 'Movimientos', icono: '<path d="M7 6h13M7 12h13M7 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>' },
  { id: 'resumen', nombre: 'Resumen', icono: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
  { id: 'ajustes', nombre: 'Ajustes', icono: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>' },
];

function pintar() {
  const n = pendientes().length;
  const contenido = { bandeja: vistaBandeja, movimientos: vistaMovimientos, resumen: vistaResumen, ajustes: vistaAjustes }[est.vista]();
  raiz.innerHTML = `
    ${est.datos.modo === 'demo' ? '<div class="franja-demo">Modo demostración · datos de ejemplo</div>' : ''}
    <div class="marco">
      <nav class="nav">
        <div class="nav-marca">${logo()}<span>Mis cuentas</span></div>
        ${VISTAS.map((v) => `
          <button class="nav-item ${est.vista === v.id ? 'activo' : ''}" data-vista="${v.id}">
            <svg viewBox="0 0 24 24" class="ico">${v.icono}</svg>
            <span>${v.nombre}</span>
            ${v.id === 'bandeja' && n ? `<b class="globo">${n}</b>` : ''}
          </button>`).join('')}
      </nav>
      <main class="contenido">${contenido}</main>
    </div>
    <button class="fab" id="fab" aria-label="Agregar movimiento manual">
      <svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg><span>Agregar</span>
    </button>`;
  window.scrollTo({ top: 0 });
}

raiz.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-accion], [data-vista], #fab');
  if (!b) return;
  if (b.dataset.vista) { est.vista = b.dataset.vista; return pintar(); }
  if (b.id === 'fab') return abrirEditor(null);
  const { accion, id } = b.dataset;
  const acciones = {
    ambito: () => { est.ambitoTarjeta[id] = b.dataset.valor; pintar(); },
    clasificar: () => clasificar(id, b.dataset.ambito, Number(b.dataset.cat)),
    editar: () => abrirEditor(est.movimientos.find((m) => m.id === id)),
    original: () => b.closest('.tarjeta').classList.toggle('ver-original'),
    mes: () => { est.mes = desplazarMes(est.mes, Number(b.dataset.paso)); pintar(); },
    filtro: () => { est.filtro = b.dataset.valor; pintar(); },
    exportar: () => exportar(b.dataset.formato, b.dataset.alcance),
    salir: async () => { localStorage.removeItem(LLAVE_HUELLA); await est.datos.salir(); pantallaEntrar(); },
    huella: async () => {
      if (huellaActiva()) {
        localStorage.removeItem(LLAVE_HUELLA);
        aviso('Desbloqueo con huella desactivado');
      } else {
        try { await activarHuella(); aviso('¡Listo! La próxima vez entrarás con tu huella'); }
        catch { return aviso('No se activó la huella. Intenta de nuevo.', 'error'); }
      }
      pintar();
    },
    recargar: () => cargar(),
    'nueva-cat': () => nuevaCategoria(),
    'editar-cat': () => editarCategoria(Number(id)),
    saldo: () => ajustarSaldo(),
    interno: () => marcarInterno(id),
  };
  await intentar(acciones[accion]);
});
raiz.addEventListener('input', (e) => {
  if (e.target.matches('[data-nota]')) est.notas[e.target.dataset.nota] = e.target.value;
});

// ── BANDEJA ──
function vistaBandeja() {
  const lista = pendientes();
  const viejos = lista.filter(viejo).length;
  if (!lista.length) {
    return `
      <header class="cabecera"><h1>Bandeja</h1></header>
      ${tarjetaSaldo()}
      <div class="vacio">
        <div class="vacio-ico">✓</div>
        <h2>Todo al día</h2>
        <p>No tienes movimientos por clasificar. Los nuevos aparecerán aquí automáticamente.</p>
        <button class="btn btn-suave" data-accion="recargar">Buscar nuevos</button>
      </div>`;
  }
  return `
    <header class="cabecera">
      <div><h1>Bandeja</h1><p class="sub">${lista.length} ${lista.length === 1 ? 'movimiento' : 'movimientos'} por clasificar</p></div>
      <button class="btn-icono" data-accion="recargar" aria-label="Actualizar"><svg viewBox="0 0 24 24" class="ico"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg></button>
    </header>
    ${tarjetaSaldo()}
    ${viejos ? `<div class="alerta">⏰ Tienes <b>${viejos}</b> ${viejos === 1 ? 'movimiento' : 'movimientos'} sin clasificar hace más de ${DIAS_RECORDATORIO} días.</div>` : ''}
    <div class="lista-tarjetas">${lista.map(tarjeta).join('')}</div>`;
}

function tarjeta(m) {
  if (m.estado === 'revisar') {
    return `
      <article class="tarjeta tarjeta-revisar">
        <div class="tarjeta-top">
          <span class="etiqueta etiqueta-revisar">Por revisar</span>
          <span class="fecha">${fmtCorta.format(new Date(fechaMov(m)))}</span>
        </div>
        <p class="texto-sms">${esc(m.texto_original)}</p>
        <p class="ayuda">No logré entender este mensaje por completo. Revisa los datos y clasifícalo.</p>
        <button class="btn btn-primario" data-accion="editar" data-id="${m.id}">Completar datos</button>
      </article>`;
  }
  const sug = m.subtipo === 'retiro' ? null : sugerir(m.contraparte, est.reglas);
  const sugInterno = sug && sug.categoria_id == null;
  const catSug = sug && !sugInterno && categoria(sug.categoria_id);
  const puedeSerInterno = SUBTIPOS_INTERNOS.includes(m.subtipo);
  const ambito = est.ambitoTarjeta[m.id] || catSug?.ambito || (m.tipo === 'ingreso' ? 'trabajo' : 'personal');
  const cats = est.categorias.filter((c) => c.activa && c.tipo === m.tipo && c.ambito === ambito);
  const signo = m.tipo === 'ingreso' ? '+' : '−';
  const preguntaTxt = m.subtipo === 'retiro' ? '¿Para qué fue este retiro?' : '¿De qué fue?';
  return `
    <article class="tarjeta">
      <div class="tarjeta-top">
        <span class="etiqueta etiqueta-${m.tipo}">${m.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'}${m.subtipo ? ' · ' + m.subtipo.replace('consignacion', 'consignación') : ''}</span>
        <span class="fecha">${fmtCorta.format(new Date(fechaMov(m)))}${viejo(m) ? ' · <b class="tarde">hace +3 días</b>' : ''}</span>
      </div>
      <div class="tarjeta-cuerpo">
        <h3 class="contraparte">${esc(m.contraparte)}</h3>
        <p class="monto monto-${m.tipo}">${signo}${pesos(m.monto)}</p>
      </div>
      ${sugInterno ? `
        <button class="sugerencia" data-accion="interno" data-id="${m.id}">
          <span class="sug-check">✓</span>
          <span><small>Sugerido</small>🔄 Entre mis cuentas</span>
        </button>` : ''}
      ${catSug ? `
        <button class="sugerencia" data-accion="clasificar" data-id="${m.id}" data-ambito="${catSug.ambito}" data-cat="${catSug.id}">
          <span class="sug-check">✓</span>
          <span><small>Sugerido</small>${catSug.ambito === 'trabajo' ? 'Trabajo' : 'Personal'} · ${esc(catSug.icono)} ${esc(catSug.nombre)}</span>
        </button>` : ''}
      ${m.pregunta ? `<input class="campo-nota" data-nota="${m.id}" placeholder="${preguntaTxt} (ej: almuerzo con cliente)" value="${esc(est.notas[m.id] || '')}">` : ''}
      <div class="selector-ambito">
        ${['personal', 'trabajo'].map((a) => `<button class="seg ${a === ambito ? 'activo' : ''} seg-${a}" data-accion="ambito" data-id="${m.id}" data-valor="${a}">${a === 'trabajo' ? 'Trabajo' : 'Personal'}</button>`).join('')}
      </div>
      <div class="chips">
        ${cats.map((c) => `<button class="chip ${catSug?.id === c.id ? 'chip-sug' : ''}" data-accion="clasificar" data-id="${m.id}" data-ambito="${ambito}" data-cat="${c.id}">${esc(c.icono)} ${esc(c.nombre)}</button>`).join('')}
      </div>
      ${puedeSerInterno && !sugInterno ? `
        <button class="btn-interno" data-accion="interno" data-id="${m.id}">🔄 Es entre mis cuentas <small>(no cuenta como ${m.tipo === 'ingreso' ? 'ingreso' : 'gasto'})</small></button>` : ''}
      <div class="tarjeta-pie">
        <button class="enlace" data-accion="original">Ver mensaje original</button>
        <button class="enlace" data-accion="editar" data-id="${m.id}">Editar</button>
      </div>
      <p class="texto-sms original">${esc(m.texto_original)}</p>
    </article>`;
}

async function clasificar(id, ambito, categoria_id, extra = {}) {
  const m = est.movimientos.find((x) => x.id === id);
  const cambios = { estado: 'clasificado', ambito, categoria_id, ...extra };
  if (est.notas[id] !== undefined) cambios.nota = est.notas[id].trim() || null;
  Object.assign(m, await est.datos.actualizarMovimiento(id, cambios));
  delete est.notas[id]; delete est.ambitoTarjeta[id];
  await aprender(m);
  const c = categoria(categoria_id);
  aviso(`Guardado en ${c ? c.nombre : 'la categoría'}`);
  pintar();
}

async function marcarInterno(id) {
  const m = est.movimientos.find((x) => x.id === id);
  const cambios = { estado: 'clasificado', subtipo: 'entre_cuentas', ambito: null, categoria_id: null };
  if (est.notas[id] !== undefined) cambios.nota = est.notas[id].trim() || null;
  Object.assign(m, await est.datos.actualizarMovimiento(id, cambios));
  delete est.notas[id]; delete est.ambitoTarjeta[id];
  await aprender(m);
  aviso('Guardado como movimiento entre tus cuentas');
  pintar();
}

// La app recuerda: este comercio/persona → este ámbito y categoría
// (o "entre mis cuentas", que se guarda como una regla sin categoría).
async function aprender(m) {
  if (!m.contraparte || m.subtipo === 'retiro' || (!m.categoria_id && !esInterno(m))) return;
  const clave = normalizarClave(m.contraparte);
  if (!clave) return;
  const r = await est.datos.guardarRegla(esInterno(m)
    ? { clave, ambito: 'personal', categoria_id: null }
    : { clave, ambito: m.ambito, categoria_id: m.categoria_id });
  est.reglas = est.reglas.filter((x) => x.clave !== clave).concat(r);
}

// ── MOVIMIENTOS ──
function desplazarMes(mes, paso) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + paso, 15));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
function nombreMes(mes) {
  const [a, m] = mes.split('-').map(Number);
  return capital(fmtMes.format(new Date(Date.UTC(a, m - 1, 15, 12))));
}
function selectorMes() {
  return `
    <div class="selector-mes">
      <button class="btn-icono" data-accion="mes" data-paso="-1" aria-label="Mes anterior"><svg viewBox="0 0 24 24" class="ico"><path d="M15 18l-6-6 6-6"/></svg></button>
      <span>${nombreMes(est.mes)}</span>
      <button class="btn-icono" data-accion="mes" data-paso="1" aria-label="Mes siguiente"><svg viewBox="0 0 24 24" class="ico"><path d="M9 18l6-6-6-6"/></svg></button>
    </div>`;
}
const delMes = () => movReales().filter((m) => fechaMov(m) && mesDe(fechaMov(m)) === est.mes);

function vistaMovimientos() {
  let lista = delMes();
  if (est.filtro !== 'todos') lista = lista.filter((m) => m.ambito === est.filtro);
  const grupos = {};
  for (const m of lista) (grupos[diaDe(fechaMov(m))] ||= []).push(m);
  const filtros = [['todos', 'Todos'], ['personal', 'Personal'], ['trabajo', 'Trabajo']];
  return `
    <header class="cabecera"><h1>Movimientos</h1>${selectorMes()}</header>
    <div class="filtros">${filtros.map(([v, t]) => `<button class="chip ${est.filtro === v ? 'chip-activo' : ''}" data-accion="filtro" data-valor="${v}">${t}</button>`).join('')}</div>
    ${!lista.length ? '<div class="vacio"><p>No hay movimientos en este mes.</p></div>' : ''}
    ${Object.entries(grupos).map(([dia, ms]) => `
      <section class="grupo-dia">
        <h4>${capital(fmtDia.format(new Date(dia + 'T12:00:00-05:00')))}</h4>
        <div class="lista">${ms.map(fila).join('')}</div>
      </section>`).join('')}`;
}

function fila(m) {
  const c = categoria(m.categoria_id);
  const sinClasificar = m.estado !== 'clasificado';
  if (esInterno(m)) {
    return `
    <button class="fila" data-accion="editar" data-id="${m.id}">
      <span class="fila-ico">🔄</span>
      <span class="fila-texto">
        <b>${esc(m.contraparte || 'Sin descripción')}</b>
        <small>Entre mis cuentas · ${fmtHora.format(new Date(fechaMov(m)))}${m.nota ? ` · ${esc(m.nota)}` : ''}</small>
      </span>
      <span class="monto-fila monto-interno">${m.tipo === 'ingreso' ? '+' : '−'}${pesos(m.monto)}</span>
    </button>`;
  }
  return `
    <button class="fila" data-accion="editar" data-id="${m.id}">
      <span class="fila-ico ${m.ambito ? 'ico-' + m.ambito : ''}">${sinClasificar ? '•' : esc(c?.icono || '•')}</span>
      <span class="fila-texto">
        <b>${esc(m.contraparte || 'Sin descripción')}</b>
        <small>${sinClasificar ? '<span class="pend">Por clasificar</span>' : `${m.ambito === 'trabajo' ? 'Trabajo' : 'Personal'} · ${esc(c?.nombre || '')}`}${m.origen === 'manual' ? ' · Manual' : ''} · ${fmtHora.format(new Date(fechaMov(m)))}${m.nota ? ` · ${esc(m.nota)}` : ''}</small>
      </span>
      <span class="monto-fila monto-${m.tipo}">${m.tipo === 'ingreso' ? '+' : '−'}${pesos(m.monto)}</span>
    </button>`;
}

// ── RESUMEN ──
function vistaResumen() {
  const lista = delMes().filter((m) => m.tipo && m.monto && !esInterno(m));
  const suma = (f) => lista.filter(f).reduce((s, m) => s + Number(m.monto), 0);
  const ingresos = suma((m) => m.tipo === 'ingreso');
  const gastos = suma((m) => m.tipo === 'gasto');
  const balance = ingresos - gastos;
  const amb = (a) => ({ ing: suma((m) => m.ambito === a && m.tipo === 'ingreso'), gas: suma((m) => m.ambito === a && m.tipo === 'gasto') });
  const per = amb('personal'), tra = amb('trabajo');
  const sinClas = suma((m) => m.tipo === 'gasto' && m.estado !== 'clasificado');

  const porCat = {};
  for (const m of lista.filter((x) => x.tipo === 'gasto')) {
    const k = m.estado === 'clasificado' ? m.categoria_id : 'sin';
    porCat[k] = (porCat[k] || 0) + Number(m.monto);
  }
  const filasCat = Object.entries(porCat).map(([k, v]) => {
    const c = k === 'sin' ? { nombre: 'Sin clasificar', icono: '•', ambito: 'sin' } : categoria(Number(k)) || { nombre: 'Otra', icono: '•' };
    return { c, v };
  }).sort((a, b) => b.v - a.v);
  const maxCat = Math.max(1, ...filasCat.map((x) => x.v));
  const totalGas = Math.max(1, gastos);

  return `
    <header class="cabecera"><h1>Resumen</h1>${selectorMes()}</header>
    ${tarjetaSaldo()}
    <section class="kpis">
      <div class="kpi"><small>Ingresos</small><b class="monto-ingreso">${pesos(ingresos)}</b></div>
      <div class="kpi"><small>Gastos</small><b>${pesos(gastos)}</b></div>
      <div class="kpi kpi-balance ${balance < 0 ? 'negativo' : ''}"><small>Balance</small><b>${balance < 0 ? '−' : ''}${pesos(Math.abs(balance))}</b></div>
    </section>

    <section class="panel">
      <h3>Personal vs. Trabajo</h3>
      <div class="barra-doble" role="img" aria-label="Gastos personales ${pesos(per.gas)}, de trabajo ${pesos(tra.gas)}">
        <span class="b-personal" style="flex:${per.gas || 0.0001}"></span>
        <span class="b-trabajo" style="flex:${tra.gas || 0.0001}"></span>
        ${sinClas ? `<span class="b-sin" style="flex:${sinClas}"></span>` : ''}
      </div>
      <div class="ambitos">
        <div class="ambito-caja"><span class="punto-color personal"></span><div><b>Personal</b>
          <p>Gastos <span>${pesos(per.gas)}</span></p><p>Ingresos <span>${pesos(per.ing)}</span></p></div></div>
        <div class="ambito-caja"><span class="punto-color trabajo"></span><div><b>Trabajo</b>
          <p>Gastos <span>${pesos(tra.gas)}</span></p><p>Ingresos <span>${pesos(tra.ing)}</span></p>
          <p class="neto">Ganancia neta <span>${pesos(tra.ing - tra.gas)}</span></p></div></div>
      </div>
      ${sinClas ? `<p class="ayuda">${pesos(sinClas)} en gastos aún sin clasificar.</p>` : ''}
    </section>

    <section class="panel">
      <h3>Gastos por categoría</h3>
      ${!filasCat.length ? '<p class="ayuda">Sin gastos este mes.</p>' : `<div class="barras">${filasCat.map(({ c, v }) => `
        <div class="barra-fila">
          <div class="barra-etq"><span>${esc(c.icono)} ${esc(c.nombre)}</span><span><b>${pesos(v)}</b> <small>${Math.round((v / totalGas) * 100)}%</small></span></div>
          <div class="barra-pista"><span class="barra-relleno r-${c.ambito}" style="width:${(v / maxCat) * 100}%"></span></div>
        </div>`).join('')}</div>`}
    </section>

    <section class="panel">
      <h3>Exportar</h3>
      <p class="ayuda">Descarga tus movimientos para abrirlos en Excel o Google Sheets.</p>
      <div class="botones-exportar">
        <button class="btn btn-primario" data-accion="exportar" data-formato="xlsx" data-alcance="mes">Excel · ${nombreMes(est.mes)}</button>
        <button class="btn btn-suave" data-accion="exportar" data-formato="csv" data-alcance="mes">CSV · este mes</button>
        <button class="btn btn-suave" data-accion="exportar" data-formato="xlsx" data-alcance="todo">Excel · todo</button>
      </div>
    </section>`;
}

async function exportar(formato, alcance) {
  const lista = (alcance === 'mes' ? delMes() : movReales())
    .slice().sort((a, b) => (fechaMov(a) || '').localeCompare(fechaMov(b) || ''));
  const filas = lista.map((m) => {
    const p = partesBogota(fechaMov(m));
    const c = categoria(m.categoria_id);
    return {
      Fecha: `${p.year}-${p.month}-${p.day}`,
      Hora: `${p.hour}:${p.minute}`,
      Tipo: esInterno(m) ? 'Entre mis cuentas' : m.tipo === 'ingreso' ? 'Ingreso' : m.tipo === 'gasto' ? 'Gasto' : '',
      'Personal/Trabajo': m.ambito === 'trabajo' ? 'Trabajo' : m.ambito === 'personal' ? 'Personal' : '',
      Categoría: c?.nombre || '',
      Descripción: m.contraparte || '',
      Monto: Number(m.monto) || 0,
      'Monto con signo': (m.tipo === 'gasto' ? -1 : 1) * (Number(m.monto) || 0),
      Nota: m.nota || '',
      Origen: m.origen === 'manual' ? 'Manual' : 'SMS',
      Estado: m.estado === 'clasificado' ? 'Clasificado' : 'Por clasificar',
    };
  });
  const nombre = `mis-cuentas-${alcance === 'mes' ? est.mes : 'todo'}`;
  if (formato === 'csv') {
    const cols = Object.keys(filas[0] || { Fecha: '' });
    const celda = (v) => (typeof v === 'number' ? String(v) : `"${String(v).replace(/"/g, '""')}"`);
    const csv = '﻿' + [cols.join(';'), ...filas.map((f) => cols.map((k) => celda(f[k])).join(';'))].join('\r\n');
    return descargar(new Blob([csv], { type: 'text/csv;charset=utf-8' }), nombre + '.csv');
  }
  aviso('Preparando Excel…');
  const XLSX = await import('../vendor/xlsx.mjs');
  const hoja = XLSX.utils.json_to_sheet(filas);
  hoja['!cols'] = [12, 7, 9, 16, 24, 36, 14, 16, 30, 9, 14].map((wch) => ({ wch }));
  for (let i = 0; i < filas.length; i++) for (const col of ['G', 'H']) { const ref = `${col}${i + 2}`; if (hoja[ref]) hoja[ref].z = '#,##0'; }
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, 'Movimientos');
  XLSX.writeFile(libro, nombre + '.xlsx');
}

function descargar(blob, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ── AJUSTES ──
function vistaAjustes() {
  const grupo = (ambito, tipo, titulo) => `
    <h4 class="sub-grupo">${titulo}</h4>
    <div class="lista">${est.categorias.filter((c) => c.ambito === ambito && c.tipo === tipo).map((c) => `
      <button class="fila ${c.activa ? '' : 'inactiva'}" data-accion="editar-cat" data-id="${c.id}">
        <span class="fila-ico ico-${c.ambito}">${esc(c.icono || '•')}</span>
        <span class="fila-texto"><b>${esc(c.nombre)}</b>${c.activa ? '' : '<small>Oculta</small>'}</span>
        <svg viewBox="0 0 24 24" class="ico chevron"><path d="M9 18l6-6-6-6"/></svg>
      </button>`).join('')}</div>`;
  return `
    <header class="cabecera"><h1>Ajustes</h1></header>
    <section class="panel">
      <div class="panel-titulo"><h3>Categorías</h3><button class="btn btn-suave btn-chico" data-accion="nueva-cat">+ Nueva</button></div>
      ${grupo('personal', 'gasto', 'Personal · gastos')}
      ${grupo('trabajo', 'gasto', 'Trabajo · gastos')}
      ${grupo('trabajo', 'ingreso', 'Trabajo · ingresos')}
      ${grupo('personal', 'ingreso', 'Personal · ingresos')}
    </section>
    <section class="panel">
      <h3>Saldo</h3>
      ${tarjetaSaldo()}
    </section>
    <section class="panel">
      <h3>Lo que la app ha aprendido</h3>
      <p class="ayuda">${est.reglas.length} comercios y personas recordados. Cada vez que clasificas uno, la próxima vez te lo sugiere.</p>
    </section>
    <section class="panel">
      <h3>Seguridad</h3>
      <div class="fila-ajuste" id="ajuste-huella">
        <div><b>Desbloquear con huella</b>
          <p class="ayuda">${huellaActiva() ? 'Activado en este dispositivo. La app te pedirá la huella al abrirla.' : 'Entra con tu huella en vez de la contraseña, en este dispositivo.'}</p></div>
        <button class="interruptor ${huellaActiva() ? 'on' : ''}" data-accion="huella" role="switch" aria-checked="${huellaActiva()}" aria-label="Desbloquear con huella"><span></span></button>
      </div>
    </section>
    <section class="panel">
      <h3>Sesión</h3>
      <button class="btn btn-suave" data-accion="salir">Cerrar sesión</button>
    </section>`;
}

async function nuevaCategoria() {
  const r = await dialogo({
    titulo: 'Nueva categoría',
    cuerpo: `
      <label>Nombre<input name="nombre" required placeholder="Ej: Mascotas"></label>
      <label>Ícono (un emoji)<input name="icono" maxlength="4" placeholder="🐾"></label>
      <div class="dos"><label>¿De qué es?<select name="ambito"><option value="personal">Personal</option><option value="trabajo">Trabajo</option></select></label>
      <label>Tipo<select name="tipo"><option value="gasto">Gasto</option><option value="ingreso">Ingreso</option></select></label></div>`,
    aceptar: 'Crear',
  });
  if (!r) return;
  const c = await est.datos.crearCategoria({ nombre: r.nombre.trim(), icono: r.icono.trim() || '•', ambito: r.ambito, tipo: r.tipo, orden: 99 });
  est.categorias.push(c); aviso('Categoría creada'); pintar();
}

async function editarCategoria(id) {
  const c = categoria(id);
  const r = await dialogo({
    titulo: 'Editar categoría',
    cuerpo: `
      <label>Nombre<input name="nombre" required value="${esc(c.nombre)}"></label>
      <label>Ícono (un emoji)<input name="icono" maxlength="4" value="${esc(c.icono || '')}"></label>
      <label class="check"><input type="checkbox" name="activa" ${c.activa ? 'checked' : ''}> Mostrar al clasificar</label>`,
    aceptar: 'Guardar',
  });
  if (!r) return;
  Object.assign(c, await est.datos.actualizarCategoria(id, { nombre: r.nombre.trim(), icono: r.icono.trim() || '•', activa: r.activa === 'on' }));
  aviso('Categoría actualizada'); pintar();
}

// En Ajustes: si el dispositivo no tiene huella, lo decimos en vez de mostrar el interruptor.
new MutationObserver(async () => {
  const caja = document.getElementById('ajuste-huella');
  if (!caja || caja.dataset.revisado || huellaActiva()) return;
  caja.dataset.revisado = '1';
  if (!(await huellaDisponible())) {
    caja.innerHTML = '<div><b>Desbloquear con huella</b><p class="ayuda">Este dispositivo o navegador no tiene huella disponible. Actívalo desde la app instalada en tu celular.</p></div>';
  }
}).observe(document.getElementById('app'), { childList: true, subtree: true });

// ── Ventana emergente genérica (devuelve los datos del formulario o null) ──
function dialogo({ titulo, cuerpo, aceptar, peligro }) {
  return new Promise((resolver) => {
    const d = document.createElement('dialog');
    d.className = 'hoja';
    d.innerHTML = `
      <form method="dialog" class="hoja-form">
        <div class="hoja-asa"></div>
        <header class="hoja-cab"><h2>${titulo}</h2><button type="button" class="btn-icono" data-cerrar aria-label="Cerrar"><svg viewBox="0 0 24 24" class="ico"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
        <div class="hoja-cuerpo">${cuerpo}</div>
        <footer class="hoja-pie">
          ${peligro ? `<button type="button" class="btn btn-peligro" data-peligro>${peligro}</button>` : ''}
          <button class="btn btn-primario" value="ok">${aceptar}</button>
        </footer>
      </form>`;
    document.body.append(d);
    let resultado = null;
    d.addEventListener('click', (e) => {
      if (e.target === d || e.target.closest('[data-cerrar]')) d.close();
      if (e.target.closest('[data-peligro]')) { resultado = { __peligro: true }; d.close(); }
    });
    const form = d.querySelector('form');
    form.addEventListener('submit', (e) => {
      if (!form.checkValidity()) return;
      resultado = Object.fromEntries(new FormData(form));
      const extra = d._recoger?.();
      if (extra) Object.assign(resultado, extra);
    });
    d.addEventListener('close', () => { d.remove(); resolver(resultado); });
    d._alAbrir = null;
    d.showModal();
    dialogo.ultimo = d;
  });
}

// ── EDITOR: agregar manual / editar / completar "por revisar" ──
async function abrirEditor(m) {
  const nuevo = !m;
  const base = m || { tipo: 'gasto', ambito: 'personal', fecha: new Date().toISOString(), origen: 'manual' };
  let tipo = base.tipo || 'gasto';
  let ambito = base.ambito || sugerir(base.contraparte, est.reglas)?.ambito || (tipo === 'ingreso' ? 'trabajo' : 'personal');
  let catId = base.categoria_id || sugerir(base.contraparte, est.reglas)?.categoria_id || null;
  let interno = esInterno(base);

  const promesa = dialogo({
    titulo: nuevo ? 'Agregar movimiento' : m.estado === 'revisar' ? 'Completar datos' : 'Editar movimiento',
    cuerpo: `
      <div class="segmentado grande" id="ed-tipo">
        <button type="button" data-v="gasto">Gasto</button><button type="button" data-v="ingreso">Ingreso</button>
      </div>
      <label class="campo-monto">Monto
        <div class="monto-input"><span>$</span><input name="monto" inputmode="numeric" required placeholder="0" value="${base.monto ? Math.round(base.monto).toLocaleString('es-CO') : ''}"></div>
      </label>
      <label>Descripción<input name="contraparte" required placeholder="Ej: Pago en efectivo · Cliente Boda" value="${esc(base.contraparte || '')}"></label>
      <label>Fecha y hora<input name="fecha" type="datetime-local" required value="${aInputFecha(fechaMov(base) || new Date())}"></label>
      <label class="check"><input type="checkbox" id="ed-interno" ${interno ? 'checked' : ''}> 🔄 Entre mis cuentas <small class="ayuda">(no cuenta como gasto ni ingreso)</small></label>
      <div class="segmentado" id="ed-ambito">
        <button type="button" data-v="personal">Personal</button><button type="button" data-v="trabajo">Trabajo</button>
      </div>
      <div class="chips" id="ed-cats"></div>
      <label>Nota (opcional)<input name="nota" placeholder="¿De qué fue?" value="${esc(base.nota || '')}"></label>
      ${base.texto_original ? `<details class="original-det"><summary>Mensaje original</summary><p class="texto-sms">${esc(base.texto_original)}</p></details>` : ''}`,
    aceptar: nuevo ? 'Agregar' : 'Guardar',
    peligro: nuevo ? null : 'Eliminar',
  });

  const d = dialogo.ultimo;
  const pintarEd = () => {
    d.querySelectorAll('#ed-tipo button').forEach((b) => b.classList.toggle('activo', b.dataset.v === tipo));
    d.querySelectorAll('#ed-ambito button').forEach((b) => b.classList.toggle('activo', b.dataset.v === ambito));
    d.querySelector('#ed-ambito').hidden = interno;
    d.querySelector('#ed-cats').hidden = interno;
    const cats = est.categorias.filter((c) => (c.activa || c.id === catId) && c.tipo === tipo && c.ambito === ambito);
    if (!cats.some((c) => c.id === catId)) catId = null;
    d.querySelector('#ed-cats').innerHTML = cats.map((c) =>
      `<button type="button" class="chip ${c.id === catId ? 'chip-activo' : ''}" data-cat="${c.id}">${esc(c.icono)} ${esc(c.nombre)}</button>`).join('');
  };
  d.querySelector('#ed-tipo').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { tipo = b.dataset.v; if (nuevo) ambito = tipo === 'ingreso' ? 'trabajo' : 'personal'; pintarEd(); } });
  d.querySelector('#ed-ambito').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { ambito = b.dataset.v; pintarEd(); } });
  d.querySelector('#ed-cats').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (b) { catId = Number(b.dataset.cat); pintarEd(); } });
  const inMonto = d.querySelector('[name=monto]');
  inMonto.addEventListener('input', () => {
    const n = inMonto.value.replace(/\D/g, '');
    inMonto.value = n ? Number(n).toLocaleString('es-CO') : '';
  });
  d.querySelector('#ed-interno').addEventListener('change', (e) => { interno = e.target.checked; pintarEd(); });
  d._recoger = () => ({ tipo, ambito, categoria_id: catId, interno });
  pintarEd();
  if (nuevo) setTimeout(() => inMonto.focus(), 50);

  const r = await promesa;
  if (!r) return;
  if (r.__peligro) {
    if (!confirm('¿Eliminar este movimiento? No se puede deshacer.')) return;
    await est.datos.borrarMovimiento(m.id);
    est.movimientos = est.movimientos.filter((x) => x.id !== m.id);
    aviso('Movimiento eliminado'); return pintar();
  }
  const monto = Number(String(r.monto).replace(/\D/g, ''));
  if (!monto) return aviso('Escribe un monto válido', 'error');
  const datos = {
    tipo: r.tipo, monto, contraparte: r.contraparte.trim(), fecha: deInputFecha(r.fecha),
    ambito: r.interno ? null : r.ambito, categoria_id: r.interno ? null : r.categoria_id, nota: r.nota.trim() || null,
    estado: r.interno || r.categoria_id ? 'clasificado' : 'por_clasificar',
  };
  if (r.interno) datos.subtipo = 'entre_cuentas';
  else if (esInterno(base)) datos.subtipo = 'transferencia';
  let guardado;
  if (nuevo) {
    guardado = await est.datos.crearMovimiento({ ...datos, origen: 'manual', pregunta: false });
    est.movimientos.unshift(guardado);
  } else {
    guardado = await est.datos.actualizarMovimiento(m.id, datos);
    Object.assign(m, guardado);
  }
  est.movimientos.sort((a, b) => (fechaMov(b) || '').localeCompare(fechaMov(a) || ''));
  if (guardado.estado === 'clasificado' && guardado.origen === 'sms') await aprender(guardado);
  aviso(nuevo ? 'Movimiento agregado' : 'Cambios guardados');
  pintar();
}

// ── Arranque ──
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  // Cuando llega una versión nueva de la app, se recarga sola (una vez).
  if (navigator.serviceWorker.controller) {
    let recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (recargando || document.querySelector('dialog[open]')) return;
      recargando = true;
      location.reload();
    });
  }
}
let ocultaDesde = 0;
const MINUTOS_BLOQUEO = 1;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { ocultaDesde = Date.now(); return; }
  if (est.bloqueada || !est.categorias.length) return;
  // Si estuvo cerrada más de 1 minuto, vuelve a pedir la huella.
  if (huellaActiva() && Date.now() - ocultaDesde > MINUTOS_BLOQUEO * 60e3) return pantallaBloqueo();
  // Al volver a la app, busca movimientos nuevos.
  if (!document.querySelector('dialog[open]')) intentar(cargar);
});
iniciar().catch((e) => {
  console.error(e);
  raiz.innerHTML = `<div class="vacio"><h2>No se pudo abrir la app</h2><p>${esc(e.message)}</p><button class="btn btn-primario" onclick="location.reload()">Reintentar</button></div>`;
});
