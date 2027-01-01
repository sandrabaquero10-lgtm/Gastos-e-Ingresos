// ─────────────────────────────────────────────────────────────
//  MIS CUENTAS · La app (pantallas e interacción)
// ─────────────────────────────────────────────────────────────
import { crearDatos } from './datos.js';
import { leerMensaje, normalizarClave, sugerir } from './lector.js';
import { mesAnterior, compararMeses, detectarSuscripciones, sugerirPresupuestos } from './analisis.js';
import { leerCaptura, juntarCapturas } from './captura.js';
import { armarLibro, pedirPermiso, prepararGoogle, subirADrive, NOMBRE_ARCHIVO, tokenGuardado, olvidarToken } from './respaldo.js';
import { armarHoja, subirHoja, NOMBRE_HOJA } from './hoja.js';
import { ALCANCE_CALENDARIO, listarEventos, coincideCita } from './calendario.js';
import { GOOGLE_CLIENT_ID } from './config.js';
import { ahorradoEn, porMesAhorro, esRecurrente, fechaCargo, teDebe, pagosRecibidos, faltaDe, abonosDe, compraTerminada, sugerirDeuda, siguientePago, planDeudas, sumarMes, estadoServicio, serviciosNuevos } from './deudas.js';

const $ = (sel, el = document) => el.querySelector(sel);
const raiz = $('#app');

const est = {
  datos: null,
  vista: 'bandeja',
  mes: null,         // se define al iniciar
  filtro: 'todos',
  periodo: 'mes',    // Resumen: 'mes' o 'anio'
  anio: null,
  busqueda: '',
  categorias: [],
  reglas: [],
  movimientos: [],
  notas: {},        // notas escritas en la bandeja antes de guardar
  ambitoTarjeta: {}, // ámbito elegido en cada tarjeta de la bandeja
  catTarjeta: {},    // categoría elegida (sin guardar todavía) en cada tarjeta
  deudas: [],
  compras: [],
  preferencias: {},
  deudasListas: false,
  serviciosListos: false,
  frecuenciaLista: false,
  facturasListas: false,
  planCompleto: false,
  modoMov: 'lista',  // movimientos: 'lista' o 'calendario'
  diaCal: null,      // día escogido en el calendario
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
const DIAS_RECORDATORIO = 5;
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
  est.anio = Number(est.mes.slice(0, 4));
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
  await sincronizarServicios().catch((e) => console.error(e));
  await asegurarFavores().catch((e) => console.error(e));
  prepararGoogle(GOOGLE_CLIENT_ID); // se carga antes, para que la ventana de Google abra al primer toque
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

// Si MacroDroid no mandó un SMS: lo copias del celular y lo pegas aquí. La app lo lee igual.
async function pegarSms() {
  const promesa = dialogo({
    titulo: '📋 Pegar mensaje del banco',
    cuerpo: `
      <p class="ayuda">En tus mensajes, deja presionado el SMS de Bancolombia → <b>Copiar</b>. Luego pégalo aquí abajo.</p>
      <button type="button" class="btn btn-suave btn-ancho" id="pg-pegar">📋 Pegar lo que copié</button>
      <label>Mensaje<textarea name="texto" rows="6" required placeholder="Bancolombia: Compraste $..."></textarea></label>`,
    aceptar: 'Leer mensaje',
  });
  const dl = dialogo.ultimo;
  dl.querySelector('#pg-pegar').addEventListener('click', async () => {
    try { dl.querySelector('[name=texto]').value = await navigator.clipboard.readText(); }
    catch { aviso('No pude pegarlo solo. Deja presionado el cuadro y toca "Pegar".', 'error'); }
  });
  const r = await promesa;
  if (!r) return;
  const limpio = r.texto.replace(/\s+/g, ' ').trim();
  if (!/bancolombia/i.test(limpio)) return aviso('Ese no parece un mensaje de Bancolombia', 'error');
  if (est.movimientos.some((m) => (m.texto_original || '').replace(/\s+/g, ' ').trim().toLowerCase() === limpio.toLowerCase())) {
    return aviso('Ese mensaje ya estaba en la app ✓');
  }
  const m = await est.datos.crearMovimiento({ origen: 'sms', texto_original: limpio, estado: 'nuevo' });
  est.movimientos.unshift(m);
  await procesarNuevos();
  const leido = est.movimientos.find((x) => x.id === m.id);
  est.vista = 'bandeja';
  aviso(leido.estado === 'revisar' ? 'Lo guardé, pero revisa los datos' : `Listo ✓ ${leido.tipo === 'ingreso' ? '+' : '−'}${pesos(leido.monto)} · ${leido.contraparte || ''}`);
  pintar();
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
  { id: 'ahorros', nombre: 'Ahorros', icono: '<path d="M19 10c.6.3 1.5 1 1.5 2.5S19.5 15 19 15l-1 3h-3v-1.5h-4V18H8l-1.5-3.5C5 13.5 4.5 12 4.5 11 4.5 7.9 7.6 6 11.5 6c1.6 0 3 .3 4.2.9L18 5.5V9z"/><path d="M15.5 10.5h.01"/>' },
  { id: 'deudas', nombre: 'Deudas', icono: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>' },
  { id: 'ajustes', nombre: 'Ajustes', icono: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>' },
];

function pintar(mantenerPosicion = false) {
  const y = window.scrollY;
  const n = pendientes().length;
  const contenido = { bandeja: vistaBandeja, movimientos: vistaMovimientos, resumen: vistaResumen, ahorros: vistaAhorros, deudas: vistaDeudas, ajustes: vistaAjustes }[est.vista]();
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
  window.scrollTo({ top: mantenerPosicion ? y : 0 });
  programarHoja();
}

raiz.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-accion], [data-vista], #fab');
  if (!b) return;
  if (b.dataset.vista) { est.vista = b.dataset.vista; return pintar(); }
  if (b.id === 'fab') return abrirEditor(null);
  const { accion, id } = b.dataset;
  const acciones = {
    ambito: () => { est.ambitoTarjeta[id] = b.dataset.valor; delete est.catTarjeta[id]; pintar(true); },
    'elegir-cat': () => { est.catTarjeta[id] = Number(b.dataset.cat); pintar(true); },
    'guardar-tarjeta': () => {
      const cat = est.catTarjeta[id] || Number(b.dataset.sug) || null;
      if (!cat) return aviso('Primero escoge una categoría 👆', 'error');
      return clasificar(id, categoria(cat)?.ambito || b.dataset.ambito, cat);
    },
    clasificar: () => clasificar(id, b.dataset.ambito, Number(b.dataset.cat)),
    editar: () => abrirEditor(est.movimientos.find((m) => m.id === id)),
    original: () => b.closest('.tarjeta').classList.toggle('ver-original'),
    mes: () => { est.mes = desplazarMes(est.mes, Number(b.dataset.paso)); pintar(); },
    filtro: () => { est.filtro = b.dataset.valor; pintar(true); },
    'modo-mov': () => { est.modoMov = b.dataset.valor; pintar(true); },
    'dia-cal': () => { est.diaCal = b.dataset.dia; pintar(true); },
    periodo: () => { est.periodo = b.dataset.valor; pintar(); },
    anio: () => { est.anio += Number(b.dataset.paso); pintar(); },
    'limpiar-busqueda': () => { est.busqueda = ''; pintar(); },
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
    'pegar-sms': () => pegarSms(),
    'sms-ok': async () => { await est.datos.guardarPreferencia('sms_visto', b.dataset.valor); est.preferencias.sms_visto = b.dataset.valor; pintar(true); },
    dividir: () => dividirMovimiento(id),
    'agregar-factura': () => agregarFactura(id),
    'ver-factura': () => verFactura(id),
    'meter-ahorro': () => moverAhorro(Number(id)),
    'sacar-ahorro': () => moverAhorro(Number(id), true),
    'respaldo-drive': () => respaldarEnDrive(),
    'conectar-hoja': () => conectarHoja(),
    'actualizar-hoja': async () => { cargando('Actualizando tu hoja…'); try { await sincronizarHoja({ token: tokenGuardado() || await pedirPermiso(GOOGLE_CLIENT_ID), forzar: true }); } finally { cargando(null); } aviso('📊 Hoja actualizada'); pintar(true); },
    'respaldo-descargar': () => descargarRespaldo(),
    'nueva-cat': () => nuevaCategoria(),
    'editar-cat': () => editarCategoria(Number(id)),
    saldo: () => ajustarSaldo(),
    interno: () => marcarInterno(id),
    abonar: () => abonar(id, Number(b.dataset.deuda)),
    'elegir-deuda': () => elegirDeuda(id),
    'elegir-cobro': () => elegirCobro(id),
    'me-prestaron': () => meprestaron(id),
    cobrar: () => cobrar(id, Number(b.dataset.deuda)),
    'nuevo-me-deben': () => editarMeDeben(null),
    'nueva-meta': () => editarMeta(null),
    'editar-meta': () => editarMeta(Number(id)),
    'elegir-meta': () => elegirMeta(id),
    ahorrar: () => ahorrar(id, Number(b.dataset.meta)),
    'revisar-calendario': () => revisarCalendario(Number(id)),
    'corregir-abonos': () => corregirAbonos(Number(id)),
    'revisar-abonos': () => revisarAbonos(Number(id)),
    'historial-abonos': () => historialAbonos(Number(id)),
    'ya-pague': () => yaPague(Number(id)),
    'editar-me-deben': () => editarMeDeben(Number(id)),
    'nueva-deuda': () => editarDeuda(null),
    'nuevo-servicio': () => editarServicio(null),
    'editar-servicio': () => editarServicio(Number(id)),
    captura: () => deudaDesdeCaptura(),
    'editar-deuda': () => editarDeuda(Number(id)),
    'nueva-compra': () => editarCompra(null, Number(id)),
    'editar-compra': () => editarCompra(Number(id)),
    'plan-completo': () => { est.planCompleto = !est.planCompleto; pintar(); },
    'guardar-mensual': () => guardarMensual(),
    'usar-sugerido': () => guardarMensual(Number(b.dataset.valor)),
    'ver-mes': () => { est.vista = 'resumen'; est.periodo = 'mes'; est.mes = b.dataset.mes; window.scrollTo(0, 0); pintar(); },
    'mes-visto': async () => {
      await est.datos.guardarPreferencia('resumen_visto', b.dataset.mes);
      est.preferencias.resumen_visto = b.dataset.mes; pintar(true);
    },
    'no-suscripcion': () => noEsSuscripcion(b.dataset.clave),
    'usar-presupuestos': () => guardarPresupuestos(sugeridos().sugeridos),
    'editar-presupuestos': () => editarPresupuestos(),
  };
  await intentar(acciones[accion]);
});
function mostrarTip(zona) {
  const g = zona.closest('.grafico'); if (!g) return;
  const tip = g.querySelector('.tip');
  const ing = Number(zona.dataset.ing), gas = Number(zona.dataset.gas), bal = ing - gas;
  tip.innerHTML = `<b>${zona.dataset.mes}</b>
    <span><i class="sw sw-ing"></i>Ingresos <em>${pesos(ing)}</em></span>
    <span><i class="sw sw-gas"></i>Gastos <em>${pesos(gas)}</em></span>
    <span class="bal">Balance <em>${bal < 0 ? '−' : ''}${pesos(Math.abs(bal))}</em></span>`;
  tip.hidden = false;
  const caja = g.getBoundingClientRect(), z = zona.getBoundingClientRect();
  const centro = z.left + z.width / 2 - caja.left;
  tip.style.left = `${Math.max(tip.offsetWidth / 2, Math.min(caja.width - tip.offsetWidth / 2, centro))}px`;
  g.querySelectorAll('.col-mes').forEach((c) => c.classList.toggle('apagada', c !== zona.closest('.col-mes')));
}
function ocultarTip(g) {
  g.querySelector('.tip').hidden = true;
  g.querySelectorAll('.col-mes').forEach((c) => c.classList.remove('apagada'));
}
raiz.addEventListener('pointerover', (e) => { const z = e.target.closest('.zona-toque'); if (z) mostrarTip(z); });
raiz.addEventListener('pointerout', (e) => {
  const g = e.target.closest('.grafico');
  if (g && !g.contains(e.relatedTarget)) ocultarTip(g);
});

raiz.addEventListener('input', (e) => {
  if (e.target.id === 'buscar') {
    const antes = !!est.busqueda.trim();
    est.busqueda = e.target.value;
    if (antes !== !!est.busqueda.trim()) { pintar(true); const i = $('#buscar'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); return; }
    $('#resultados').innerHTML = est.modoMov === 'calendario' && !est.busqueda.trim() ? calendarioMes() : listaMovimientos();
    return;
  }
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
      ${avisoSinSms()}
      ${avisoMesPasado()}
      ${tarjetaSemana()}
      ${avisoPagos()}
      ${avisoAhorros()}
      ${avisoPresupuesto()}
      ${avisoRespaldo()}${avisoHoja()}
      <div class="vacio">
        <div class="vacio-ico">✓</div>
        <h2>Todo al día</h2>
        <p>No tienes movimientos por clasificar. Los nuevos aparecerán aquí automáticamente.</p>
        <button class="btn btn-suave" data-accion="recargar">Buscar nuevos</button>
        <button class="enlace" data-accion="pegar-sms">📋 ¿No llegó un SMS? Pégalo aquí</button>
      </div>`;
  }
  return `
    <header class="cabecera">
      <div><h1>Bandeja</h1><p class="sub">${lista.length} ${lista.length === 1 ? 'movimiento' : 'movimientos'} por clasificar</p></div>
      <button class="btn-icono" data-accion="recargar" aria-label="Actualizar"><svg viewBox="0 0 24 24" class="ico"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg></button>
    </header>
    ${tarjetaSaldo()}
    ${avisoSinSms()}
    ${avisoMesPasado()}
    ${tarjetaSemana()}
    ${avisoPagos()}
    ${avisoAhorros()}
    ${avisoPresupuesto()}
    ${avisoRespaldo()}${avisoHoja()}
    ${viejos ? `<div class="alerta">⏰ Tienes <b>${viejos}</b> ${viejos === 1 ? 'movimiento' : 'movimientos'} sin clasificar hace más de ${DIAS_RECORDATORIO} días.</div>` : ''}
    <div class="lista-tarjetas">${lista.map(tarjeta).join('')}</div>
    <button class="enlace enlace-pegar" data-accion="pegar-sms">📋 ¿No llegó un SMS? Pégalo aquí</button>`;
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
  const deudaSug = m.tipo === 'gasto' && m.subtipo !== 'retiro' ? sugerirDeuda(m.contraparte, deudasActivas()) : null;
  const puedeSerAbono = m.tipo === 'gasto' && !deudaSug && deudasActivas().length && ['transferencia', 'pago', 'compra'].includes(m.subtipo);
  const metaSug = m.subtipo === 'bolsillo' || /bolsillo/i.test(m.texto_original || '') ? sugerirDeuda(m.contraparte, metas()) : null;
  const esBolsillo = m.subtipo === 'bolsillo';
  const puedeSerAhorro = est.deudasListas && !metaSug && (esBolsillo || ['transferencia', 'pago', 'consignacion'].includes(m.subtipo) || m.estado === 'revisar');
  const cobroSug = m.tipo === 'ingreso' && catCobros() && !esBolsillo ? sugerirDeuda(m.contraparte, meDeben()) : null;
  const puedeSerCobro = m.tipo === 'ingreso' && catCobros() && !cobroSug;
  const sug = m.subtipo === 'retiro' || deudaSug || cobroSug ? null : sugerir(m.contraparte, est.reglas);
  const sugInterno = sug && sug.categoria_id == null;
  const catSug = sug && !sugInterno && categoria(sug.categoria_id);
  const puedeSerInterno = SUBTIPOS_INTERNOS.includes(m.subtipo);
  const ambito = est.ambitoTarjeta[m.id] || catSug?.ambito || (m.tipo === 'ingreso' ? 'trabajo' : 'personal');
  const cats = est.categorias.filter((c) => c.activa && c.tipo === m.tipo && c.ambito === ambito && !c.especial);
  const signo = m.tipo === 'ingreso' ? '+' : '−';
  const preguntaTxt = m.subtipo === 'retiro' ? '¿Para qué fue este retiro?' : '¿De qué fue?';
  return `
    <article class="tarjeta">
      <div class="tarjeta-top">
        <span class="etiqueta etiqueta-${m.tipo}">${m.tipo === 'ingreso' ? 'Ingreso' : 'Gasto'}${m.subtipo ? ' · ' + m.subtipo.replace('consignacion', 'consignación') : ''}</span>
        <span class="fecha">${fmtCorta.format(new Date(fechaMov(m)))}${viejo(m) ? ` · <b class="tarde">hace +${DIAS_RECORDATORIO} días</b>` : ''}</span>
      </div>
      <div class="tarjeta-cuerpo">
        <h3 class="contraparte">${esc(m.contraparte)}</h3>
        <p class="monto monto-${m.tipo}">${signo}${pesos(m.monto)}</p>
      </div>
      ${deudaSug ? `
        <button class="sugerencia sugerencia-deuda" data-accion="abonar" data-id="${m.id}" data-deuda="${deudaSug.id}">
          <span class="sug-check">✓</span>
          <span><small>¿Es abono a tu deuda?</small>💳 Sí, abono a ${esc(deudaSug.nombre)}</span>
        </button>` : ''}
      ${metaSug ? `
        <button class="sugerencia sugerencia-deuda" data-accion="ahorrar" data-id="${m.id}" data-meta="${metaSug.id}">
          <span class="sug-check">✓</span>
          <span><small>${m.tipo === 'ingreso' ? '¿Lo sacaste de tu ahorro?' : '¿Es para tu ahorro?'}</small>🐷 Sí, ${m.tipo === 'ingreso' ? 'lo saqué de' : 'va a'} ${esc(metaSug.nombre)}</span>
        </button>` : esBolsillo ? `
        <button class="sugerencia sugerencia-deuda" data-accion="elegir-meta" data-id="${m.id}">
          <span class="sug-check">✓</span>
          <span><small>Es un movimiento de tu bolsillo</small>🐷 ${m.tipo === 'ingreso' ? 'Lo saqué de mis ahorros' : 'Lo pasé a mis ahorros'}</span>
        </button>` : ''}
      ${cobroSug ? `
        <button class="sugerencia sugerencia-deuda" data-accion="cobrar" data-id="${m.id}" data-deuda="${cobroSug.id}">
          <span class="sug-check">✓</span>
          <span><small>¿Es un pago de lo que te debe?</small>🤝 Sí, me pagó ${esc(cobroSug.nombre)}</span>
        </button>` : ''}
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
        ${cats.map((c) => `<button class="chip ${est.catTarjeta[m.id] === c.id ? 'chip-activo' : catSug?.id === c.id && !est.catTarjeta[m.id] ? 'chip-sug' : ''}" data-accion="elegir-cat" data-id="${m.id}" data-cat="${c.id}">${esc(c.icono)} ${esc(c.nombre)}</button>`).join('')}
      </div>
      ${(() => {
        const elegida = categoria(est.catTarjeta[m.id]) || (catSug && catSug.ambito === ambito ? catSug : null);
        return `<button class="btn ${elegida ? 'btn-primario' : 'btn-suave'} btn-ancho" data-accion="guardar-tarjeta" data-id="${m.id}" data-ambito="${ambito}" data-sug="${catSug && catSug.ambito === ambito ? catSug.id : ''}">
          ${elegida ? `Guardar · ${esc(elegida.icono)} ${esc(elegida.nombre)}` : 'Escoge una categoría para guardar'}</button>`;
      })()}
      ${puedeSerAbono ? `
        <button class="btn-interno btn-deuda" data-accion="elegir-deuda" data-id="${m.id}">💳 Es abono a una deuda</button>` : ''}
      ${puedeSerAhorro && !esBolsillo ? `
        <button class="btn-interno btn-deuda" data-accion="elegir-meta" data-id="${m.id}">🐷 ${m.tipo === 'ingreso' ? 'Lo saqué de mis ahorros' : 'Lo pasé a mis ahorros'}</button>` : ''}
      ${puedeSerCobro ? `
        <button class="btn-interno btn-deuda" data-accion="elegir-cobro" data-id="${m.id}">🤝 Me pagó alguien que me debe</button>` : ''}
      ${m.tipo === 'ingreso' && est.deudasListas ? `
        <button class="btn-interno btn-deuda" data-accion="me-prestaron" data-id="${m.id}">💸 Me prestaron esta plata</button>` : ''}
      ${puedeSerInterno && !sugInterno ? `
        <button class="btn-interno" data-accion="interno" data-id="${m.id}">🔄 Es entre mis cuentas <small>(no cuenta como ${m.tipo === 'ingreso' ? 'ingreso' : 'gasto'})</small></button>` : ''}
      <div class="tarjeta-pie">
        <button class="enlace" data-accion="original">Ver mensaje original</button>
        <span class="pie-der">
          ${esInterno(m) || m.subtipo === 'bolsillo' ? '' : `<button class="enlace" data-accion="dividir" data-id="${m.id}">✂️ Dividir</button>`}
          ${est.facturasListas ? `<button class="enlace" data-accion="${m.adjunto ? 'ver-factura' : 'agregar-factura'}" data-id="${m.id}">🧾 ${m.adjunto ? textoFotos(fotosDe(m).length) : '+ Factura'}</button>` : ''}
          <button class="enlace" data-accion="editar" data-id="${m.id}">Editar</button>
        </span>
      </div>
      <p class="texto-sms original">${esc(m.texto_original)}</p>
    </article>`;
}

async function clasificar(id, ambito, categoria_id, extra = {}) {
  const m = est.movimientos.find((x) => x.id === id);
  const cambios = { estado: 'clasificado', ambito, categoria_id, ...extra };
  if (est.notas[id] !== undefined) cambios.nota = est.notas[id].trim() || null;
  Object.assign(m, await est.datos.actualizarMovimiento(id, cambios));
  delete est.notas[id]; delete est.ambitoTarjeta[id]; delete est.catTarjeta[id];
  await aprender(m);
  const c = categoria(categoria_id);
  await sincronizarServicios().catch((e) => console.error(e));
  aviso(`Guardado en ${c ? c.nombre : 'la categoría'}`);
  pintar(true);
}

async function marcarInterno(id) {
  const m = est.movimientos.find((x) => x.id === id);
  const cambios = { estado: 'clasificado', subtipo: 'entre_cuentas', ambito: null, categoria_id: null };
  if (est.notas[id] !== undefined) cambios.nota = est.notas[id].trim() || null;
  Object.assign(m, await est.datos.actualizarMovimiento(id, cambios));
  delete est.notas[id]; delete est.ambitoTarjeta[id];
  await aprender(m);
  aviso('Guardado como movimiento entre tus cuentas');
  pintar(true);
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

const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fmtDiaAnio = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ });

// ¿Este movimiento coincide con lo que se busca? (nombre, nota, categoría o monto)
function coincide(m, q) {
  const digitos = q.replace(/\D/g, '');
  if (digitos.length >= 3 && String(Math.round(Number(m.monto) || 0)).includes(digitos)) return true;
  const texto = sinTildes([m.contraparte, m.nota, categoria(m.categoria_id)?.nombre, m.ambito,
    esInterno(m) ? 'entre mis cuentas' : '', m.tipo, m.subtipo, m.deuda_id ? `abono deuda pago me debe ${deuda(m.deuda_id)?.nombre || ''}` : ''].join(' '));
  return sinTildes(q).trim().split(/\s+/).every((palabra) => texto.includes(palabra));
}

function listaMovimientos() {
  const q = est.busqueda.trim();
  let lista = q ? movReales().filter((m) => fechaMov(m) && coincide(m, q)) : delMes();
  if (est.filtro !== 'todos') lista = lista.filter((m) => m.ambito === est.filtro);
  const grupos = {};
  for (const m of lista) (grupos[diaDe(fechaMov(m))] ||= []).push(m);
  const fmt = q ? fmtDiaAnio : fmtDia;
  const cabeza = q
    ? `<p class="resultado-busqueda">${lista.length} ${lista.length === 1 ? 'resultado' : 'resultados'} en todos los meses
         <button class="enlace" data-accion="limpiar-busqueda">Limpiar</button></p>`
    : '';
  if (!lista.length) {
    return cabeza + `<div class="vacio"><p>${q ? 'No encontré movimientos con esa búsqueda.' : 'No hay movimientos en este mes.'}</p></div>`;
  }
  return cabeza + Object.entries(grupos).map(([dia, ms]) => `
      <section class="grupo-dia">
        <h4>${capital(fmt.format(new Date(dia + 'T12:00:00-05:00')))}</h4>
        <div class="lista">${ms.map(fila).join('')}</div>
      </section>`).join('');
}

// ── CALENDARIO: ingresos y gastos de cada día del mes ──
const corto = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',').replace(',0', '')}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)));
function calendarioMes() {
  const [a, mm] = est.mes.split('-').map(Number);
  const diasMes = new Date(Date.UTC(a, mm, 0)).getUTCDate();
  const primero = (new Date(Date.UTC(a, mm - 1, 1)).getUTCDay() + 6) % 7; // lunes = 0
  const hoy = diaDe(new Date());
  let lista = delMes().filter((m) => m.tipo && m.monto && !esInterno(m));
  if (est.filtro !== 'todos') lista = lista.filter((m) => m.ambito === est.filtro);
  const porDia = {};
  for (const m of lista) {
    const k = diaDe(fechaMov(m));
    const x = (porDia[k] ||= { ing: 0, gas: 0 });
    x[m.tipo === 'ingreso' ? 'ing' : 'gas'] += Number(m.monto);
  }
  const pagos = {};
  for (const p of est.deudasListas ? proximosPagos() : []) if (p.fecha.startsWith(est.mes) && p.fecha >= hoy) (pagos[p.fecha] ||= []).push(p);
  const sel = est.diaCal && est.diaCal.startsWith(est.mes) ? est.diaCal : (hoy.startsWith(est.mes) ? hoy : null);
  const celdas = [];
  for (let i = 0; i < primero; i++) celdas.push('<span class="cal-vacio"></span>');
  for (let d = 1; d <= diasMes; d++) {
    const k = `${est.mes}-${String(d).padStart(2, '0')}`;
    const x = porDia[k];
    celdas.push(`
      <button class="cal-dia ${k === hoy ? 'cal-hoy' : ''} ${k === sel ? 'cal-sel' : ''} ${k > hoy ? 'cal-futuro' : ''}" data-accion="dia-cal" data-dia="${k}">
        <span class="cal-num">${d}${pagos[k] ? '<i class="cal-pago" title="Pago programado"></i>' : ''}</span>
        ${x?.ing ? `<span class="cal-ing">+${corto(x.ing)}</span>` : ''}
        ${x?.gas ? `<span class="cal-gas">−${corto(x.gas)}</span>` : ''}
      </button>`);
  }
  const tot = Object.values(porDia).reduce((t, x) => ({ ing: t.ing + x.ing, gas: t.gas + x.gas }), { ing: 0, gas: 0 });
  const delDia = sel ? delMes().filter((m) => diaDe(fechaMov(m)) === sel && (est.filtro === 'todos' || m.ambito === est.filtro || esInterno(m))) : [];
  const pagosDia = sel ? pagos[sel] || [] : [];
  const xs = sel ? porDia[sel] : null;
  return `
    <section class="panel calendario">
      <div class="cal-semana">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((x) => `<span>${x}</span>`).join('')}</div>
      <div class="cal-grilla">${celdas.join('')}</div>
      <div class="cal-totales">
        <span>Ingresos <b class="monto-ingreso">${pesos(tot.ing)}</b></span>
        <span>Gastos <b>${pesos(tot.gas)}</b></span>
      </div>
      <p class="ayuda cal-leyenda"><span class="cal-ing">+ingresos</span> · <span class="cal-gas">−gastos</span> · <i class="cal-pago"></i> pago por venir · k = mil, M = millón</p>
    </section>
    ${sel ? `
      <section class="grupo-dia">
        <h4>${capital(fmtDia.format(new Date(sel + 'T12:00:00-05:00')))}${xs ? ` · <span class="monto-ingreso">+${pesos(xs.ing)}</span> · −${pesos(xs.gas)}` : ''}</h4>
        ${pagosDia.length ? `<div class="lista">${pagosDia.map((p) => `
          <button class="fila" data-vista="deudas"><span class="fila-ico">${esc(p.d.icono || '📅')}</span>
            <span class="fila-texto"><b>${esc(p.d.nombre)}</b><small>📅 Pago por venir</small></span>
            <span class="monto-fila">${montoPago(p)}</span></button>`).join('')}</div>` : ''}
        ${delDia.length ? `<div class="lista">${delDia.map(fila).join('')}</div>` : !pagosDia.length ? '<p class="ayuda">No hay movimientos este día.</p>' : ''}
      </section>` : '<p class="ayuda">Toca un día para ver sus movimientos.</p>'}`;
}

function vistaMovimientos() {
  const filtros = [['todos', 'Todos'], ['personal', 'Personal'], ['trabajo', 'Trabajo']];
  return `
    <header class="cabecera"><h1>Movimientos</h1>${est.busqueda.trim() ? '' : selectorMes()}</header>
    <label class="buscador">
      <svg viewBox="0 0 24 24" class="ico"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      <input id="buscar" type="search" enterkeyhint="search" autocomplete="off"
        placeholder="Buscar: nombre, nota, categoría o monto" value="${esc(est.busqueda)}" aria-label="Buscar movimientos">
    </label>
    <div class="filtros">${filtros.map(([v, t]) => `<button class="chip ${est.filtro === v ? 'chip-activo' : ''}" data-accion="filtro" data-valor="${v}">${t}</button>`).join('')}</div>
    ${est.busqueda.trim() ? '' : `<div class="segmentado periodo">
      <button type="button" class="${est.modoMov !== 'calendario' ? 'activo' : ''}" data-accion="modo-mov" data-valor="lista">📋 Lista</button>
      <button type="button" class="${est.modoMov === 'calendario' ? 'activo' : ''}" data-accion="modo-mov" data-valor="calendario">📅 Calendario</button>
    </div>`}
    <div id="resultados">${est.modoMov === 'calendario' && !est.busqueda.trim() ? calendarioMes() : listaMovimientos()}</div>`;
}

function fila(m) {
  const c = categoria(m.categoria_id);
  const sinClasificar = m.estado !== 'clasificado';
  if (esInterno(m)) {
    return `
    <button class="fila" data-accion="editar" data-id="${m.id}">
      <span class="fila-ico">${m.deuda_id && esMeta(m.deuda_id) ? esc(deuda(m.deuda_id).icono || '🐷') : m.deuda_id && deuda(m.deuda_id)?.tipo === 'me_deben' ? '🤝' : '🔄'}</span>
      <span class="fila-texto">
        <b>${esc(m.contraparte || 'Sin descripción')}</b>
        <small>${m.adjunto ? '🧾 ' : ''}${m.deuda_id && esMeta(m.deuda_id) ? `🐷 ${m.tipo === 'ingreso' ? 'Sacaste de' : 'Ahorro ·'} ${esc(deuda(m.deuda_id).nombre)}` : m.deuda_id && deuda(m.deuda_id)?.tipo === 'me_deben' ? `🤝 Te lo debe ${esc(deuda(m.deuda_id).nombre)}` : 'Entre mis cuentas'}${m.nota ? ` · ${esc(m.nota)}` : ''}</small>
        <small class="fecha-fila">${fmtCorta.format(new Date(fechaMov(m)))}</small>
      </span>
      <span class="monto-fila monto-interno">${m.tipo === 'ingreso' ? '+' : '−'}${pesos(m.monto)}</span>
    </button>`;
  }
  return `
    <button class="fila" data-accion="editar" data-id="${m.id}">
      <span class="fila-ico ${m.ambito ? 'ico-' + m.ambito : ''}">${sinClasificar ? '•' : esc(c?.icono || '•')}</span>
      <span class="fila-texto">
        <b>${esc(m.contraparte || 'Sin descripción')}</b>
        <small>${m.adjunto ? '🧾 ' : ''}${sinClasificar ? '<span class="pend">Por clasificar</span>' : m.deuda_id ? (m.tipo === 'ingreso' ? `🤝 Pago de ${esc(deuda(m.deuda_id)?.nombre || 'alguien que te debe')}` : `💳 Abono a ${esc(deuda(m.deuda_id)?.nombre || 'una deuda')}`) : `${m.ambito === 'trabajo' ? 'Trabajo' : 'Personal'} · ${esc(c?.nombre || '')}`}${m.origen === 'manual' ? ' · Manual' : ''}${m.nota ? ` · ${esc(m.nota)}` : ''}</small>
        <small class="fecha-fila">${fmtCorta.format(new Date(fechaMov(m)))}</small>
      </span>
      <span class="monto-fila monto-${m.tipo}">${m.tipo === 'ingreso' ? '+' : '−'}${pesos(m.monto)}</span>
    </button>`;
}

// ── RESUMEN ──
function selectorPeriodo() {
  return `
    <div class="segmentado periodo">
      <button type="button" class="${est.periodo === 'mes' ? 'activo' : ''}" data-accion="periodo" data-valor="mes">Mes</button>
      <button type="button" class="${est.periodo === 'anio' ? 'activo' : ''}" data-accion="periodo" data-valor="anio">Año</button>
    </div>`;
}
function selectorAnio() {
  return `
    <div class="selector-mes">
      <button class="btn-icono" data-accion="anio" data-paso="-1" aria-label="Año anterior"><svg viewBox="0 0 24 24" class="ico"><path d="M15 18l-6-6 6-6"/></svg></button>
      <span>${est.anio}</span>
      <button class="btn-icono" data-accion="anio" data-paso="1" aria-label="Año siguiente"><svg viewBox="0 0 24 24" class="ico"><path d="M9 18l6-6-6-6"/></svg></button>
    </div>`;
}

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const MESES_LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// Datos del año: totales por mes, por ámbito y por categoría.
function datosAnio(anio) {
  const lista = movReales().filter((m) => m.tipo && m.monto && !esInterno(m) && fechaMov(m) && mesDe(fechaMov(m)).startsWith(anio + '-'));
  const meses = MESES_CORTOS.map((corto, i) => ({ corto, largo: MESES_LARGOS[i], ing: 0, gas: 0 }));
  const amb = { personal: { ing: 0, gas: 0 }, trabajo: { ing: 0, gas: 0 } };
  const porCat = {};
  for (const m of lista) {
    const v = Number(m.monto);
    const i = Number(mesDe(fechaMov(m)).slice(5)) - 1;
    meses[i][m.tipo === 'ingreso' ? 'ing' : 'gas'] += v;
    if (amb[m.ambito]) amb[m.ambito][m.tipo === 'ingreso' ? 'ing' : 'gas'] += v;
    if (m.tipo === 'gasto') {
      const k = m.estado === 'clasificado' ? m.categoria_id : 'sin';
      porCat[k] = (porCat[k] || 0) + v;
    }
  }
  const anioActual = Number(mesDe(new Date()).slice(0, 4));
  const ultimo = anio < anioActual ? 12 : anio === anioActual ? Number(mesDe(new Date()).slice(5)) : 0;
  const primero = meses.findIndex((x) => x.ing || x.gas);
  const nMeses = primero < 0 ? 1 : Math.max(1, ultimo - primero);
  const ingresos = meses.reduce((s, x) => s + x.ing, 0);
  const gastos = meses.reduce((s, x) => s + x.gas, 0);
  return { lista, meses, amb, porCat, ultimo, nMeses, ingresos, gastos };
}

// "Redondea" el máximo del eje a un número bonito (1, 2, 2,5 o 5 × potencia de 10).
function ejeBonito(max) {
  if (max <= 0) return { tope: 100000, paso: 25000 };
  const bruto = max / 4;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const n = bruto / mag;
  const paso = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  return { tope: paso * Math.ceil(max / paso), paso };
}
function compacto(n) {
  if (n >= 1e6) return `$${(n / 1e6).toLocaleString('es-CO', { maximumFractionDigits: 1 })} M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3).toLocaleString('es-CO')} mil`;
  return `$${n}`;
}
// Barra con las esquinas de arriba redondeadas (4 px) y base recta sobre el eje.
function barra(x, y, w, h) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function graficoMeses(d) {
  const ancho = $('.contenido')?.clientWidth || window.innerWidth;
  const W = Math.round(Math.min(680, Math.max(300, ancho - 64))), H = W < 480 ? 210 : 240;
  const izq = 50, der = 4, arr = 10, abj = 24;
  const plotW = W - izq - der, plotH = H - arr - abj;
  const max = Math.max(0, ...d.meses.map((x) => Math.max(x.ing, x.gas)));
  const { tope, paso } = ejeBonito(max);
  const y = (v) => arr + plotH - (v / tope) * plotH;
  const col = plotW / 12;
  const bw = Math.max(4, Math.min(16, (col - (W < 480 ? 6 : 12)) / 2));
  let lineas = '';
  for (let v = 0; v <= tope + 1e-6; v += paso) {
    lineas += `<line x1="${izq}" x2="${W - der}" y1="${y(v)}" y2="${y(v)}" class="${v === 0 ? 'eje' : 'rejilla'}"/>
      <text x="${izq - 8}" y="${y(v) + 4}" text-anchor="end" class="etq-eje">${compacto(v)}</text>`;
  }
  const barras = d.meses.map((m, i) => {
    const cx = izq + col * i + col / 2;
    const futuro = i + 1 > d.ultimo;
    return `
      <g class="col-mes ${futuro ? 'futuro' : ''}" data-col="${i}">
        <path d="${barra(cx - bw - 1, y(m.ing), bw, y(0) - y(m.ing))}" class="b-ing"/>
        <path d="${barra(cx + 1, y(m.gas), bw, y(0) - y(m.gas))}" class="b-gas"/>
        <text x="${cx}" y="${H - 8}" text-anchor="middle" class="etq-eje">${m.corto}</text>
        <rect x="${izq + col * i}" y="${arr}" width="${col}" height="${plotH + abj}" class="zona-toque"
          data-mes="${m.largo}" data-ing="${m.ing}" data-gas="${m.gas}"/>
      </g>`;
  }).join('');
  const resumenTexto = d.meses.filter((m) => m.ing || m.gas)
    .map((m) => `${m.largo}: ingresos ${pesos(m.ing)}, gastos ${pesos(m.gas)}`).join('; ');
  return `
    <div class="leyenda">
      <span><i class="sw sw-ing"></i>Ingresos</span>
      <span><i class="sw sw-gas"></i>Gastos</span>
    </div>
    <div class="grafico">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ingresos y gastos por mes. ${esc(resumenTexto) || 'Sin datos'}">
        ${lineas}${barras}
      </svg>
      <div class="tip" hidden></div>
    </div>`;
}

function vistaAnio() {
  const d = datosAnio(est.anio);
  const balance = d.ingresos - d.gastos;
  const tra = d.amb.trabajo, per = d.amb.personal;
  const filasCat = Object.entries(d.porCat).map(([k, v]) => {
    const c = k === 'sin' ? { nombre: 'Sin clasificar', icono: '•', ambito: 'sin' } : categoria(Number(k)) || { nombre: 'Otra', icono: '•' };
    return { c, v };
  }).sort((a, b) => b.v - a.v);
  const maxCat = Math.max(1, ...filasCat.map((x) => x.v));
  const conDatos = d.meses.some((m) => m.ing || m.gas);
  return `
    <header class="cabecera"><h1>Resumen</h1>${selectorAnio()}</header>
    ${selectorPeriodo()}
    <section class="kpis">
      <div class="kpi"><small>Ingresos ${est.anio}</small><b class="monto-ingreso">${pesos(d.ingresos)}</b></div>
      <div class="kpi"><small>Gastos ${est.anio}</small><b>${pesos(d.gastos)}</b></div>
      <div class="kpi kpi-balance ${balance < 0 ? 'negativo' : ''}"><small>Balance del año</small><b>${balance < 0 ? '−' : ''}${pesos(Math.abs(balance))}</b></div>
    </section>

    <section class="panel">
      <h3>Mes a mes</h3>
      ${conDatos ? graficoMeses(d) : '<p class="ayuda">Todavía no hay movimientos en este año.</p>'}
      ${conDatos ? `
      <details class="tabla-det">
        <summary>Ver tabla por mes</summary>
        <table class="tabla">
          <thead><tr><th>Mes</th><th>Ingresos</th><th>Gastos</th><th>Balance</th></tr></thead>
          <tbody>${d.meses.map((m, i) => (i + 1 > d.ultimo && !m.ing && !m.gas) ? '' : `
            <tr><td>${m.largo}</td><td>${pesos(m.ing)}</td><td>${pesos(m.gas)}</td>
              <td class="${m.ing - m.gas < 0 ? 'neg' : ''}">${m.ing - m.gas < 0 ? '−' : ''}${pesos(Math.abs(m.ing - m.gas))}</td></tr>`).join('')}
          </tbody>
          <tfoot><tr><td>Total</td><td>${pesos(d.ingresos)}</td><td>${pesos(d.gastos)}</td><td>${balance < 0 ? '−' : ''}${pesos(Math.abs(balance))}</td></tr></tfoot>
        </table>
      </details>` : ''}
    </section>

    <section class="panel">
      <h3>Para tu declaración de renta</h3>
      <p class="ayuda">Tus ingresos y gastos de <b>trabajo</b> en ${est.anio}. Útil para tu contador o para hacer la declaración.</p>
      <div class="renta">
        <p>Ingresos de trabajo <span>${pesos(tra.ing)}</span></p>
        <p>Gastos de trabajo <span>${pesos(tra.gas)}</span></p>
        <p class="neto">Ganancia neta de trabajo <span>${pesos(tra.ing - tra.gas)}</span></p>
        <p>Ingresos personales <span>${pesos(per.ing)}</span></p>
      </div>
      <p class="ayuda nota-renta">💡 Guarda los soportes (facturas, cuentas de cobro) de tus gastos de trabajo: algunos se pueden deducir. Confírmalo siempre con un contador.</p>
      <button class="btn btn-primario" data-accion="exportar" data-formato="xlsx" data-alcance="anio">Descargar Excel ${est.anio}</button>
    </section>

    <section class="panel">
      <h3>Gastos por categoría</h3>
      <p class="ayuda">Con el promedio al mes. Te sirve como guía si algún día quieres ponerte un presupuesto.</p>
      ${!filasCat.length ? '<p class="ayuda">Sin gastos este año.</p>' : `<div class="barras">${filasCat.map(({ c, v }) => `
        <div class="barra-fila">
          <div class="barra-etq"><span>${esc(c.icono)} ${esc(c.nombre)}</span><span><b>${pesos(v)}</b> <small>· ${pesos(v / d.nMeses)}/mes</small></span></div>
          <div class="barra-pista"><span class="barra-relleno r-${c.ambito}" style="width:${(v / maxCat) * 100}%"></span></div>
        </div>`).join('')}</div>`}
    </section>`;
}

function vistaResumen() {
  if (est.periodo === 'anio') return vistaAnio();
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
    ${selectorPeriodo()}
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

    ${panelPresupuestos(est.mes)}
    ${panelComparacion(est.mes)}

    <section class="panel">
      <h3>Gastos por categoría</h3>
      ${!filasCat.length ? '<p class="ayuda">Sin gastos este mes.</p>' : `<div class="barras">${filasCat.map(({ c, v }) => `
        <div class="barra-fila">
          <div class="barra-etq"><span>${esc(c.icono)} ${esc(c.nombre)}</span><span><b>${pesos(v)}</b> <small>${Math.round((v / totalGas) * 100)}%</small></span></div>
          <div class="barra-pista"><span class="barra-relleno r-${c.ambito}" style="width:${(v / maxCat) * 100}%"></span></div>
        </div>`).join('')}</div>`}
    </section>

    ${est.mes === mesDe(new Date()) ? panelSuscripciones() : ''}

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

// ── EXCEL ──
// Carga la versión de la librería de Excel que sí guarda colores y negrillas (si falla, usa la normal).
async function libExcel() {
  if (window.XLSX?.utils) return window.XLSX;
  try {
    await new Promise((ok, mal) => { const s = document.createElement('script'); s.src = 'vendor/xlsx-estilos.min.js'; s.onload = ok; s.onerror = mal; document.head.append(s); });
    if (window.XLSX?.utils) return window.XLSX;
  } catch { /* sin colores */ }
  return import('../vendor/xlsx.mjs');
}
const XL = {
  morado: '4F46E5', verde: '1A7F4B', rojo: 'C0392B', gris: '8A8A8A', fondo: 'EEF0FF', total: 'F3F4F6',
  pesos: '#,##0;[Red]-#,##0', pct: '0%',
};
// Arma una hoja a partir de filas (listas). Cada fila puede llevar una marca: { titulo }, { encabezado }, { total }.
// Los números salen con formato de pesos; las columnas en `colorSigno` van en verde si son positivas y rojo si son negativas.
function hojaExcel(X, filas, { anchos = [], pct = [], colorSigno = [], filtro = null } = {}) {
  const aoa = filas.map((f) => (Array.isArray(f) ? f : f.celdas || []));
  const h = X.utils.aoa_to_sheet(aoa);
  h['!cols'] = anchos.map((wch) => ({ wch }));
  filas.forEach((f, r) => {
    const marca = Array.isArray(f) ? {} : f;
    aoa[r].forEach((v, c) => {
      const ref = X.utils.encode_cell({ r, c });
      const cel = h[ref]; if (!cel) return;
      const s = { font: {}, alignment: { vertical: 'center' } };
      if (typeof v === 'number') {
        const esPct = pct.includes(c) && !marca.encabezado;
        cel.z = esPct ? XL.pct : XL.pesos; s.numFmt = cel.z;
        if (colorSigno.includes(c) && v) s.font.color = { rgb: v > 0 ? XL.verde : XL.rojo };
      }
      if (marca.color && typeof v === 'number') s.font.color = { rgb: marca.color };
      if (marca.titulo) Object.assign(s.font, { bold: true, sz: 15, color: { rgb: XL.morado } });
      if (marca.sub) Object.assign(s.font, { italic: true, color: { rgb: XL.gris } });
      if (marca.encabezado) { Object.assign(s.font, { bold: true, color: { rgb: 'FFFFFF' } }); s.fill = { patternType: 'solid', fgColor: { rgb: XL.morado } }; }
      if (marca.total) { s.font.bold = true; s.fill = { patternType: 'solid', fgColor: { rgb: XL.total } }; s.border = { top: { style: 'thin', color: { rgb: XL.gris } } }; }
      cel.s = s;
    });
  });
  if (filtro) h['!autofilter'] = { ref: filtro };
  return h;
}
// Totales de un mes (sin lo que es entre mis cuentas), también separados en personal y trabajo.
function totalesExcel(mes) {
  const t = { ing: 0, gas: 0, personal: { ing: 0, gas: 0 }, trabajo: { ing: 0, gas: 0 }, n: 0, sin: 0 };
  for (const m of movReales()) {
    if (!m.tipo || !m.monto || !fechaMov(m) || esInterno(m) || mesDe(fechaMov(m)) !== mes) continue;
    const k = m.tipo === 'ingreso' ? 'ing' : 'gas', v = Number(m.monto);
    t[k] += v; t.n++;
    if (t[m.ambito]) t[m.ambito][k] += v;
    if (m.estado !== 'clasificado') t.sin++;
  }
  return t;
}
const enMes = (m, mes) => fechaMov(m) && mesDe(fechaMov(m)) === mes;
const fechaExcel = (f) => { const p = partesBogota(f); return `${p.year}-${p.month}-${p.day}`; };

function hojasDelMes(X, libro, mes) {
  const nom = nombreMes(mes), antes = mesAnterior(mes), nomAntes = nombreMes(antes).split(' ')[0];
  const a = totalesExcel(mes), b = totalesExcel(antes);
  // 1. Resumen
  const fila = (txt, x, y) => ({ celdas: [txt, x, y, x - y] });
  const r = [
    { titulo: true, celdas: [`Mis cuentas · ${nom}`] },
    { sub: true, celdas: [`Hecho el ${fechaExcel(new Date())} · ${a.n} movimientos`] },
    [],
    { encabezado: true, celdas: ['', 'Este mes', `En ${nomAntes.toLowerCase()}`, 'Diferencia'] },
    fila('💰 Entró (ingresos)', a.ing, b.ing),
    fila('💸 Salió (gastos)', a.gas, b.gas),
    { total: true, ...fila('✅ Te quedó', a.ing - a.gas, b.ing - b.gas) },
    [],
    { encabezado: true, celdas: ['', 'Ingresos', 'Gastos', 'Te quedó'] },
    ['🏠 Personal', a.personal.ing, a.personal.gas, a.personal.ing - a.personal.gas],
    ['💼 Trabajo', a.trabajo.ing, a.trabajo.gas, a.trabajo.ing - a.trabajo.gas],
  ];
  if (b.gas) {
    const dif = a.gas - b.gas;
    r.push([], { sub: true, celdas: [dif > 0 ? `Gastaste ${pesos(dif)} más que en ${nomAntes.toLowerCase()}.` : dif < 0 ? `Gastaste ${pesos(-dif)} menos que en ${nomAntes.toLowerCase()} 👏` : `Gastaste lo mismo que en ${nomAntes.toLowerCase()}.`] });
  }
  XLSX_agregar(X, libro, hojaExcel(X, r, { anchos: [26, 16, 16, 16], colorSigno: [3] }), 'Resumen');

  // 2. Por categoría (gastos con presupuesto, luego ingresos)
  const porCat = (tipo) => {
    const x = {};
    for (const m of movReales()) if (m.tipo === tipo && m.monto && !esInterno(m) && enMes(m, mes)) {
      const k = m.estado === 'clasificado' && m.categoria_id ? m.categoria_id : 'sin';
      x[k] = (x[k] || 0) + Number(m.monto);
    }
    return Object.entries(x).sort((p, q) => q[1] - p[1]);
  };
  const tope = presupuestos();
  const nombreCat = (k) => (k === 'sin' ? 'Sin clasificar' : `${categoria(Number(k))?.icono || ''} ${categoria(Number(k))?.nombre || 'Otra'}`.trim());
  const ambCat = (k) => ({ trabajo: 'Trabajo', personal: 'Personal' })[categoria(Number(k))?.ambito] || '';
  const gastos = porCat('gasto'), ingresos = porCat('ingreso');
  const c = [
    { titulo: true, celdas: [`En qué se fue la plata · ${nom}`] }, [],
    { encabezado: true, celdas: ['Categoría', 'Personal/Trabajo', 'Gastado', '% del total', 'Presupuesto', 'Te sobra / te pasaste'] },
    ...gastos.map(([k, v]) => {
      const t = Number(tope[k]) || 0;
      return { celdas: [nombreCat(k), ambCat(k), v, a.gas ? v / a.gas : 0, t || '', t ? t - v : ''] };
    }),
    { total: true, celdas: ['Total gastos', '', a.gas, a.gas ? 1 : 0, '', ''] },
    [],
    { encabezado: true, celdas: ['De dónde entró', 'Personal/Trabajo', 'Recibido', '% del total'] },
    ...ingresos.map(([k, v]) => [nombreCat(k), ambCat(k), v, a.ing ? v / a.ing : 0]),
    { total: true, celdas: ['Total ingresos', '', a.ing, a.ing ? 1 : 0] },
  ];
  XLSX_agregar(X, libro, hojaExcel(X, c, { anchos: [28, 16, 14, 11, 14, 20], pct: [3], colorSigno: [5] }), 'Por categoría');

  // 3. Deudas
  const deudas = soloDeudas();
  if (deudas.length) {
    const abonosMes = deudas.flatMap((d) => abonosDe(d, movReales()).filter((m) => enMes(m, mes)).map((m) => ({ d, m })))
      .sort((p, q) => fechaMov(p.m).localeCompare(fechaMov(q.m)));
    const filas = [
      { titulo: true, celdas: [`Deudas · ${nom}`] }, [],
      { encabezado: true, celdas: ['Deuda', 'Abonaste este mes', 'Te falta hoy', 'Cuota', 'Próximo pago'] },
      ...deudas.map((d) => [d.nombre, abonosDe(d, movReales()).filter((m) => enMes(m, mes)).reduce((s, m) => s + Number(m.monto), 0),
        falta(d), Number(d.cuota) || '', d.proximo_pago || '']),
      { total: true, celdas: ['Total', abonosMes.reduce((s, x) => s + Number(x.m.monto), 0), deudas.reduce((s, d) => s + falta(d), 0), '', ''] },
    ];
    if (abonosMes.length) {
      filas.push([], { encabezado: true, celdas: ['Fecha', 'Deuda', 'Valor', 'A qué fue', ''] },
        ...abonosMes.map(({ d, m }) => [fechaExcel(fechaMov(m)), d.nombre, Number(m.monto), textoAbono(d, m)]));
    }
    const compras = deudas.flatMap((d) => comprasDe(d).map((cc) => ({ d, c: cc })));
    if (compras.length) {
      filas.push([], { encabezado: true, celdas: ['Compra', 'Deuda', 'Valor', 'Cuotas pagadas', 'Abonado (total)'] },
        ...compras.map(({ d, c: cc }) => [cc.nombre, d.nombre, Number(cc.valor) || '', `${cc.cuotas_pagadas} de ${cc.cuotas_total}`, abonadoCompra(cc) || '']));
    }
    XLSX_agregar(X, libro, hojaExcel(X, filas, { anchos: [24, 18, 16, 30, 16] }), 'Deudas');
  }

  // 4. Te deben
  const personas = meDeben();
  if (personas.length) {
    const delMesP = (d, tipo) => movReales().filter((m) => m.deuda_id === d.id && m.tipo === tipo && enMes(m, mes));
    const suma = (l) => l.reduce((s, m) => s + Number(m.monto), 0);
    const filas = [
      { titulo: true, celdas: [`Te deben · ${nom}`] }, [],
      { encabezado: true, celdas: ['Persona', 'Te debe hoy', 'Te pagó este mes', 'Pagaste por ella/él este mes', 'Cuota'] },
      ...personas.map((d) => [d.nombre, debeHoy(d).debe, suma(delMesP(d, 'ingreso')), suma(delMesP(d, 'gasto')), Number(d.cuota) ? `${pesos(d.cuota)} ${cadaTxt(d)}` : '']),
      { total: true, celdas: ['Total', personas.reduce((s, d) => s + Math.max(0, debeHoy(d).debe), 0), personas.reduce((s, d) => s + suma(delMesP(d, 'ingreso')), 0), personas.reduce((s, d) => s + suma(delMesP(d, 'gasto')), 0), ''] },
    ];
    const movs = personas.flatMap((d) => movReales().filter((m) => m.deuda_id === d.id && enMes(m, mes)).map((m) => ({ d, m })))
      .sort((p, q) => fechaMov(p.m).localeCompare(fechaMov(q.m)));
    if (movs.length) {
      filas.push([], { encabezado: true, celdas: ['Fecha', 'Persona', 'Valor', 'Qué fue', ''] },
        ...movs.map(({ d, m }) => ({ color: m.tipo === 'ingreso' ? XL.verde : XL.rojo, celdas: [fechaExcel(fechaMov(m)), d.nombre, Number(m.monto), m.tipo === 'ingreso' ? 'Te pagó' : 'Pagaste por ella/él'] })));
    }
    XLSX_agregar(X, libro, hojaExcel(X, filas, { anchos: [22, 16, 18, 26, 18] }), 'Te deben');
  }

  // 5. Ahorros
  const ms = metas();
  if (ms.length) {
    const mov = (d, tipo) => movReales().filter((m) => m.deuda_id === d.id && m.tipo === tipo && enMes(m, mes)).reduce((s, m) => s + Number(m.monto), 0);
    const filas = [
      { titulo: true, celdas: [`Ahorros · ${nom}`] }, [],
      { encabezado: true, celdas: ['Meta', 'Metiste este mes', 'Sacaste este mes', 'Llevas', 'Meta', '% logrado', 'Para cuándo'] },
      ...ms.map((d) => { const l = ahorrado(d), o = Number(d.cuota) || 0; return [d.nombre, mov(d, 'gasto'), mov(d, 'ingreso'), l, o || '', o ? Math.min(1, l / o) : '', d.proximo_pago || '']; }),
      { total: true, celdas: ['Total', ms.reduce((s, d) => s + mov(d, 'gasto'), 0), ms.reduce((s, d) => s + mov(d, 'ingreso'), 0), ms.reduce((s, d) => s + ahorrado(d), 0), '', '', ''] },
    ];
    XLSX_agregar(X, libro, hojaExcel(X, filas, { anchos: [22, 16, 16, 14, 14, 11, 14], pct: [5] }), 'Ahorros');
  }
}
function XLSX_agregar(X, libro, hoja, nombre) { X.utils.book_append_sheet(libro, hoja, nombre); }

async function exportar(formato, alcance) {
  const lista = (alcance === 'mes' ? delMes()
    : alcance === 'anio' ? movReales().filter((m) => fechaMov(m) && mesDe(fechaMov(m)).startsWith(est.anio + '-'))
    : movReales())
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
      Deuda: m.deuda_id ? deuda(m.deuda_id)?.nombre || '' : '',
      Origen: m.origen === 'manual' ? 'Manual' : 'SMS',
      Estado: m.estado === 'clasificado' ? 'Clasificado' : 'Por clasificar',
    };
  });
  const nombre = `mis-cuentas-${alcance === 'mes' ? est.mes : alcance === 'anio' ? est.anio : 'todo'}`;
  if (formato === 'csv') {
    const cols = Object.keys(filas[0] || { Fecha: '' });
    const celda = (v) => (typeof v === 'number' ? String(v) : `"${String(v).replace(/"/g, '""')}"`);
    const csv = '﻿' + [cols.join(';'), ...filas.map((f) => cols.map((k) => celda(f[k])).join(';'))].join('\r\n');
    return descargar(new Blob([csv], { type: 'text/csv;charset=utf-8' }), nombre + '.csv');
  }
  aviso('Preparando Excel…');
  const X = await libExcel();
  // Movimientos: encabezado de color, gastos en rojo, ingresos en verde, filtros y totales al final.
  const cols = ['Fecha', 'Hora', 'Tipo', 'Personal/Trabajo', 'Categoría', 'Descripción', 'Monto', 'Monto con signo', 'Nota', 'Deuda', 'Origen', 'Estado'];
  const reales = lista.filter((m) => !esInterno(m));
  const ing = reales.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + Number(m.monto || 0), 0);
  const gas = reales.filter((m) => m.tipo === 'gasto').reduce((s, m) => s + Number(m.monto || 0), 0);
  const vacia = (txt, i, v) => { const f = cols.map(() => ''); f[5] = txt; f[i] = v; return f; };
  const filasMov = [
    { encabezado: true, celdas: cols },
    ...filas.map((f, i) => ({ color: esInterno(lista[i]) ? XL.gris : lista[i].tipo === 'ingreso' ? XL.verde : XL.rojo, celdas: cols.map((k) => f[k]) })),
    [],
    { total: true, color: XL.verde, celdas: vacia('Total ingresos', 6, ing) },
    { total: true, color: XL.rojo, celdas: vacia('Total gastos', 6, gas) },
    { total: true, celdas: vacia('Te quedó', 7, ing - gas) },
  ];
  const hoja = hojaExcel(X, filasMov, { anchos: [12, 7, 16, 16, 24, 36, 14, 16, 30, 14, 9, 14], filtro: `A1:L${filas.length + 1}` });
  const libro = X.utils.book_new();
  if (alcance === 'mes') hojasDelMes(X, libro, est.mes);
  if (alcance === 'anio') {
    const d = datosAnio(est.anio);
    const porMes = [{ encabezado: true, celdas: ['Mes', 'Ingresos', 'Gastos', 'Balance'] },
      ...d.meses.map((m) => [m.largo, m.ing, m.gas, m.ing - m.gas]),
      { total: true, celdas: ['TOTAL', d.ingresos, d.gastos, d.ingresos - d.gastos] }];
    const renta = [{ encabezado: true, celdas: ['Concepto', 'Valor'] },
      ['Ingresos de trabajo', d.amb.trabajo.ing], ['Gastos de trabajo', d.amb.trabajo.gas],
      { total: true, celdas: ['Ganancia neta de trabajo', d.amb.trabajo.ing - d.amb.trabajo.gas] },
      ['Ingresos personales', d.amb.personal.ing], ['Gastos personales', d.amb.personal.gas]];
    XLSX_agregar(X, libro, hojaExcel(X, renta, { anchos: [28, 16] }), 'Para la renta');
    XLSX_agregar(X, libro, hojaExcel(X, porMes, { anchos: [14, 16, 16, 16], colorSigno: [3] }), 'Por mes');
  }
  XLSX_agregar(X, libro, hoja, 'Movimientos');
  X.writeFile(libro, nombre + '.xlsx');
}

function descargar(blob, nombre) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ── ANÁLISIS: así te fue, suscripciones y presupuestos ──
const catNombre = (id) => est.categorias.find((c) => c.nombre === id)?.id;
function planos() {
  return movReales().filter((m) => m.tipo && m.monto && fechaMov(m) && !esInterno(m)).map((m) => ({
    mes: mesDe(fechaMov(m)), dia: diaDe(fechaMov(m)), tipo: m.tipo, monto: Number(m.monto),
    cat: m.estado === 'clasificado' ? m.categoria_id ?? null : null, subtipo: m.subtipo, deuda: m.deuda_id,
    clave: normalizarClave(m.contraparte || ''), nombre: m.contraparte || '',
  }));
}
const etiquetaCat = (k) => {
  if (k === 'sin' || k == null) return '• Sin clasificar';
  const c = categoria(Number(k)); return c ? `${c.icono} ${c.nombre}` : '• Otra';
};
const flecha = (pct, bueno) => pct == null ? '' : `<span class="cambio ${pct === 0 ? '' : (pct > 0) === bueno ? 'cambio-bien' : 'cambio-mal'}">${pct > 0 ? '▲' : pct < 0 ? '▼' : '='} ${Math.abs(pct)}%</span>`;

// 📊 Comparación de un mes con el anterior
const noComparar = () => ['sin', catDeudas()?.id].filter(Boolean);
function panelComparacion(mes) {
  const hoy = diaDe(new Date());
  const enCurso = mes === hoy.slice(0, 7);
  const hasta = enCurso ? Number(hoy.slice(8)) : 31;
  const c = compararMeses(planos(), mes, { hastaDia: hasta, ignorar: noComparar() });
  if (!c.hayAnterior || !c.actual.n) return '';
  const fila = (x) => `<li><span>${esc(etiquetaCat(x.cat))}</span><b class="${x.dif > 0 ? 'cambio-mal' : 'cambio-bien'}">${x.dif > 0 ? '+' : '−'}${pesos(Math.abs(x.dif))}</b></li>`;
  return `
    <section class="panel">
      <h3>📊 Comparado con ${nombreMes(mesAnterior(mes)).split(' ')[0].toLowerCase()}</h3>
      ${enCurso ? `<p class="ayuda">Del 1 al ${hasta} de cada mes, para que sea justo.</p>` : ''}
      <div class="comparar">
        <div><small>Gastos</small><b>${pesos(c.actual.gas)}</b>${flecha(c.gastoPct, false)}<small class="antes">antes ${pesos(c.anterior.gas)}</small></div>
        <div><small>Ingresos</small><b>${pesos(c.actual.ing)}</b>${flecha(c.ingresoPct, true)}<small class="antes">antes ${pesos(c.anterior.ing)}</small></div>
      </div>
      ${c.subidas.length ? `<p class="ayuda">Donde gastaste <b>más</b>:</p><ul class="cambios">${c.subidas.slice(0, 3).map(fila).join('')}</ul>` : ''}
      ${c.bajadas.length ? `<p class="ayuda">Donde gastaste <b>menos</b>:</p><ul class="cambios">${c.bajadas.slice(0, 3).map(fila).join('')}</ul>` : ''}
    </section>`;
}

// Tarjeta de la bandeja los primeros días del mes: cómo te fue el mes que terminó.
function avisoMesPasado() {
  if (!est.deudasListas) return '';
  const hoy = diaDe(new Date());
  if (Number(hoy.slice(8)) > 10) return '';
  const mes = mesAnterior(hoy.slice(0, 7));
  if (est.preferencias.resumen_visto === mes) return '';
  const c = compararMeses(planos(), mes, { ignorar: noComparar() });
  if (c.actual.n < 3) return '';
  const balance = c.actual.ing - c.actual.gas;
  const abonos = planos().filter((m) => m.mes === mes && m.deuda && m.tipo === 'gasto').reduce((s, m) => s + m.monto, 0);
  const sube = c.subidas[0], baja = c.bajadas[0];
  return `
    <section class="panel mes-pasado">
      <h3>📊 Así te fue en ${nombreMes(mes).split(' ')[0].toLowerCase()}</h3>
      <div class="comparar">
        <div><small>Ganaste</small><b class="monto-ingreso">${pesos(c.actual.ing)}</b>${flecha(c.ingresoPct, true)}</div>
        <div><small>Gastaste</small><b>${pesos(c.actual.gas)}</b>${flecha(c.gastoPct, false)}</div>
      </div>
      <p class="mes-frase">${balance >= 0 ? `🎉 Te sobraron <b>${pesos(balance)}</b>.` : `😬 Gastaste <b>${pesos(-balance)}</b> más de lo que ganaste.`}</p>
      ${sube ? `<p class="ayuda">📈 Lo que más subió: <b>${esc(etiquetaCat(sube.cat))}</b> (+${pesos(sube.dif)})</p>` : ''}
      ${baja ? `<p class="ayuda">📉 Donde más ahorraste: <b>${esc(etiquetaCat(baja.cat))}</b> (−${pesos(-baja.dif)})</p>` : ''}
      ${abonos ? `<p class="ayuda">💳 Abonaste <b>${pesos(abonos)}</b> a tus deudas.</p>` : ''}
      <div class="botones-fila">
        <button class="btn btn-suave" data-accion="ver-mes" data-mes="${mes}">Ver todo</button>
        <button class="btn btn-primario" data-accion="mes-visto" data-mes="${mes}">¡Listo! 👍</button>
      </div>
    </section>`;
}

// 🔁 Suscripciones
function suscripciones() {
  const fuera = [catNombre('Servicios del hogar'), catDeudas()?.id].filter(Boolean);
  const movs = planos().filter((m) => !m.deuda && !fuera.includes(m.cat));
  return detectarSuscripciones(movs, { catSuscripciones: catNombre('Suscripciones'), mesActual: mesDe(new Date()),
    ignorar: est.preferencias.no_suscripcion || [] });
}
function panelSuscripciones() {
  const lista = suscripciones();
  if (!lista.length) return '';
  const total = lista.reduce((s, x) => s + x.monto, 0);
  return `
    <section class="panel">
      <h3>🔁 Tus suscripciones</h3>
      <p class="ayuda">Cobros que se repiten cada mes. Suman <b>${pesos(total)} al mes</b> (${pesos(total * 12)} al año).</p>
      <ul class="suscripciones">${lista.map((s) => `
        <li>
          <div><b>${esc(s.nombre)}</b><small>Último cobro ${diaCorto(s.ultimo)} · próximo ≈ ${diaCorto(sumarMes(s.ultimo, 1))}</small></div>
          <b>${pesos(s.monto)}</b>
          <button class="enlace" data-accion="no-suscripcion" data-clave="${esc(s.clave)}" aria-label="No es suscripción">No es</button>
        </li>`).join('')}</ul>
      <p class="ayuda">💡 ¿Hay alguna que ya no usas? Cancelarla es plata que te queda cada mes.</p>
    </section>`;
}
async function noEsSuscripcion(clave) {
  const lista = [...new Set([...(est.preferencias.no_suscripcion || []), clave])];
  await est.datos.guardarPreferencia('no_suscripcion', lista);
  est.preferencias.no_suscripcion = lista;
  aviso('Listo, ya no la cuento como suscripción'); pintar(true);
}

// 🎯 Presupuestos
const presupuestos = () => est.preferencias.presupuestos || {};
const sugeridos = () => sugerirPresupuestos(planos(), mesDe(new Date()), { excluir: [catDeudas()?.id].filter(Boolean) });
function gastoPorCat(mes) {
  const r = {};
  for (const m of planos()) if (m.mes === mes && m.tipo === 'gasto' && m.cat != null) r[m.cat] = (r[m.cat] || 0) + m.monto;
  return r;
}
function estadoPresupuestos(mes) {
  const gasto = gastoPorCat(mes);
  return Object.entries(presupuestos()).filter(([, tope]) => tope > 0).map(([cat, tope]) => {
    const g = gasto[cat] || 0;
    return { cat, tope, gasto: g, pct: Math.round((g / tope) * 100) };
  }).sort((a, b) => b.pct - a.pct);
}
function panelPresupuestos(mes) {
  const lista = estadoPresupuestos(mes);
  const esteMes = mes === mesDe(new Date());
  if (!lista.length) {
    if (!esteMes || !est.deudasListas) return '';
    const s = sugeridos();
    const cats = Object.entries(s.sugeridos).sort((a, b) => b[1] - a[1]);
    if (!cats.length) {
      return `
        <section class="panel">
          <h3>🎯 Presupuestos</h3>
          <p class="ayuda">Cuando lleves <b>2 meses completos</b> usando la app, te sugiero cuánto gastar en cada categoría según lo que gastas normalmente.${s.meses ? ' ¡Ya llevas 1, falta poquito!' : ''}</p>
          <button class="btn btn-suave" data-accion="editar-presupuestos">Ponerlos yo misma</button>
        </section>`;
    }
    return `
      <section class="panel">
        <h3>🎯 Presupuestos sugeridos</h3>
        <p class="ayuda">Según lo que gastaste en promedio los últimos ${s.meses} meses, te sugiero estos topes al mes:</p>
        <ul class="cambios">${cats.map(([c, v]) => `<li><span>${esc(etiquetaCat(c))}</span><b>${pesos(v)}</b></li>`).join('')}</ul>
        <p class="ayuda">Total: <b>${pesos(cats.reduce((t, [, v]) => t + v, 0))}</b> al mes. Te aviso cuando vayas llegando al tope.</p>
        <div class="botones-fila">
          <button class="btn btn-suave" data-accion="editar-presupuestos">Cambiar valores</button>
          <button class="btn btn-primario" data-accion="usar-presupuestos">Usar estos</button>
        </div>
      </section>`;
  }
  const tot = lista.reduce((t, x) => ({ tope: t.tope + x.tope, gasto: t.gasto + x.gasto }), { tope: 0, gasto: 0 });
  return `
    <section class="panel">
      <div class="panel-cab"><h3>🎯 Presupuesto del mes</h3><button class="enlace" data-accion="editar-presupuestos">Ajustar</button></div>
      <p class="ayuda">Llevas <b>${pesos(tot.gasto)}</b> de <b>${pesos(tot.tope)}</b>${tot.tope > tot.gasto ? ` · te quedan ${pesos(tot.tope - tot.gasto)}` : ''}.</p>
      <div class="barras">${lista.map((x) => `
        <div class="barra-fila">
          <div class="barra-etq"><span>${esc(etiquetaCat(x.cat))}</span><span><b>${pesos(x.gasto)}</b> <small>de ${pesos(x.tope)}</small></span></div>
          <div class="barra-pista"><span class="barra-relleno ${x.pct >= 100 ? 'r-pasado' : x.pct >= 80 ? 'r-cerca' : 'r-bien'}" style="width:${Math.min(100, x.pct)}%"></span></div>
          ${x.pct >= 100 ? `<small class="cambio-mal">Te pasaste por ${pesos(x.gasto - x.tope)}</small>` : x.pct >= 80 ? `<small class="aviso-cerca">Vas en ${x.pct}%, ¡ojo!</small>` : ''}
        </div>`).join('')}</div>
    </section>`;
}
function avisoPresupuesto() {
  const lista = estadoPresupuestos(mesDe(new Date())).filter((x) => x.pct >= 90);
  if (!lista.length) return '';
  const x = lista[0];
  const txt = x.pct >= 100 ? `Te pasaste del presupuesto de <b>${esc(etiquetaCat(x.cat))}</b> (${pesos(x.gasto)} de ${pesos(x.tope)})`
    : `Ya usaste el <b>${x.pct}%</b> de tu presupuesto de <b>${esc(etiquetaCat(x.cat))}</b>`;
  return `<button class="alerta alerta-respaldo" data-accion="ver-mes" data-mes="${mesDe(new Date())}">🎯 ${txt}${lista.length > 1 ? ` y ${lista.length - 1} más` : ''}. <b>Ver ›</b></button>`;
}
async function guardarPresupuestos(valores) {
  const limpio = Object.fromEntries(Object.entries(valores).filter(([, v]) => v > 0));
  await est.datos.guardarPreferencia('presupuestos', limpio);
  est.preferencias.presupuestos = limpio;
  aviso(Object.keys(limpio).length ? '🎯 Presupuestos guardados' : 'Presupuestos borrados'); pintar(true);
}
async function editarPresupuestos() {
  const actual = presupuestos(), sug = sugeridos().sugeridos;
  const cats = est.categorias.filter((c) => c.activa && c.tipo === 'gasto' && c.especial !== 'deudas')
    .sort((a, b) => ((actual[b.id] || sug[b.id] || 0) - (actual[a.id] || sug[a.id] || 0)) || a.ambito.localeCompare(b.ambito) || a.orden - b.orden);
  const promesa = dialogo({
    titulo: '🎯 Presupuestos del mes',
    cuerpo: `
      <p class="ayuda">Escribe cuánto quieres gastar como máximo cada mes. Deja en blanco las que no quieras controlar.</p>
      ${cats.map((c) => `
        <label class="campo-monto">${esc(c.icono)} ${esc(c.nombre)}${sug[c.id] ? ` <small class="ayuda">(sugerido ${pesos(sug[c.id])})</small>` : ''}
          ${campoPesos('p' + c.id, actual[c.id] ?? (Object.keys(actual).length ? null : sug[c.id]))}</label>`).join('')}`,
    aceptar: 'Guardar',
    peligro: Object.keys(actual).length ? 'Borrar todos' : null,
  });
  formatearPesos(dialogo.ultimo);
  const r = await promesa;
  if (!r) return;
  if (r.__peligro) { if (confirm('¿Borrar todos los presupuestos?')) await guardarPresupuestos({}); return; }
  await guardarPresupuestos(Object.fromEntries(cats.map((c) => [c.id, aNumero(r['p' + c.id]) || 0])));
}

// ── DEUDAS ──
const catDeudas = () => est.categorias.find((c) => c.especial === 'deudas');
const comprasDe = (d) => est.compras.filter((c) => c.deuda_id === d.id);
const calendarios = () => est.preferencias.calendario || {};
// Deuda que suma por cada cita de Google Calendar. Una sola cita por día: si la misma sesión
// aparece dos veces en el calendario (ej: la invitación y la que Gmail crea del correo), cuenta una vez.
const citasDe = (d) => {
  const cal = calendarios()[d.id];
  if (!cal) return null;
  const dias = new Set();
  return { ...cal, citas: (cal.citas || []).filter((c) => !dias.has(c.inicio.slice(0, 10)) && dias.add(c.inicio.slice(0, 10))) };
};
const seSuma = (d) => esRecurrente(d) || !!citasDe(d);
const estadoSuma = (d) => teDebe(d, movReales(), diaDe(new Date()), citasDe(d) ? citasDe(d).citas.map((c) => c.inicio) : null);
const falta = (d) => (citasDe(d) ? Math.max(0, estadoSuma(d).debe) : faltaDe(d, movReales(), diaDe(new Date())));
async function guardarCalendarios(obj) { await est.datos.guardarPreferencia('calendario', obj); est.preferencias.calendario = obj; }
const servicios = () => est.deudas.filter((d) => d.tipo === 'servicio');
const soloDeudas = () => est.deudas.filter((d) => !['servicio', 'me_deben', 'ahorro'].includes(d.tipo));
const deudasActivas = () => soloDeudas().filter((d) => seSuma(d) || falta(d) > 0);
const deuda = (id) => est.deudas.find((d) => d.id === id);
const fmtDiaCorto = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const diaCorto = (f) => fmtDiaCorto.format(new Date(f + 'T12:00:00Z')).replace('.', '');
function diasHasta(f) {
  return Math.round((Date.parse(f + 'T00:00:00Z') - Date.parse(diaDe(new Date()) + 'T00:00:00Z')) / 864e5);
}
function cuandoTxt(f, servicio) {
  const n = diasHasta(f);
  if (n < 0 && servicio) return '<b class="tarde">¿ya lo pagaste?</b>';
  if (n < 0) return `<b class="tarde">vencido hace ${-n} ${n === -1 ? 'día' : 'días'}</b>`;
  if (n === 0) return '<b class="tarde">vence hoy</b>';
  if (n === 1) return '<b class="tarde">vence mañana</b>';
  return n <= 5 ? `<b class="tarde">en ${n} días</b>` : `en ${n} días`;
}
// Deudas y servicios con fecha, ordenados. Los servicios llevan valor aproximado (promedio de tus pagos).
const proximosPagos = () => [
  ...deudasActivas().filter((d) => d.proximo_pago && !seSuma(d)).map((d) => ({ d, fecha: d.proximo_pago, monto: d.cuota ? Math.min(d.cuota, falta(d)) : null })),
  ...deudasActivas().filter(seSuma).map((d) => ({ d, fecha: proximaDe(d), monto: Number(d.cuota) || null })).filter((p) => p.fecha),
  ...servicios().filter((d) => d.proximo_pago).map((d) => ({ d, fecha: d.proximo_pago, monto: estadoServicio(d, movReales(), diaDe).monto, servicio: true, aprox: d.estimado })),
].sort((a, b) => a.fecha.localeCompare(b.fecha));
const fechaPago = (p) => `${p.aprox ? '~' : ''}${diaCorto(p.fecha)} · ${cuandoTxt(p.fecha, p.servicio)}`;
const montoPago = (p) => p.monto ? `${p.servicio ? '<small>aprox.</small> ' : ''}${pesos(p.monto)}` : '';

// Próximos pagos en la Bandeja (pantalla principal). Los de 3 días o menos (o vencidos) se resaltan.
function avisoPagos() {
  const lista = proximosPagos();
  if (!lista.length) return '';
  const urgente = lista.some((p) => diasHasta(p.fecha) <= 3);
  return `
    <button class="pagos-inicio ${urgente ? 'urgente' : ''}" data-vista="deudas">
      <span class="pagos-titulo">📅 Próximos pagos <small>Ver todo ›</small></span>
      ${lista.map((p) => `
        <span class="pago-inicio">
          <span><b>${esc(p.d.icono && p.servicio ? p.d.icono + ' ' : '')}${esc(p.d.nombre)}</b><small>${fechaPago(p)}</small></span>
          <span class="pago-valor">${montoPago(p)}</span>
        </span>`).join('')}
    </button>`;
}

// Cuánto te sobra en promedio al mes (últimos 3 meses completos), sin contar abonos a deudas.
function sobraPromedio() {
  const meses = [1, 2, 3].map((k) => desplazarMes(mesDe(new Date()), -k));
  const movs = movReales().filter((m) => m.tipo && m.monto && !esInterno(m) && !m.deuda_id && meses.includes(mesDe(fechaMov(m))));
  const conDatos = new Set(movs.map((m) => mesDe(fechaMov(m)))).size;
  if (!conDatos) return null;
  const neto = movs.reduce((s, m) => s + (m.tipo === 'ingreso' ? 1 : -1) * Number(m.monto), 0);
  return Math.round(neto / conDatos / 1000) * 1000;
}

function vistaDeudas() {
  if (!est.deudasListas) {
    return `
      <header class="cabecera"><h1>Deudas</h1></header>
      <div class="vacio"><div class="vacio-ico">💳</div><h2>Falta un pasito</h2>
        <p>Para usar las deudas hay que ejecutar la actualización <b>03</b> en Supabase (SQL Editor).</p>
        <button class="btn btn-suave" data-accion="recargar">Ya la ejecuté</button></div>`;
  }
  const activas = deudasActivas();
  const pagadas = soloDeudas().filter((d) => !seSuma(d) && falta(d) <= 0);
  const total = activas.reduce((s, d) => s + falta(d), 0);
  const delMesActual = movReales().filter((m) => fechaMov(m) && mesDe(fechaMov(m)) === mesDe(new Date()));
  const abonadoMes = delMesActual.filter((m) => m.deuda_id && m.tipo === 'gasto' && !esInterno(m) && !esMeta(m.deuda_id)).reduce((s, m) => s + Number(m.monto), 0);
  const ingresosMes = delMesActual.filter((m) => m.tipo === 'ingreso' && !esInterno(m)).reduce((s, m) => s + Number(m.monto), 0);
  const proximos = proximosPagos();
  return `
    <header class="cabecera">
      <div><h1>Deudas</h1><p class="sub">${activas.length ? `${activas.length} ${activas.length === 1 ? 'deuda activa' : 'deudas activas'}` : 'Sin deudas activas'}</p></div>
      <div class="botones-cab">
        <button class="btn btn-suave btn-chico" data-accion="captura">📷 Desde captura</button>
        <button class="btn btn-suave btn-chico" data-accion="nueva-deuda">+ Nueva</button>
      </div>
    </header>
    ${!soloDeudas().length ? `
      <div class="vacio"><div class="vacio-ico">💳</div><h2>Sin deudas registradas</h2>
        <p>Agrega lo que debes (Addi, un préstamo, un amigo…) y la app te ayuda a llevar la cuenta y a salir de ellas.</p>
        <button class="btn btn-primario" data-accion="captura">📷 Desde una captura</button>
        <button class="btn btn-suave" data-accion="nueva-deuda">Escribirla a mano</button></div>` : `
    <section class="kpis">
      <div class="kpi kpi-balance kpi-deuda"><small>Debes en total</small><b>${pesos(total)}</b></div>
      <div class="kpi"><small>Abonaste este mes</small><b>${pesos(abonadoMes)}</b></div>
      <div class="kpi"><small>De tus ingresos del mes</small><b>${ingresosMes ? Math.round((abonadoMes / ingresosMes) * 100) + ' %' : '—'}</b></div>
    </section>
    ${proximos.length ? `
      <section class="panel">
        <h3>📅 Próximos pagos</h3>
        <div class="proximos">${proximos.map((p) => `
          <div class="proximo"><span>${esc(p.d.icono || '💳')} <b>${esc(p.d.nombre)}</b></span>
            <span>${montoPago(p)}</span>
            <small>${fechaPago(p)}</small></div>`).join('')}</div>
      </section>` : ''}
    <div class="lista-deudas">${activas.map(tarjetaDeuda).join('')}</div>
    ${panelPlan(activas.filter((d) => !seSuma(d)))}
    ${pagadas.length ? `
      <section class="panel">
        <h3>🎉 Pagadas</h3>
        <div class="lista">${pagadas.map((d) => `
          <button class="fila" data-accion="editar-deuda" data-id="${d.id}">
            <span class="fila-ico">${esc(d.icono || '💳')}</span>
            <span class="fila-texto"><b>${esc(d.nombre)}</b><small>Pagada · ${abonosDe(d, movReales()).length} abonos</small></span>
            <span class="monto-fila monto-ingreso">✓</span>
          </button>`).join('')}</div>
      </section>` : ''}`}
    ${panelTeDeben()}
    ${panelServicios()}`;
}

// ── AHORROS (metas en tus bolsillos de Bancolombia) ──
const metas = () => est.deudas.filter((d) => d.tipo === 'ahorro');
const esMeta = (id) => deuda(id)?.tipo === 'ahorro';
const ahorrado = (d) => ahorradoEn(d, movReales());
const fmtFechaMeta = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function tarjetaMeta(d) {
  const llevas = ahorrado(d);
  const objetivo = Number(d.cuota) || 0;
  const pct = objetivo ? Math.min(100, Math.max(0, (llevas / objetivo) * 100)) : 0;
  const plan = porMesAhorro(d, llevas, diaDe(new Date()));
  const delMesA = movReales().filter((m) => m.deuda_id === d.id && mesDe(fechaMov(m)) === mesDe(new Date()));
  const neto = delMesA.reduce((s, m) => s + (m.tipo === 'ingreso' ? -1 : 1) * Number(m.monto), 0);
  const cumplida = objetivo && llevas >= objetivo;
  return `
    <article class="deuda meta">
      <button class="deuda-cab" data-accion="editar-meta" data-id="${d.id}">
        <span class="deuda-ico">${esc(d.icono || '🐷')}</span>
        <span class="deuda-nombre"><b>${esc(d.nombre)}</b>
          <small>${objetivo ? `Meta ${pesos(objetivo)}${d.proximo_pago ? ` · para el ${fmtFechaMeta.format(new Date(d.proximo_pago + 'T12:00:00Z'))}` : ''}` : 'Sin meta fija'}</small></span>
        <span class="deuda-falta"><small>Llevas</small><b class="monto-ingreso">${pesos(llevas)}</b></span>
      </button>
      ${objetivo ? `<div class="progreso progreso-meta" role="img" aria-label="Llevas ${Math.round(pct)}%"><span style="width:${pct}%"></span></div>` : ''}
      <p class="deuda-meta">${cumplida ? '🎉 <b>¡Meta cumplida!</b>'
        : objetivo ? `<b>${Math.round(pct)}%</b> · te faltan ${pesos(objetivo - llevas)}${plan ? (plan.meses === 1 ? ` · aparta <b>${pesos(plan.monto)}</b> antes del ${fmtFechaMeta.format(new Date(d.proximo_pago + 'T12:00:00Z'))}` : ` · aparta <b>${pesos(plan.monto)}</b> al mes (${plan.meses} meses)`) : ''}`
        : 'Ahorro libre, sin meta.'}</p>
      <div class="botones-fila">
        <button class="btn btn-primario btn-chico" data-accion="meter-ahorro" data-id="${d.id}">➕ Metí plata</button>
        <button class="btn btn-suave btn-chico" data-accion="sacar-ahorro" data-id="${d.id}">➖ Saqué</button>
      </div>
      <div class="deuda-pie"><span class="ayuda">${neto > 0 ? `Este mes metiste ${pesos(neto)} 💪` : neto < 0 ? `Este mes sacaste ${pesos(-neto)}` : 'Este mes aún no has ahorrado'}</span><span></span></div>
    </article>`;
}

function vistaAhorros() {
  if (!est.deudasListas) return '<header class="cabecera"><h1>Ahorros</h1></header><p class="ayuda">Primero ejecuta la actualización 03 en Supabase.</p>';
  const lista = metas();
  const total = lista.reduce((s, d) => s + ahorrado(d), 0);
  const mesAct = mesDe(new Date());
  const delMesA = movReales().filter((m) => m.deuda_id && esMeta(m.deuda_id) && mesDe(fechaMov(m)) === mesAct);
  const metiste = delMesA.filter((m) => m.tipo === 'gasto').reduce((s, m) => s + Number(m.monto), 0);
  const sacaste = delMesA.filter((m) => m.tipo === 'ingreso').reduce((s, m) => s + Number(m.monto), 0);
  return `
    <header class="cabecera">
      <div><h1>Ahorros</h1><p class="sub">${lista.length ? `${lista.length} ${lista.length === 1 ? 'meta' : 'metas'}` : 'Tus bolsillos de Bancolombia'}</p></div>
      <button class="btn btn-suave btn-chico" data-accion="nueva-meta">+ Nueva meta</button>
    </header>
    ${!lista.length ? `
      <div class="vacio"><div class="vacio-ico">🐷</div><h2>Empieza a ahorrar</h2>
        <p>Crea una meta (un viaje, emergencias, algo que quieras comprar) y la app te dice cuánto llevas y cuánto apartar cada mes.</p>
        <p class="ayuda">Cuando pases plata a tu <b>bolsillo de Bancolombia</b>, toca <b>"➕ Metí plata"</b> en la meta. No cuenta como gasto.</p>
        <button class="btn btn-primario" data-accion="nueva-meta">Crear mi primera meta</button></div>` : `
    <section class="kpis">
      <div class="kpi kpi-balance kpi-ahorro"><small>Tienes ahorrado</small><b>${pesos(total)}</b></div>
      <div class="kpi"><small>Metiste este mes</small><b class="monto-ingreso">${pesos(metiste)}</b></div>
      <div class="kpi"><small>Sacaste este mes</small><b>${pesos(sacaste)}</b></div>
    </section>
    <div class="lista-deudas">${lista.map(tarjetaMeta).join('')}</div>
    <p class="ayuda">💡 Como los bolsillos no mandan SMS, cuando pases plata toca <b>"➕ Metí plata"</b> (o <b>"➖ Saqué"</b>) en la meta. No cuenta como gasto ni como ingreso.</p>`}`;
}

// Crear / editar una meta. Devuelve la meta (o null).
async function editarMeta(id, pre = {}) {
  const d = id ? deuda(id) : null;
  const llevas = d ? ahorrado(d) : 0;
  const promesa = dialogo({
    titulo: d ? esc(d.nombre) : 'Nueva meta de ahorro',
    cuerpo: `
      <div class="dos">
        <label>Nombre<input name="nombre" required placeholder="Ej: Viaje, Emergencias" value="${esc(d?.nombre || pre.nombre || '')}"></label>
        <label>Ícono<input name="icono" maxlength="4" placeholder="🐷" value="${esc(d?.icono || '')}"></label>
      </div>
      <label class="campo-monto">¿Cuánto llevas ahorrado hoy?${campoPesos('llevas', Math.max(0, llevas))}</label>
      ${pre.despuesDe ? `<p class="ayuda">Sin contar este movimiento de ${pesos(pre.despuesDe)}: ese se suma solo.</p>` : ''}
      <div class="dos">
        <label class="campo-monto">¿Cuánto quieres juntar? <small class="ayuda">(opcional)</small>${campoPesos('objetivo', d?.cuota)}</label>
        <label>¿Para cuándo? <small class="ayuda">(opcional)</small><input name="fecha" type="date" value="${d?.proximo_pago || ''}"></label>
      </div>
      <label>Nombre del bolsillo en Bancolombia <small class="ayuda">(opcional)</small>
        <input name="claves" placeholder="Ej: Viaje" value="${esc((d?.claves || []).map(titulo).join(', '))}"></label>
      <p class="ayuda">💡 Si el SMS dice el nombre del bolsillo, la Bandeja te sugiere esta meta sola.</p>`,
    aceptar: d ? 'Guardar' : 'Crear meta',
    peligro: d ? 'Eliminar' : null,
  });
  formatearPesos(dialogo.ultimo);
  const r = await promesa;
  if (!r) return null;
  if (r.__peligro) {
    if (!confirm(`¿Eliminar la meta "${d.nombre}"? Los movimientos se quedan en tu historial.`)) return null;
    await est.datos.borrarDeuda(d.id);
    est.deudas = est.deudas.filter((x) => x.id !== d.id);
    for (const m of est.movimientos) if (m.deuda_id === d.id) m.deuda_id = null;
    aviso('Meta eliminada'); pintar(); return null;
  }
  const nueva = aNumero(r.llevas);
  const datos = {
    nombre: r.nombre.trim(), tipo: 'ahorro', icono: r.icono.trim() || '🐷',
    cuota: aNumero(r.objetivo) || null, proximo_pago: r.fecha || null,
    claves: r.claves.split(',').map((k) => normalizarClave(k)).filter(Boolean),
  };
  if (!d || nueva !== Math.max(0, llevas)) {
    // Desde ahora (o desde el movimiento con el que la creaste, para que ese sí se sume).
    const ahora = new Date(pre.desde && new Date(pre.desde) < new Date() ? pre.desde : Date.now()); ahora.setSeconds(0, 0);
    Object.assign(datos, { saldo: nueva, saldo_desde: ahora.toISOString() });
  }
  let x = d;
  if (d) Object.assign(d, await est.datos.actualizarDeuda(d.id, datos));
  else { x = await est.datos.crearDeuda({ ...datos, orden: 300 }); est.deudas.push(x); }
  if (!pre.despuesDe) { aviso(d ? 'Meta actualizada' : '🐷 ¡Meta creada!'); pintar(); }
  return x;
}

// Bandeja: este movimiento fue meter (o sacar) plata de un ahorro → ¿cuál?
async function elegirMeta(movId) {
  const m = est.movimientos.find((x) => x.id === movId);
  const lista = metas();
  let elegida = null;
  if (lista.length) {
    const r = await dialogo({
      titulo: m.tipo === 'ingreso' ? '¿De qué ahorro lo sacaste?' : '¿A qué ahorro lo pasaste?',
      cuerpo: `<div class="opciones-deuda">${lista.map((d, i) => `
        <label class="opcion"><input type="radio" name="meta" value="${d.id}" ${i ? '' : 'checked'}>
          <span>${esc(d.icono || '🐷')} <b>${esc(d.nombre)}</b> <small>llevas ${pesos(ahorrado(d))}</small></span></label>`).join('')}
        <label class="opcion"><input type="radio" name="meta" value="nueva"><span>➕ <b>Nueva meta</b></span></label></div>`,
      aceptar: 'Continuar',
    });
    if (!r) return;
    if (r.meta !== 'nueva') elegida = deuda(Number(r.meta));
  }
  if (!elegida) {
    const nombre = /^bolsillo\s+/i.test(m.contraparte || '') ? m.contraparte.replace(/^bolsillo\s+/i, '') : '';
    elegida = await editarMeta(null, { nombre, despuesDe: Number(m.monto), desde: fechaMov(m) });
    if (!elegida) return;
  }
  await ahorrar(movId, elegida.id);
}

async function ahorrar(movId, metaId) {
  const m = est.movimientos.find((x) => x.id === movId);
  const d = deuda(metaId);
  const cambios = { estado: 'clasificado', subtipo: 'entre_cuentas', ambito: null, categoria_id: null, deuda_id: d.id };
  if (est.notas[movId] !== undefined) cambios.nota = est.notas[movId].trim() || null;
  Object.assign(m, await est.datos.actualizarMovimiento(movId, cambios));
  delete est.notas[movId]; delete est.ambitoTarjeta[movId]; delete est.catTarjeta[movId];
  await trasAhorro(m, d);
}
async function trasAhorro(m, d) {
  const clave = m.origen === 'sms' ? normalizarClave((m.contraparte || '').replace(/^bolsillo\s+/i, '')) : '';
  if (clave && clave !== 'BOLSILLO' && !sugerirDeuda(m.contraparte, [d])) Object.assign(d, await est.datos.actualizarDeuda(d.id, { claves: [...(d.claves || []), clave] }));
  const llevas = ahorrado(d), objetivo = Number(d.cuota) || 0;
  if (m.tipo === 'ingreso') aviso(`Sacaste ${pesos(m.monto)} de ${d.nombre} · quedan ${pesos(llevas)}`);
  else if (objetivo && llevas >= objetivo) aviso(`🎉 ¡Cumpliste tu meta ${d.nombre}! Llevas ${pesos(llevas)}`);
  else aviso(`🐷 ¡Bien! Llevas ${pesos(llevas)}${objetivo ? ` de ${pesos(objetivo)} (${Math.round((llevas / objetivo) * 100)}%)` : ''} en ${d.nombre}`);
  pintar(true);
}

// ── AVISO: ¿se dejaron de recibir los SMS? ──
const DIAS_SIN_SMS = 3;
function avisoSinSms() {
  const sms = est.movimientos.filter((m) => m.origen === 'sms' && m.creado_en);
  if (!sms.length) return '';
  const ultimo = sms.reduce((a, m) => (m.creado_en > a ? m.creado_en : a), '');
  const dias = diasDesde(ultimo);
  if (dias < DIAS_SIN_SMS || est.preferencias.sms_visto === ultimo) return '';
  return `
    <section class="panel aviso-sms">
      <h3>📵 Hace ${dias} días no llega ningún SMS del banco</h3>
      <p class="ayuda">Si hiciste compras o transferencias, puede que MacroDroid se haya detenido (a veces el celular lo cierra para ahorrar batería). Ábrelo y revisa que la macro esté encendida.</p>
      <div class="botones-fila">
        <button class="btn btn-suave" data-accion="sms-ok" data-valor="${esc(ultimo)}">No he tenido movimientos</button>
        <button class="btn btn-primario" data-accion="pegar-sms">📋 Pegar un SMS</button>
      </div>
    </section>`;
}

// ── TU SEMANA (lunes a hoy, comparado con los mismos días de la semana pasada) ──
const sumarDiasF = (f, n) => new Date(Date.parse(f + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
function datosSemana() {
  const hoy = diaDe(new Date());
  const dow = (new Date(hoy + 'T12:00:00Z').getUTCDay() + 6) % 7; // lunes = 0
  const lunes = sumarDiasF(hoy, -dow), lunesAntes = sumarDiasF(lunes, -7), hastaAntes = sumarDiasF(hoy, -7);
  const movs = planos().filter((m) => m.tipo);
  const rango = (a, b) => movs.filter((m) => m.dia >= a && m.dia <= b);
  const esta = rango(lunes, hoy), antes = rango(lunesAntes, hastaAntes);
  const suma = (l, t) => l.filter((m) => m.tipo === t).reduce((s, m) => s + m.monto, 0);
  const porCat = {};
  for (const m of esta) if (m.tipo === 'gasto' && m.cat != null && m.cat !== catDeudas()?.id) porCat[m.cat] = (porCat[m.cat] || 0) + m.monto;
  const top = Object.entries(porCat).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return { lunes, hoy, dias: dow + 1, gas: suma(esta, 'gasto'), ing: suma(esta, 'ingreso'), gasAntes: suma(antes, 'gasto'), top };
}
function tarjetaSemana() {
  const s = datosSemana();
  if (!s.gas && !s.ing) return '';
  const pct = s.gasAntes > 0 ? Math.round(((s.gas - s.gasAntes) / s.gasAntes) * 100) : null;
  const pres = estadoPresupuestos(mesDe(new Date()));
  const ojo = pres.filter((x) => x.pct >= 80);
  return `
    <section class="panel semana">
      <div class="panel-cab"><h3>📆 Tu semana</h3><small class="ayuda">${s.dias === 1 ? 'hoy lunes' : `lunes ${Number(s.lunes.slice(8))} a hoy`}</small></div>
      <div class="comparar">
        <div><small>Gastaste</small><b>${pesos(s.gas)}</b>${pct == null ? '' : `${flecha(pct, false)}<small class="antes">semana pasada ${pesos(s.gasAntes)}</small>`}</div>
        <div><small>Te entró</small><b class="monto-ingreso">${pesos(s.ing)}</b></div>
      </div>
      ${s.top.length ? `<p class="ayuda">En lo que más gastaste: ${s.top.map(([c, v]) => `<b>${esc(etiquetaCat(c))}</b> ${pesos(v)}`).join(' · ')}</p>` : ''}
      ${pres.length ? `<p class="ayuda">${ojo.length ? `🎯 Ojo con ${ojo.map((x) => `<b>${esc(etiquetaCat(x.cat))}</b> (${x.pct}%)`).join(', ')}` : '🎯 Vas bien con tus presupuestos del mes 👍'}</p>` : ''}
    </section>`;
}

// ── AHORROS EN LA BANDEJA: cuánto te falta apartar este mes ──
function avisoAhorros() {
  const hoy = diaDe(new Date());
  const lineas = [];
  for (const d of metas()) {
    const llevas = ahorrado(d);
    const neto = movReales().filter((m) => m.deuda_id === d.id && mesDe(fechaMov(m)) === hoy.slice(0, 7))
      .reduce((s, m) => s + (m.tipo === 'ingreso' ? -1 : 1) * Number(m.monto), 0);
    const plan = porMesAhorro(d, llevas - neto, hoy); // calculado con lo que tenías al empezar el mes
    if (!plan) continue;
    const falta = plan.meses === 1 ? Number(d.cuota) - llevas : plan.monto - neto;
    if (falta <= 0) continue;
    lineas.push({ d, falta, antes: plan.meses === 1 });
  }
  if (!lineas.length) return '';
  return `
    <section class="panel aviso-ahorro">
      <h3>🐷 Tus ahorros</h3>
      ${lineas.map(({ d, falta, antes }) => `
        <div class="ahorro-linea">
          <span>${esc(d.icono || '🐷')} ${antes ? `Te faltan <b>${pesos(falta)}</b> para <b>${esc(d.nombre)}</b> antes del ${diaCorto(d.proximo_pago)}` : `Este mes te faltan <b>${pesos(falta)}</b> para <b>${esc(d.nombre)}</b>`}</span>
          <button class="btn btn-suave btn-chico" data-accion="meter-ahorro" data-id="${d.id}">Ya aparté</button>
        </div>`).join('')}
    </section>`;
}

// Meter o sacar plata de un ahorro a mano (los bolsillos no mandan SMS).
async function moverAhorro(metaId, sacar = false) {
  const d = deuda(metaId);
  const promesa = dialogo({
    titulo: `${esc(d.icono || '🐷')} ${sacar ? 'Saqué de' : 'Metí a'} ${esc(d.nombre)}`,
    cuerpo: `
      <label class="campo-monto">¿Cuánto?${campoPesos('monto', null, 'required')}</label>
      <label>¿Cuándo?<input name="fecha" type="datetime-local" required value="${aInputFecha(new Date())}"></label>
      <label>Nota (opcional)<input name="nota" placeholder="${sacar ? 'Ej: para el médico' : 'Ej: de la quincena'}"></label>
      <p class="ayuda">💡 ${sacar ? 'Vuelve a tu saldo disponible.' : 'Sale de tu saldo disponible y pasa a tu ahorro.'} No cuenta como gasto ni como ingreso.</p>`,
    aceptar: sacar ? 'Guardar' : '🐷 Guardar',
  });
  formatearPesos(dialogo.ultimo);
  const r = await promesa;
  if (!r) return;
  const monto = aNumero(r.monto);
  if (!monto) return aviso('Escribe cuánto', 'error');
  const m = await est.datos.crearMovimiento({
    origen: 'manual', estado: 'clasificado', tipo: sacar ? 'ingreso' : 'gasto', subtipo: 'entre_cuentas',
    monto, contraparte: `Bolsillo ${d.nombre}`, fecha: deInputFecha(r.fecha), deuda_id: d.id, nota: r.nota.trim() || null, pregunta: false,
  });
  est.movimientos.unshift(m);
  est.movimientos.sort((a, b) => (fechaMov(b) || '').localeCompare(fechaMov(a) || ''));
  await trasAhorro(m, d);
}

// ── DIVIDIR un movimiento en varias partes (cada una con su categoría) ──
async function dividirMovimiento(id) {
  const m = est.movimientos.find((x) => x.id === id);
  const total = Number(m.monto);
  const gasto = m.tipo === 'gasto';
  const puedeDeber = !!catCobros();
  const personas = meDeben();
  const opciones = (sel) => `
    ${puedeDeber ? `<option value="debe">🤝 ${gasto ? 'Alguien me lo debe' : 'Pago de alguien que me debe'}</option>` : ''}
    ${['personal', 'trabajo'].map((a) => `
    <optgroup label="${a === 'trabajo' ? 'Trabajo' : 'Personal'}">${est.categorias.filter((c) => c.activa && c.tipo === m.tipo && c.ambito === a && !c.especial)
      .map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.icono)} ${esc(c.nombre)}</option>`).join('')}</optgroup>`).join('')}`;
  const filaParte = (i, monto, cat) => `
    <div class="parte" data-parte="${i}">
      <div class="dos">
        <label class="campo-monto">Parte ${i + 1}${campoPesos('m' + i, monto)}</label>
        <label>Categoría<select name="c${i}"><option value="">Escoge…</option>${opciones(cat)}</select></label>
      </div>
      <div class="parte-persona" hidden>
        <label>¿Quién ${gasto ? 'te lo debe' : 'te pagó'}?<select name="p${i}">
          ${personas.map((d) => `<option value="${d.id}">🤝 ${esc(d.nombre)}</option>`).join('')}
          <option value="nueva">➕ Otra persona</option></select></label>
        <input name="q${i}" placeholder="Nombre de la persona" hidden>
      </div>
      <input name="n${i}" placeholder="Nota (opcional), ej: aseo">
    </div>`;
  const promesa = dialogo({
    titulo: '✂️ Dividir movimiento',
    cuerpo: `
      <p class="ayuda"><b>${esc(m.contraparte || '')}</b> · ${pesos(total)}. Reparte el valor en partes, cada una con su categoría.${puedeDeber && gasto ? ' Si una parte la pagaste por otra persona, escoge <b>"🤝 Alguien me lo debe"</b>.' : ''}</p>
      <div id="partes">${filaParte(0, null, m.categoria_id)}${filaParte(1, null, null)}</div>
      <button type="button" class="enlace" id="mas-parte">+ Agregar otra parte</button>
      <button type="button" class="resto" id="resto"></button>`,
    aceptar: 'Dividir',
  });
  const dl = dialogo.ultimo;
  let n = 2;
  const valores = () => [...Array(n).keys()].map((i) => aNumero(dl.querySelector(`[name=m${i}]`)?.value));
  const restoActual = () => total - valores().reduce((s, v) => s + v, 0);
  const pintarResto = () => {
    const resto = restoActual();
    const p = dl.querySelector('#resto');
    p.innerHTML = resto === 0 ? '✓ Todo repartido' : resto > 0 ? `Falta repartir ${pesos(resto)} <small>· toca aquí para ponerlo en la última parte</small>` : `Te pasaste por ${pesos(-resto)} <small>· toca aquí para quitarlo de la última parte</small>`;
    p.className = 'resto ' + (resto === 0 ? 'monto-ingreso' : 'tarde');
  };
  // Tocar "Falta repartir" pone lo que falta en la última parte vacía (o la suma a la última).
  dl.querySelector('#resto').addEventListener('click', () => {
    const resto = restoActual();
    if (!resto) return;
    const campos = [...Array(n).keys()].map((i) => dl.querySelector(`[name=m${i}]`));
    const campo = campos.filter((c) => !aNumero(c.value)).pop() || campos[campos.length - 1];
    const nuevo = Math.max(0, aNumero(campo.value) + resto);
    campo.value = nuevo ? nuevo.toLocaleString('es-CO') : '';
    pintarResto();
  });
  const pintarPersonas = () => {
    for (let i = 0; i < n; i++) {
      const caja = dl.querySelector(`[data-parte="${i}"] .parte-persona`);
      caja.hidden = dl.querySelector(`[name=c${i}]`).value !== 'debe';
      const sel = caja.querySelector('select');
      caja.querySelector('input').hidden = caja.hidden || sel.value !== 'nueva';
    }
  };
  dl.querySelector('#mas-parte').addEventListener('click', () => {
    dl.querySelector('#partes').insertAdjacentHTML('beforeend', filaParte(n++, null, null));
    formatearPesos(dl.querySelector('#partes').lastElementChild); pintarResto(); pintarPersonas();
  });
  dl.addEventListener('input', pintarResto);
  dl.addEventListener('change', pintarPersonas);
  formatearPesos(dl); pintarResto(); pintarPersonas();
  dl._recoger = () => ({ n });
  const r = await promesa;
  if (!r) return;
  const partes = [...Array(r.n).keys()].map((i) => ({
    monto: aNumero(r['m' + i]), debe: r['c' + i] === 'debe', cat: Number(r['c' + i]) || null, nota: (r['n' + i] || '').trim(),
    persona: r['p' + i] || (personas.length ? null : 'nueva'), nombre: (r['q' + i] || '').trim(),
  })).filter((p) => p.monto > 0);
  if (partes.length < 2) return aviso('Escribe al menos dos partes', 'error');
  if (partes.reduce((s, p) => s + p.monto, 0) !== total) return aviso(`Las partes deben sumar ${pesos(total)}`, 'error');
  if (partes.some((p) => !p.cat && !p.debe)) return aviso('Escoge la categoría de cada parte', 'error');
  if (partes.some((p) => p.debe && (p.persona || 'nueva') === 'nueva' && !p.nombre)) return aviso('Escribe el nombre de la persona', 'error');
  // Personas nuevas que te deben (desde la fecha del movimiento, para que esta parte cuente).
  const desde = new Date(fechaMov(m)); desde.setSeconds(0, 0);
  const quien = {};
  for (const p of partes.filter((x) => x.debe)) {
    if (p.persona && p.persona !== 'nueva') { p.d = deuda(Number(p.persona)); continue; }
    const k = normalizarClave(p.nombre);
    if (!quien[k]) {
      quien[k] = await est.datos.crearDeuda({ nombre: p.nombre, tipo: 'me_deben', icono: '🤝', saldo: 0, saldo_desde: desde.toISOString(),
        claves: [k.split(' ')[0]].filter(Boolean), orden: 200 });
      est.deudas.push(quien[k]);
    }
    p.d = quien[k];
  }
  const nota = (p) => [p.nota, p.debe ? (gasto ? `Lo pagaste por ${p.d.nombre}` : `Pago de ${p.d.nombre}`) : '', `parte de ${pesos(total)}`].filter(Boolean).join(' · ');
  // Si la persona ya tenía su cuenta desde DESPUÉS de este movimiento, se le suma a lo que debe (si no, no contaría).
  const ajustar = async (p) => {
    if (!p.debe || !gasto) return;
    const base = new Date(p.d.saldo_desde); base.setSeconds(0, 0);
    if (desde.getTime() < base.getTime()) Object.assign(p.d, await est.datos.actualizarDeuda(p.d.id, { saldo: Number(p.d.saldo || 0) + p.monto }));
  };
  const campos = (p) => (p.debe
    ? gasto
      ? { categoria_id: null, ambito: null, subtipo: 'entre_cuentas', deuda_id: p.d.id }
      : { categoria_id: catCobros()?.id ?? null, ambito: 'personal', subtipo: m.subtipo, deuda_id: p.d.id }
    : { categoria_id: p.cat, ambito: categoria(p.cat).ambito, subtipo: m.subtipo, ...(est.deudasListas ? { deuda_id: null } : {}) });
  const [primera, ...resto] = partes;
  Object.assign(m, await est.datos.actualizarMovimiento(m.id, { monto: primera.monto, ...campos(primera), estado: 'clasificado', nota: nota(primera) }));
  await ajustar(primera);
  for (const p of resto) {
    est.movimientos.push(await est.datos.crearMovimiento({
      origen: 'manual', estado: 'clasificado', tipo: m.tipo, monto: p.monto, contraparte: m.contraparte,
      fecha: fechaMov(m), ...campos(p), nota: nota(p), pregunta: false,
    }));
    await ajustar(p);
  }
  est.movimientos.sort((a, b) => (fechaMov(b) || '').localeCompare(fechaMov(a) || ''));
  delete est.notas[id]; delete est.catTarjeta[id];
  const deben = partes.filter((p) => p.debe);
  aviso(`✂️ Dividido en ${partes.length} partes${deben.length && gasto ? ` · ${[...new Set(deben.map((p) => p.d.nombre))].join(' y ')} te debe${deben.length > 1 ? 'n' : ''} ${pesos(deben.reduce((s, p) => s + p.monto, 0))}` : ''}`);
  pintar(true);
}

// ── FOTOS DE FACTURAS ──
// Achica la foto (máx. 1400 px, JPG) para que suba rápido y no ocupe mucho.
async function achicarFoto(archivo) {
  const img = await createImageBitmap(archivo);
  const k = Math.min(1, 1400 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.75));
}
// Un movimiento puede tener varias fotos. En "adjunto" se guarda una ruta, o varias como lista (JSON).
function fotosDe(m) {
  if (!m?.adjunto) return [];
  if (m.adjunto.startsWith('[')) { try { return JSON.parse(m.adjunto); } catch { return []; } }
  return [m.adjunto];
}
const textoFotos = (n) => `${n} ${n === 1 ? 'foto' : 'fotos'}`;
async function guardarFotos(m, lista) {
  Object.assign(m, await est.datos.actualizarMovimiento(m.id, { adjunto: !lista.length ? null : lista.length === 1 ? lista[0] : JSON.stringify(lista) }));
}
async function agregarFotos(m, archivos) {
  if (!archivos.length) return;
  const nuevas = [];
  try {
    for (let i = 0; i < archivos.length; i++) {
      cargando(archivos.length > 1 ? `Guardando foto ${i + 1} de ${archivos.length}…` : 'Guardando la foto…');
      nuevas.push(await est.datos.subirFactura(m.id, await achicarFoto(archivos[i])));
    }
  } finally {
    if (nuevas.length) await guardarFotos(m, [...fotosDe(m), ...nuevas]).catch((e) => aviso(e.message, 'error'));
    cargando(null);
  }
  aviso(nuevas.length > 1 ? `🧾 ${nuevas.length} fotos guardadas` : '🧾 Foto guardada');
}
async function verFactura(id) {
  const m = est.movimientos.find((x) => x.id === id);
  const fotos = fotosDe(m);
  const urls = await Promise.all(fotos.map((f) => est.datos.urlFactura(f)));
  const promesa = dialogo({
    titulo: `🧾 ${esc(m.contraparte || 'Factura')}`,
    cuerpo: `<p class="ayuda">${pesos(m.monto)} · ${fmtCorta.format(new Date(fechaMov(m)))} · ${textoFotos(fotos.length)}</p>
      ${urls.map((u, i) => `
        <figure class="factura-foto">
          <img class="factura-img" src="${esc(u)}" alt="Foto ${i + 1}">
          <figcaption>
            <a class="enlace" href="${esc(u)}" target="_blank" rel="noopener" download="factura-${i + 1}.jpg">Abrir / descargar</a>
            <button type="button" class="enlace tarde" data-quitar-foto="${i}">Quitar esta foto</button>
          </figcaption>
        </figure>`).join('')}
      ${m.deuda_id && deuda(m.deuda_id)?.tipo === 'entidad' ? `<button type="button" class="btn btn-primario btn-ancho" data-leer-fotos>🔎 Leer las fotos y repartir en las compras de ${esc(deuda(m.deuda_id).nombre)}</button>` : ''}
      <button type="button" class="btn btn-suave btn-ancho" data-mas-fotos>📷 Agregar más fotos</button>`,
    aceptar: 'Cerrar',
  });
  const dl = dialogo.ultimo;
  let quitar = null, mas = false;
  dl.querySelectorAll('[data-quitar-foto]').forEach((b) => b.addEventListener('click', () => { quitar = Number(b.dataset.quitarFoto); dl.close(); }));
  let leer = false;
  dl.querySelector('[data-mas-fotos]').addEventListener('click', () => { mas = true; dl.close(); });
  dl.querySelector('[data-leer-fotos]')?.addEventListener('click', () => { leer = true; dl.close(); });
  await promesa;
  if (mas) return agregarFactura(id);
  if (leer) return leerFotosDeuda(id);
  if (quitar != null && confirm('¿Quitar esta foto?')) {
    const ruta = fotos[quitar];
    await guardarFotos(m, fotos.filter((_, i) => i !== quitar));
    await est.datos.borrarFactura(ruta).catch(() => {});
    aviso('Foto quitada'); pintar(true);
    if (fotosDe(m).length) return verFactura(id);
  }
}
// Abre la cámara o la galería. Se pueden escoger varias fotos a la vez.
function pedirFotos() {
  return new Promise((ok) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*'; i.multiple = true;
    i.onchange = () => ok([...i.files]);
    i.click();
  });
}
async function agregarFactura(id) {
  if (!est.facturasListas) return aviso('Primero ejecuta la actualización 08 en Supabase', 'error');
  const archivos = await pedirFotos();
  if (!archivos.length) return;
  await agregarFotos(est.movimientos.find((x) => x.id === id), archivos);
  pintar(true);
}

// ── HISTORIAL DE ABONOS de una deuda ──
// A qué compras o sesiones fue el abono (si lo dijiste al guardarlo).
function textoAbono(d, m) {
  const compras = abonosCompras()[m.id];
  if (compras) return Object.entries(compras).map(([cid, v]) => `${est.compras.find((c) => c.id === Number(cid))?.nombre || 'Compra'}: ${pesos(v)}`).join(' · ');
  const ses = asignaciones()[m.id];
  if (ses) return `Pagó: ${ses.map((k) => (k === 'antes' ? 'lo que debías antes' : `sesión del ${diaCorto(k)}`)).join(', ')}`;
  return '';
}
const detalleAbono = (d, m) => { const t = textoAbono(d, m); return t ? `<small>${esc(t)}</small>` : ''; };
async function historialAbonos(id) {
  const d = deuda(id);
  const lista = abonosDe(d, movReales()).sort((a, b) => fechaMov(b).localeCompare(fechaMov(a)));
  const base = new Date(d.saldo_desde); base.setSeconds(0, 0);
  const total = lista.reduce((s, m) => s + Number(m.monto), 0);
  const promesa = dialogo({
    titulo: `📜 Abonos a ${esc(d.nombre)}`,
    cuerpo: !lista.length ? '<p class="ayuda">Todavía no hay abonos conectados a esta deuda. Cuando pagues, en la Bandeja toca <b>"💳 Es abono a una deuda"</b>.</p>' : `
      <p class="ayuda">${lista.length} ${lista.length === 1 ? 'abono' : 'abonos'} · en total <b>${pesos(total)}</b></p>
      <ul class="cambios historial">${lista.map((m) => {
        const contado = Date.parse(fechaMov(m)) >= base.getTime() || abonosOk().includes(m.id);
        const n = fotosDe(m).length;
        return `<li><span><b>${fmtCorta.format(new Date(fechaMov(m)))}</b>
            <small>${esc(m.nota || m.contraparte || '')}${contado ? '' : ' · <span class="tarde">no se restó</span>'}</small>
            ${detalleAbono(d, m)}
            ${comprasDe(d).some((c) => !compraTerminada(c)) ? `<button type="button" class="enlace" data-repartir="${m.id}">✏️ ${abonosCompras()[m.id] ? 'Cambiar' : 'Repartir en'} las compras</button>` : ''}
            ${n ? `<button type="button" class="enlace" data-ver-fotos="${m.id}">🧾 ${textoFotos(n)}</button>` : ''}</span>
          <b>${pesos(m.monto)}</b></li>`;
      }).join('')}</ul>`,
    aceptar: 'Cerrar',
  });
  const dl = dialogo.ultimo;
  let ver = null;
  let repartir = null;
  dl.querySelectorAll('[data-ver-fotos]').forEach((b) => b.addEventListener('click', () => { ver = b.dataset.verFotos; dl.close(); }));
  dl.querySelectorAll('[data-repartir]').forEach((b) => b.addEventListener('click', () => { repartir = b.dataset.repartir; dl.close(); }));
  await promesa;
  if (ver) return verFactura(ver);
  if (repartir) {
    // Un abono que ya estaba guardado: se reparte en las compras y la fecha pasa al siguiente pago si hace falta.
    const m = est.movimientos.find((x) => x.id === repartir);
    const sumar = await preguntarCompras(m, d);
    if (sumar) await trasAbono(m, d, sumar);
  }
}

// ── "YA LO PAGUÉ": conectar el pago que hiciste (o solo pasar la fecha) ──
async function yaPague(id) {
  const d = deuda(id);
  const hace = Date.now() - 20 * 864e5;
  const candidatos = movReales().filter((m) => m.tipo === 'gasto' && !m.deuda_id && !esInterno(m) && Date.parse(fechaMov(m)) >= hace)
    .sort((a, b) => Math.abs(Number(a.monto) - (Number(d.cuota) || 0)) - Math.abs(Number(b.monto) - (Number(d.cuota) || 0))).slice(0, 12);
  const r = await dialogo({
    titulo: `✓ Ya le pagué a ${esc(d.nombre)}`,
    cuerpo: `<p class="ayuda">¿Con cuál movimiento le pagaste? Así se resta de lo que debes y la fecha pasa al siguiente pago.</p>
      <div class="opciones-deuda">${candidatos.map((m, i) => `
        <label class="opcion"><input type="radio" name="mov" value="${m.id}" ${i ? '' : 'checked'}>
          <span><b>${pesos(m.monto)}</b> · ${esc(m.contraparte || '')} <small>${fmtCorta.format(new Date(fechaMov(m)))}</small></span></label>`).join('')}
        <label class="opcion"><input type="radio" name="mov" value="fecha" ${candidatos.length ? '' : 'checked'}>
          <span><b>No está en la app</b> <small>solo pasar la fecha al siguiente pago${d.proximo_pago ? ` (${diaCorto(sumarMes(d.proximo_pago))})` : ''}</small></span></label>
      </div>`,
    aceptar: 'Guardar',
  });
  if (!r) return;
  if (r.mov !== 'fecha') return abonar(r.mov, d.id);
  Object.assign(d, await est.datos.actualizarDeuda(d.id, { proximo_pago: d.proximo_pago ? sumarMes(d.proximo_pago) : null }));
  aviso(`Listo · próximo pago ${d.proximo_pago ? diaCorto(d.proximo_pago) : 'sin fecha'}`);
  pintar(true);
}

// Lee las fotos de un abono (ej: el comprobante de Addi) para actualizar la deuda: saldo, próximo pago, compras.
async function leerFotosDeuda(movId) {
  const m = est.movimientos.find((x) => x.id === movId);
  let r;
  try {
    cargando('Preparando el lector…<small>La primera vez tarda un poquito</small>');
    const blobs = await Promise.all(fotosDe(m).map(async (f) => (await fetch(await est.datos.urlFactura(f))).blob()));
    const textos = await leerImagenes(blobs);
    // Captura de "Abono a compras" (Addi): cuánto fue a cada compra → se reparte el abono.
    const d = deuda(m.deuda_id);
    const vivas = comprasDe(d).filter((c) => !compraTerminada(c));
    const montos = vivas.length ? montosDeCaptura(textos.join('\n'), vivas) : {};
    if (Object.keys(montos).length) {
      cargando(null);
      const sumar = await preguntarCompras(m, d, montos);
      if (sumar) await trasAbono(m, d, sumar);
      return;
    }
    r = juntarCapturas(textos.map((t) => leerCaptura(t)));
  } finally { cargando(null); }
  if (!r.compras.length && !r.cuota && !r.proximo_pago && !r.pago_total) {
    return aviso('No encontré «Abono a compras» en esas fotos. Agrega la captura de Addi donde sale «Abono a compras» (las confirmaciones del banco no traen ese detalle).', 'error');
  }
  await revisarCaptura(r, m.deuda_id);
}

// ── ME PRESTARON PLATA: el ingreso queda en "Favores" y la plata queda como deuda ──
// Categorías personales que se crean solas si todavía no existen.
const CATS_FIJAS = [['Favores', '🙏', 'ingreso'], ['Favores', '🙏', 'gasto'], ['Regalos', '🎁', 'gasto'], ['Cuidado propio', '🧘', 'gasto'], ['Belleza', '💅', 'gasto']];
async function asegurarFavores() {
  for (const [nombre, icono, tipo] of CATS_FIJAS) {
    if (est.categorias.some((x) => x.tipo === tipo && x.ambito === 'personal' && normalizarClave(x.nombre) === normalizarClave(nombre))) continue;
    est.categorias.push(await est.datos.crearCategoria({ nombre, icono, ambito: 'personal', tipo, orden: 99 }));
  }
}
async function catFavores() {
  let c = est.categorias.find((x) => x.tipo === 'ingreso' && x.ambito === 'personal' && normalizarClave(x.nombre) === 'FAVORES');
  if (!c) { c = await est.datos.crearCategoria({ nombre: 'Favores', icono: '🙏', ambito: 'personal', tipo: 'ingreso', orden: 99 }); est.categorias.push(c); }
  else if (!c.activa) Object.assign(c, await est.datos.actualizarCategoria(c.id, { activa: true }));
  return c;
}
async function meprestaron(movId) {
  const m = est.movimientos.find((x) => x.id === movId);
  const monto = Number(m.monto);
  const personas = soloDeudas().filter((d) => d.tipo === 'persona' && !seSuma(d));
  const sugerido = titulo(normalizarClave(m.contraparte || '').split(' ').slice(0, 2).join(' ').toLowerCase());
  const promesa = dialogo({
    titulo: '💸 Me prestaron esta plata',
    cuerpo: `
      <p class="ayuda">${pesos(monto)} · ${esc(m.contraparte || '')}. Queda en tus ingresos como <b>🙏 Favores</b> y se suma a lo que debes.</p>
      <p><b>¿Quién te la prestó?</b></p>
      <div class="opciones-deuda">
        ${personas.map((d) => `
          <label class="opcion"><input type="radio" name="quien" value="${d.id}">
            <span>👤 <b>${esc(d.nombre)}</b> <small>ya le debes ${pesos(Math.max(0, falta(d)))}</small></span></label>`).join('')}
        <label class="opcion"><input type="radio" name="quien" value="nueva" checked><span>➕ <b>Alguien nuevo</b></span></label>
      </div>
      <div class="campo-nueva">
        <label>¿Cómo se llama?<input name="nombre" value="${esc(sugerido)}" placeholder="Ej: Mi mamá"></label>
        <label>¿Cuándo le vas a pagar? (opcional)<input name="proximo_pago" type="date"></label>
      </div>`,
    aceptar: 'Guardar',
  });
  const dl = dialogo.ultimo;
  const pintarNueva = () => { dl.querySelector('.campo-nueva').hidden = dl.querySelector('[name=quien]:checked')?.value !== 'nueva'; };
  dl.addEventListener('change', pintarNueva); pintarNueva();
  const r = await promesa;
  if (!r) return;
  let d;
  if (r.quien === 'nueva') {
    const nombre = (r.nombre || '').trim();
    if (!nombre) return aviso('Escribe quién te prestó', 'error');
    const ahora = new Date(); ahora.setSeconds(0, 0);
    d = await est.datos.crearDeuda({
      nombre, tipo: 'persona', icono: '👤', saldo: monto, saldo_desde: ahora.toISOString(),
      proximo_pago: r.proximo_pago || null, claves: [normalizarClave(nombre).split(' ')[0]].filter(Boolean), orden: est.deudas.length + 1,
    });
    est.deudas.push(d);
  } else {
    d = deuda(Number(r.quien));
    Object.assign(d, await est.datos.actualizarDeuda(d.id, { saldo: Number(d.saldo || 0) + monto }));
  }
  const cat = await catFavores();
  const cambios = { estado: 'clasificado', ambito: 'personal', categoria_id: cat.id, nota: [est.notas[movId]?.trim(), `Préstamo de ${d.nombre}`].filter(Boolean).join(' · ') };
  Object.assign(m, await est.datos.actualizarMovimiento(movId, cambios));
  delete est.notas[movId]; delete est.ambitoTarjeta[movId]; delete est.catTarjeta[movId];
  aviso(`💸 Listo · ahora le debes ${pesos(Math.max(0, falta(d)))} a ${d.nombre}`);
  est.vista = 'deudas';
  pintar();
}

// ── HOJA DE GOOGLE "PENDIENTES" (para que Claude u otra herramienta te avise) ──
const hojaPref = () => est.preferencias.hoja || null; // { id, activa, fecha }
const fmtHoja = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TZ });
const fechaHoja = (iso) => (iso ? fmtHoja.format(new Date(iso)).replace(',', '') : '');
function datosHoja() {
  const tipoTxt = (m) => (m.tipo === 'ingreso' ? 'Ingreso' : m.tipo === 'gasto' ? 'Gasto' : '');
  const sin = pendientes();
  const pagos = est.deudasListas ? proximosPagos() : [];
  const teDeben = catCobros() ? meDeben().map((d) => ({ d, e: debeHoy(d) })) : [];
  const sms = est.movimientos.filter((m) => m.origen === 'sms' && m.creado_en).map((m) => m.creado_en).sort();
  const hace60 = Date.now() - 60 * 864e5;
  return {
    resumen: {
      actualizado: fechaHoja(new Date().toISOString()),
      sinClasificar: sin.length,
      ingresosSin: sin.filter((m) => m.tipo === 'ingreso').length,
      gastosSin: sin.filter((m) => m.tipo === 'gasto').length,
      vencidos: pagos.filter((p) => diasHasta(p.fecha) < 0).length,
      proximos7: pagos.filter((p) => diasHasta(p.fecha) >= 0 && diasHasta(p.fecha) <= 7).length,
      personasDeben: teDeben.filter((x) => x.e.debe > 0).length,
      totalTeDeben: teDeben.reduce((s, x) => s + Math.max(0, x.e.debe), 0),
      saldo: saldoActual(),
      ultimoSms: fechaHoja(sms[sms.length - 1]),
    },
    sinClasificar: sin.map((m) => ({ Fecha: fechaHoja(fechaMov(m)), Tipo: tipoTxt(m), Monto: Number(m.monto) || 0, Descripción: m.contraparte || '', 'Llegó a la app': fechaHoja(m.creado_en) })),
    pagos: pagos.map((p) => {
      const n = diasHasta(p.fecha);
      return { Fecha: p.fecha, Qué: p.d.nombre, Monto: p.monto ? Math.round(p.monto) : '', Tipo: p.servicio ? 'Servicio' : seSuma(p.d) ? 'Sesión/cita' : 'Deuda',
        Estado: n < 0 ? `Vencido hace ${-n} ${-n === 1 ? 'día' : 'días'}` : n === 0 ? 'Hoy' : n === 1 ? 'Mañana' : `En ${n} días` };
    }),
    teDeben: teDeben.map(({ d, e }) => ({ Nombre: d.nombre, 'Te debe hoy': Math.max(0, e.debe), Cuota: Number(d.cuota) || '', 'Próximo cobro': e.proximo || '', Estado: e.debe > 0 ? 'Pendiente' : 'Al día' })),
    deudas: est.deudasListas ? deudasActivas().map((d) => ({ Nombre: d.nombre, 'Te falta': Math.max(0, Math.round(falta(d))), Cuota: Number(d.cuota) || '', 'Próximo pago': (seSuma(d) ? proximaDe(d) : d.proximo_pago) || '' })) : [],
    movimientos: movReales().filter((m) => m.tipo && m.monto && Date.parse(fechaMov(m)) >= hace60).map((m) => ({
      Fecha: fechaHoja(fechaMov(m)), Tipo: tipoTxt(m), Monto: Number(m.monto), Descripción: m.contraparte || '',
      Categoría: esInterno(m) ? 'Entre mis cuentas' : categoria(m.categoria_id)?.nombre || '', 'Personal/Trabajo': esInterno(m) ? '' : m.ambito === 'trabajo' ? 'Trabajo' : m.ambito === 'personal' ? 'Personal' : '',
      Estado: m.estado === 'clasificado' ? 'Clasificado' : 'Sin clasificar',
    })),
  };
}
let hojaFirma = '', hojaHora = 0, hojaReloj = null, hojaOcupada = false, hojaPidio = false;
// Sube la hoja si cambió algo (o si pasó media hora, para que la hora de "Actualizado" no quede vieja).
async function sincronizarHoja({ token = null, forzar = false } = {}) {
  const tk = token || tokenGuardado();
  if (!tk || hojaOcupada) return false;
  const d = datosHoja();
  const firma = JSON.stringify({ ...d, resumen: { ...d.resumen, actualizado: '' } });
  if (!forzar && firma === hojaFirma && Date.now() - hojaHora < 30 * 60e3) return true;
  hojaOcupada = true;
  try {
    const XLSX = await import('../vendor/xlsx.mjs');
    const blob = new Blob([XLSX.write(armarHoja(XLSX, d), { type: 'array', bookType: 'xlsx' })]);
    const id = await subirHoja(blob, tk, hojaPref()?.id);
    hojaFirma = firma; hojaHora = Date.now();
    const p = hojaPref();
    if (!p?.activa || p.id !== id || !p.fecha || Date.now() - Date.parse(p.fecha) > 6 * 3600e3) {
      const nueva = { id, activa: true, fecha: new Date().toISOString() };
      await est.datos.guardarPreferencia('hoja', nueva);
      est.preferencias.hoja = nueva;
    }
    return true;
  } catch (e) {
    if (e.message === 'permiso-vencido') olvidarToken();
    else console.error(e);
    if (forzar) throw e;
    return false;
  } finally { hojaOcupada = false; }
}
// Después de cada cambio en pantalla, espera unos segundos y actualiza la hoja (solo si ya hay permiso).
function programarHoja() {
  if (!hojaPref()?.activa || !tokenGuardado()) return;
  clearTimeout(hojaReloj);
  hojaReloj = setTimeout(() => sincronizarHoja(), 5000);
}
// El permiso de Google dura una hora. Si venció, se renueva solo con tu primer toque en la app
// (Google solo deja abrir su ventanita justo después de un toque). Una vez por sesión, como mucho.
const ACCIONES_GOOGLE = ['respaldo-drive', 'revisar-calendario', 'conectar-hoja', 'actualizar-hoja'];
document.addEventListener('click', (e) => {
  if (hojaPidio || !GOOGLE_CLIENT_ID || !hojaPref()?.activa || tokenGuardado() || document.querySelector('dialog[open]')) return;
  if (ACCIONES_GOOGLE.includes(e.target.closest('[data-accion]')?.dataset.accion)) return;
  hojaPidio = true;
  pedirPermiso(GOOGLE_CLIENT_ID).then((token) => sincronizarHoja({ token })).catch(() => {});
}, true);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && hojaPref()?.activa) sincronizarHoja(); });

async function conectarHoja() {
  const token = await pedirPermiso(GOOGLE_CLIENT_ID);
  cargando('Creando tu hoja en Google Drive…');
  try { await sincronizarHoja({ token, forzar: true }); } finally { cargando(null); }
  aviso(`📊 Listo · tu hoja "${NOMBRE_HOJA}" ya está en tu Google Drive`);
  pintar(true);
}
function panelHoja() {
  if (!GOOGLE_CLIENT_ID) return '';
  const p = hojaPref();
  return `
    <section class="panel">
      <h3>📊 Hoja para que Claude te avise</h3>
      <p class="ayuda">${p?.activa
        ? `La app copia sola tus pendientes a la hoja <b>"${NOMBRE_HOJA}"</b> en tu Google Drive cada vez que la abres o cambias algo.${p.fecha ? ` Última copia: <b>${fmtCorta.format(new Date(p.fecha))}</b>` : ''}`
        : `Copia sola lo que falta clasificar, los pagos y cobros pendientes a una hoja de Google Sheets en tu Drive (<b>"${NOMBRE_HOJA}"</b>), para que Claude pueda leerla y avisarte. Solo tienes que dar el permiso una vez.`}</p>
      <button class="btn ${p?.activa ? 'btn-suave' : 'btn-primario'}" data-accion="${p?.activa ? 'actualizar-hoja' : 'conectar-hoja'}">${p?.activa ? 'Actualizar ahora' : 'Conectar con Google'}</button>
    </section>`;
}
function avisoHoja() {
  if (!GOOGLE_CLIENT_ID || hojaPref()?.activa || est.datos.modo === 'demo' && !location.search.includes('hoja')) return '';
  return `<button class="alerta alerta-respaldo" data-accion="conectar-hoja">📊 Conecta tu hoja de Google para que Claude te avise de tus pendientes. <b>Conectar ›</b></button>`;
}

// ── TE DEBEN ──
const catCobros = () => est.categorias.find((c) => c.especial === 'cobros');
const meDeben = () => est.deudas.filter((d) => d.tipo === 'me_deben');
const debeHoy = (d) => teDebe(d, movReales(), diaDe(new Date()));

function estadoCobro(d) {
  const e = debeHoy(d);
  if (e.debe < 0) return `<span class="monto-fila monto-ingreso"><small>adelantó</small> ${pesos(-e.debe)}</span>`;
  if (e.debe === 0) return '<span class="monto-fila monto-ingreso">✓ al día</span>';
  return `<span class="monto-fila">${pesos(e.debe)}</span>`;
}
function detalleCobro(d) {
  const e = debeHoy(d);
  const partes = [];
  if (d.cuota) partes.push(`${pesos(d.cuota)} ${cadaTxt(d)}`);
  if (e.proximo) partes.push(`próximo ${diaCorto(e.proximo)}`);
  if (d.cuota && e.debe >= d.cuota) {
    const meses = Math.round(e.debe / d.cuota);
    const u = d.frecuencia === 'semana' ? ['semana', 'semanas'] : ['mes', 'meses'];
    partes.push(`<b class="tarde">debe ${meses} ${meses === 1 ? u[0] : u[1]}</b>`);
  }
  if (!partes.length) partes.push(e.debe > 0 ? 'Sin fecha fija' : 'Ya te pagó todo 🎉');
  return partes.join(' · ');
}

function panelTeDeben() {
  if (!catCobros()) {
    return `<section class="panel"><h3>🤝 Te deben</h3>
      <p class="ayuda">Para llevar la cuenta de lo que te deben, ejecuta la actualización <b>05</b> en Supabase (SQL Editor).</p>
      <button class="btn btn-suave btn-chico" data-accion="recargar">Ya la ejecuté</button></section>`;
  }
  const lista = meDeben();
  const total = lista.reduce((s, d) => s + Math.max(0, debeHoy(d).debe), 0);
  return `
    <section class="panel">
      <div class="panel-titulo"><h3>🤝 Te deben</h3><button class="btn btn-suave btn-chico" data-accion="nuevo-me-deben">+ Persona</button></div>
      ${!lista.length ? `<p class="ayuda">Agrega a las personas que te deben plata. Si alguien te paga una cuota cada mes (ej: ${pesos(7000)}), la app le va sumando cada mes lo que te debe y le resta lo que te paga.</p>` : `
      <p class="ayuda">En total te deben <b>${pesos(total)}</b>.</p>
      <div class="lista">${lista.map((d) => `
        <button class="fila" data-accion="editar-me-deben" data-id="${d.id}">
          <span class="fila-ico">${esc(d.icono || '🤝')}</span>
          <span class="fila-texto"><b>${esc(d.nombre)}</b><small>${detalleCobro(d)}</small></span>
          ${estadoCobro(d)}
        </button>`).join('')}</div>
      <p class="ayuda">💡 Cuando te llegue la plata, en la Bandeja toca <b>"🤝 Me pagó alguien que me debe"</b> y se descuenta sola.</p>`}
    </section>`;
}

// Crear / editar a alguien que te debe. Devuelve la persona (o null si se canceló).
async function editarMeDeben(id, pre = {}) {
  const d = id ? deuda(id) : null;
  const hoy = diaDe(new Date());
  const e = d ? debeHoy(d) : null;
  const pagos = d ? pagosRecibidos(d, movReales()).sort((a, b) => fechaMov(b).localeCompare(fechaMov(a))) : [];
  const promesa = dialogo({
    titulo: d ? esc(d.nombre) : 'Alguien que te debe',
    cuerpo: `
      <label>Nombre<input name="nombre" required placeholder="Ej: Daniel" value="${esc(d?.nombre || pre.nombre || '')}"></label>
      <label class="campo-monto">¿Cuánto te debe hoy?${campoPesos('debe', e ? Math.max(0, e.debe) : 0)}</label>
      <p class="ayuda">${pre.despuesDe ? `Escribe lo que te debe <b>después</b> de este pago de ${pesos(pre.despuesDe)}. ` : ''}Sin contar el próximo pago (ese la app lo suma sola cuando llegue la fecha).</p>
      <div class="dos">
        <label class="campo-monto">¿Te paga una cuota fija? <small class="ayuda">(opcional)</small>${campoPesos('cuota', d?.cuota)}</label>
        <label>Próximo pago<input name="proximo_pago" type="date" value="${e?.proximo || ''}"></label>
      </div>
      ${est.frecuenciaLista ? `<label>¿Cada cuánto?<select name="frecuencia"><option value="mes" ${d?.frecuencia !== 'semana' ? 'selected' : ''}>Cada mes</option><option value="semana" ${d?.frecuencia === 'semana' ? 'selected' : ''}>Cada semana</option></select></label>` : ''}
      <p class="ayuda">💡 Si pones una cuota, el día del pago la app le suma esa cuota a lo que te debe. Si te paga dos juntas, se restan las dos.</p>
      <label>Cómo aparece en el SMS del banco <small class="ayuda">(opcional, separado por comas)</small>
        <input name="claves" placeholder="Ej: DANIEL" value="${esc((d?.claves || []).join(', '))}"></label>
      ${d ? `<details class="original-det" open><summary>Cómo va la cuenta</summary>
        <ul class="cambios">
          <li><span>Te debía el ${diaCorto(diaDe(d.saldo_desde))}</span><b>${pesos(d.saldo || 0)}</b></li>
          ${e.cobros ? `<li><span>+ ${e.cobros} ${e.cobros === 1 ? 'cuota' : 'cuotas'} de ${pesos(d.cuota)}</span><b>${pesos(e.cobros * d.cuota)}</b></li>` : ''}
          ${e.prestado ? `<li><span>+ Lo que pagaste por ${esc(d.nombre)}</span><b>${pesos(e.prestado)}</b></li>` : ''}
          ${e.pagado ? `<li><span>− Lo que te pagó desde entonces</span><b class="monto-ingreso">−${pesos(e.pagado)}</b></li>` : ''}
          <li><span><b>Te debe hoy</b></span><b>${pesos(e.debe)}</b></li>
        </ul></details>` : ''}
      ${pagos.length ? `<details class="original-det" open><summary>Pagos que te ha hecho (${pagos.length})</summary>
        <ul class="cambios">${pagos.slice(0, 12).map((m) => {
          const contado = Date.parse(fechaMov(m)) >= new Date(d.saldo_desde).setSeconds(0, 0);
          return `<li><span>${diaCorto(diaDe(fechaMov(m)))} ${contado ? '<small>✓ descontado</small>' : `<small class="tarde">no se descontó</small> <button type="button" class="enlace" data-descontar="${m.id}">Descontar</button>`}</span><b class="monto-ingreso">+${pesos(m.monto)}</b></li>`;
        }).join('')}</ul></details>` : ''}`,
    aceptar: d ? 'Guardar' : 'Agregar',
    peligro: d ? 'Eliminar' : null,
  });
  formatearPesos(dialogo.ultimo);
  let descontar = null;
  dialogo.ultimo.querySelectorAll('[data-descontar]').forEach((b) => b.addEventListener('click', () => { descontar = b.dataset.descontar; b.closest('dialog').close(); }));
  const r = await promesa;
  if (descontar) return descontarPago(d, descontar);
  if (!r) return null;
  if (r.__peligro) {
    if (!confirm(`¿Eliminar a "${d.nombre}"? Sus pagos se quedan en tus movimientos.`)) return null;
    await est.datos.borrarDeuda(d.id);
    est.deudas = est.deudas.filter((x) => x.id !== d.id);
    for (const m of est.movimientos) if (m.deuda_id === d.id) m.deuda_id = null;
    aviso('Eliminado'); pintar(); return null;
  }
  const debe = aNumero(r.debe), cuota = aNumero(r.cuota) || null;
  const frecuencia = cuota ? r.frecuencia || 'mes' : null;
  let proximo = r.proximo_pago || null;
  if (cuota && !proximo) proximo = sumarMes(hoy);
  if (!cuota) proximo = null;
  const claves = r.claves.split(',').map((k) => normalizarClave(k)).filter(Boolean);
  const datos = { nombre: r.nombre.trim(), tipo: 'me_deben', icono: '🤝',
    claves: claves.length ? claves : [normalizarClave(r.nombre).split(' ')[0]].filter(Boolean) };
  // Si cambió lo que debe, la cuota o la fecha: nuevo punto de partida desde ahora.
  if (!d || debe !== Math.max(0, e.debe) || cuota !== (Number(d.cuota) || null) || proximo !== e.proximo
      || (est.frecuenciaLista && frecuencia !== (d.frecuencia || (d.cuota ? 'mes' : null)))) {
    const ahora = new Date(); ahora.setSeconds(0, 0);
    Object.assign(datos, { saldo: debe, saldo_desde: ahora.toISOString(), cuota, proximo_pago: proximo });
    if (est.frecuenciaLista) datos.frecuencia = frecuencia;
  }
  let x = d;
  if (d) Object.assign(d, await est.datos.actualizarDeuda(d.id, datos));
  else { x = await est.datos.crearDeuda({ ...datos, orden: 200 }); est.deudas.push(x); }
  if (!pre.despuesDe) { aviso(d ? 'Guardado' : `${x.nombre} agregado a "Te deben"`); pintar(); }
  return x;
}

// Un pago que quedó antes de "saldo_desde" no se restaba: se mueve el punto de partida a ese pago
// sin cambiar el efecto de los demás pagos, y así lo que debe baja exactamente ese valor.
async function descontarPago(d, movId) {
  const m = est.movimientos.find((x) => x.id === movId);
  const t = new Date(fechaMov(m)); t.setSeconds(0, 0);
  const base = new Date(d.saldo_desde); base.setSeconds(0, 0);
  const nuevos = (d.tipo === 'me_deben' ? pagosRecibidos : abonosDe)(d, movReales()).filter((p) => { const f = Date.parse(fechaMov(p)); return f >= t.getTime() && f < base.getTime(); })
    .reduce((s, p) => s + Number(p.monto), 0);
  Object.assign(d, await est.datos.actualizarDeuda(d.id, { saldo: Number(d.saldo || 0) + nuevos - Number(m.monto), saldo_desde: t.toISOString() }));
  if (d.tipo === 'me_deben') {
    const e = debeHoy(d);
    aviso(e.debe <= 0 ? `🎉 ${d.nombre} quedó al día contigo` : `Listo · ${d.nombre} te debe ${pesos(e.debe)}`);
  } else {
    const f = falta(d);
    aviso(f <= 0 ? `🎉 ¡Terminaste de pagarle a ${d.nombre}!` : `Listo · te faltan ${pesos(f)} con ${d.nombre}`);
  }
  pintar(true);
  return d;
}

// Abonos a una deuda tuya que quedaron ANTES de la fecha en que anotaste cuánto debías, y por eso no
// se restaron. Solo los de la semana anterior a esa fecha, y los que no marcaste como "ya estaba incluido".
const abonosOk = () => est.preferencias.abonos_ok || [];
function abonosSinContar(d) {
  const base = new Date(d.saldo_desde); base.setSeconds(0, 0);
  return abonosDe(d, movReales()).filter((m) => {
    const f = Date.parse(fechaMov(m));
    return f < base.getTime() && f >= base.getTime() - 7 * 864e5 && !abonosOk().includes(m.id);
  });
}
async function revisarAbonos(id) {
  const d = deuda(id);
  const lista = abonosSinContar(d);
  if (!lista.length) return aviso('Todos tus abonos ya están descontados ✓');
  const promesa = dialogo({
    titulo: `Abonos a ${esc(d.nombre)}`,
    cuerpo: `<p class="ayuda">Anotaste lo que debías el <b>${fmtCorta.format(new Date(d.saldo_desde))}</b>. Estos abonos son de antes, por eso no se restaron. Si lo que anotaste <b>ya tenía en cuenta</b> el abono, toca "Ya estaba incluido".</p>
      <ul class="cambios">${lista.map((m) => `
        <li><span><b>${pesos(m.monto)}</b> <small>${fmtCorta.format(new Date(fechaMov(m)))}</small></span>
          <span><button type="button" class="btn btn-primario btn-chico" data-descontar="${m.id}">Descontar</button>
          <button type="button" class="enlace" data-incluido="${m.id}">Ya estaba incluido</button></span></li>`).join('')}</ul>`,
    aceptar: 'Cerrar',
  });
  const dl = dialogo.ultimo;
  let accion = null;
  dl.querySelectorAll('[data-descontar]').forEach((b) => b.addEventListener('click', () => { accion = ['descontar', b.dataset.descontar]; dl.close(); }));
  dl.querySelectorAll('[data-incluido]').forEach((b) => b.addEventListener('click', () => { accion = ['ok', b.dataset.incluido]; dl.close(); }));
  await promesa;
  if (!accion) return;
  if (accion[0] === 'descontar') await descontarPago(d, accion[1]);
  else {
    const ok = [...abonosOk(), accion[1]];
    await est.datos.guardarPreferencia('abonos_ok', ok); est.preferencias.abonos_ok = ok;
    aviso('Listo'); pintar(true);
  }
  if (abonosSinContar(d).length) return revisarAbonos(id);
}

// Bandeja: "Me pagó alguien que me debe" → ¿quién?
async function elegirCobro(movId) {
  const m = est.movimientos.find((x) => x.id === movId);
  const lista = meDeben();
  let elegido = null;
  if (lista.length) {
    const r = await dialogo({
      titulo: '¿Quién te pagó?',
      cuerpo: `<div class="opciones-deuda">${lista.map((d, i) => `
        <label class="opcion"><input type="radio" name="quien" value="${d.id}" ${i ? '' : 'checked'}>
          <span>🤝 <b>${esc(d.nombre)}</b> <small>${debeHoy(d).debe > 0 ? `te debe ${pesos(debeHoy(d).debe)}` : 'al día'}</small></span></label>`).join('')}
        <label class="opcion"><input type="radio" name="quien" value="nueva"><span>➕ <b>Otra persona</b></span></label></div>`,
      aceptar: 'Continuar',
    });
    if (!r) return;
    if (r.quien !== 'nueva') elegido = deuda(Number(r.quien));
  }
  let recien = false;
  if (!elegido) {
    const nombre = titulo(normalizarClave(m.contraparte || '').split(' ').slice(0, 2).join(' '));
    elegido = await editarMeDeben(null, { nombre, despuesDe: Number(m.monto) });
    if (!elegido) return;
    recien = true; // ya escribiste lo que debe DESPUÉS de este pago
  }
  await cobrar(movId, elegido.id, recien);
}

// Une un ingreso a la persona que te debe y avisa cuánto queda.
async function cobrar(movId, deudaId, recien = false) {
  const m = est.movimientos.find((x) => x.id === movId);
  const d = deuda(deudaId);
  const cambios = { estado: 'clasificado', ambito: 'personal', categoria_id: catCobros()?.id ?? null, deuda_id: d.id };
  if (est.notas[movId] !== undefined) cambios.nota = est.notas[movId].trim() || null;
  Object.assign(m, await est.datos.actualizarMovimiento(movId, cambios));
  delete est.notas[movId]; delete est.ambitoTarjeta[movId]; delete est.catTarjeta[movId];
  await trasCobro(m, d, recien);
}
async function trasCobro(m, d, recien = false) {
  // Si el pago es de antes de la fecha en que anotaste lo que te debía, igual se descuenta
  // (si no, no contaría). Excepto cuando acabas de crear a la persona "después de este pago".
  const base = new Date(d.saldo_desde); base.setSeconds(0, 0);
  if (!recien && new Date(fechaMov(m)).getTime() < base.getTime()) {
    Object.assign(d, await est.datos.actualizarDeuda(d.id, { saldo: Number(d.saldo || 0) - Number(m.monto) }));
  }
  const clave = m.origen === 'sms' ? normalizarClave(m.contraparte) : '';
  if (clave && !sugerirDeuda(m.contraparte, [d])) Object.assign(d, await est.datos.actualizarDeuda(d.id, { claves: [...(d.claves || []), clave] }));
  const e = debeHoy(d);
  if (e.debe < 0) aviso(`🎉 ${d.nombre} está al día y te adelantó ${pesos(-e.debe)}`);
  else if (e.debe === 0) aviso(`🎉 ${d.nombre} quedó al día contigo`);
  else aviso(`Pago guardado · ${d.nombre} todavía te debe ${pesos(e.debe)}`);
  pintar(true);
}

// ── SERVICIOS ──
function panelServicios() {
  if (!est.serviciosListos) {
    return `<section class="panel"><h3>💡 Servicios</h3>
      <p class="ayuda">Para ver los pagos de luz, agua y gas, ejecuta la actualización <b>04</b> en Supabase (SQL Editor).</p></section>`;
  }
  const lista = servicios();
  return `
    <section class="panel">
      <div class="panel-titulo"><h3>💡 Servicios</h3><button class="btn btn-suave btn-chico" data-accion="nuevo-servicio">+ Servicio</button></div>
      ${!lista.length ? '<p class="ayuda">Cuando pagues un servicio (luz, agua, gas…) y lo clasifiques en "Servicios del hogar", la app lo aprende solo. También puedes agregarlo tú.</p>' : `
      <div class="lista">${lista.map((s) => {
        const e = estadoServicio(s, movReales(), diaDe);
        return `
        <button class="fila" data-accion="editar-servicio" data-id="${s.id}">
          <span class="fila-ico">${esc(s.icono || '💡')}</span>
          <span class="fila-texto"><b>${esc(s.nombre)}</b>
            <small>${s.proximo_pago ? `Próximo: ${s.estimado ? '~' : ''}${diaCorto(s.proximo_pago)}${s.estimado ? ' (aprox.)' : ''}` : 'Sin fecha'}${e.ultimo ? ` · último pago ${diaCorto(e.ultimo)}` : ''}</small></span>
          <span class="monto-fila">${e.monto ? `<small class="aprox">aprox.</small> ${pesos(e.monto)}` : ''}</span>
        </button>`;
      }).join('')}</div>
      <p class="ayuda">Las fechas con <b>~</b> las calcula la app con tus pagos anteriores. Si sabes la fecha exacta (está en la factura), toca el servicio y escríbela.</p>`}
    </section>`;
}

const ICONOS_SERVICIO = [[/CHEC|LUZ|ENERG|EPM/, '⚡'], [/GAS|EFIGAS/, '🔥'], [/AGUA|ACUEDUCTO|EMPOCALDAS|AGUAS/, '💧'], [/INTERNET|CLARO|TIGO|MOVISTAR|UNE|WOM/, '📶']];
const iconoServicio = (n) => ICONOS_SERVICIO.find(([re]) => re.test(normalizarClave(n)))?.[1] || '💡';
const titulo = (t) => t.toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());

// Mantiene los servicios al día: crea los nuevos que encuentra en tus pagos y mueve las fechas cuando pagas.
async function sincronizarServicios() {
  if (!est.serviciosListos) return;
  const cat = est.categorias.find((c) => c.nombre === 'Servicios del hogar');
  const nombreDe = (contraparte) => {
    const r = sugerir(contraparte, est.reglas);
    const clave = r && r.categoria_id === cat?.id ? r.clave : normalizarClave(contraparte);
    return { clave, nombre: titulo(clave) };
  };
  if (cat) {
    for (const n of serviciosNuevos(movReales(), servicios(), cat.id, nombreDe, est.preferencias.servicios_ignorados || [])) {
      est.deudas.push(await est.datos.crearDeuda({ nombre: n.nombre, tipo: 'servicio', icono: iconoServicio(n.nombre), claves: [n.clave], saldo: 0, estimado: true, orden: 100 }));
    }
  }
  for (const s of servicios()) {
    const e = estadoServicio(s, movReales(), diaDe);
    if (e.proximo !== (s.proximo_pago || null) || e.estimado !== !!s.estimado) {
      Object.assign(s, await est.datos.actualizarDeuda(s.id, { proximo_pago: e.proximo, estimado: e.estimado }));
    }
  }
}

async function editarServicio(id) {
  const s = id ? deuda(id) : null;
  const e = s ? estadoServicio(s, movReales(), diaDe) : null;
  const promesa = dialogo({
    titulo: s ? esc(s.nombre) : 'Nuevo servicio',
    cuerpo: `
      <label>Nombre<input name="nombre" required placeholder="Ej: CHEC (luz)" value="${esc(s?.nombre || '')}"></label>
      <label>Próximo pago (fecha límite de la factura)<input name="proximo_pago" type="date" value="${s?.proximo_pago || ''}"></label>
      ${s?.estimado ? '<p class="ayuda">Esta fecha la calculó la app con tu último pago. Si sabes la fecha exacta, cámbiala.</p>' : ''}
      <label class="campo-monto">Valor aproximado (opcional)${campoPesos('cuota', s?.cuota)}</label>
      ${e?.pagos ? `<p class="ayuda">Según tus últimos pagos, el promedio es <b>${pesos(e.monto)}</b>. La app usa ese valor.</p>` : ''}
      <label>Cómo aparece en el SMS del banco <small class="ayuda">(separado por comas)</small>
        <input name="claves" placeholder="Ej: CHEC" value="${esc((s?.claves || []).join(', '))}"></label>
      <p class="ayuda">💡 Cuando pagues y llegue el SMS, la fecha pasa sola al mes siguiente.</p>`,
    aceptar: s ? 'Guardar' : 'Agregar',
    peligro: s ? 'Eliminar' : null,
  });
  formatearPesos(dialogo.ultimo);
  const r = await promesa;
  if (!r) return;
  if (r.__peligro) {
    if (!confirm(`¿Eliminar "${s.nombre}" de tus servicios?`)) return;
    await est.datos.borrarDeuda(s.id);
    est.deudas = est.deudas.filter((x) => x.id !== s.id);
    const ign = [...new Set([...(est.preferencias.servicios_ignorados || []), ...(s.claves || [])])];
    await est.datos.guardarPreferencia('servicios_ignorados', ign);
    est.preferencias.servicios_ignorados = ign;
    aviso('Servicio eliminado'); return pintar();
  }
  const nombre = r.nombre.trim();
  const claves = r.claves.split(',').map((k) => normalizarClave(k)).filter(Boolean);
  const datos = { nombre, icono: iconoServicio(nombre), cuota: aNumero(r.cuota) || null,
    claves: claves.length ? claves : [normalizarClave(nombre).split(' ')[0]].filter(Boolean),
    proximo_pago: r.proximo_pago || null };
  if (!s || datos.proximo_pago !== s.proximo_pago) datos.estimado = false; // la escribiste tú
  if (s) Object.assign(s, await est.datos.actualizarDeuda(s.id, datos));
  else est.deudas.push(await est.datos.crearDeuda({ ...datos, tipo: 'servicio', saldo: 0, orden: 100 }));
  aviso(s ? 'Servicio actualizado' : 'Servicio agregado');
  pintar();
}

const cadaTxt = (d) => (d.frecuencia === 'semana' ? 'cada semana' : 'cada mes');
// Deuda que se suma sola (ej: psicóloga cada semana).
// Próxima vez que se suma (próxima cita del calendario, o la próxima semana/mes).
function proximaDe(d) {
  const cal = citasDe(d);
  if (!cal) return estadoSuma(d).proximo;
  const hoy = diaDe(new Date());
  return cal.citas.map((c) => c.inicio.slice(0, 10)).find((f) => f > hoy) || null;
}
// Cada cobro que ya se sumó (fecha), en orden.
function cobrosDe(d) {
  const cal = citasDe(d);
  const hoy = diaDe(new Date());
  if (cal) {
    const desde = new Date(d.saldo_desde); desde.setSeconds(0, 0);
    return cal.citas.filter((c) => Date.parse(c.inicio) >= desde.getTime() && c.inicio.slice(0, 10) <= hoy).map((c) => c.inicio.slice(0, 10));
  }
  return Array.from({ length: estadoSuma(d).cobros }, (_, k) => fechaCargo(d, k));
}

// Deuda que se suma sola (ej: psicóloga): se ve como las de Addi, con cada sesión como una "compra".
// ── ¿QUÉ SESIÓN PAGASTE? (deudas que se suman solas: psicóloga, cada semana, cada mes) ──
// Se guarda en preferencias "abonos_items": { [idMovimiento]: ['antes' | 'AAAA-MM-DD', ...] }.
const asignaciones = () => est.preferencias.abonos_items || {};
function itemsDe(d, conProxima = false) {
  const cal = citasDe(d);
  const cuota = Number(d.cuota) || 0;
  const nombreCobro = cal ? 'Sesión' : d.frecuencia === 'semana' ? 'Semana del' : 'Mes de';
  const items = [
    ...(Number(d.saldo) > 0 ? [{ clave: 'antes', nombre: 'Lo que debías antes', valor: Number(d.saldo) }] : []),
    ...cobrosDe(d).map((f) => ({ clave: f, nombre: `${nombreCobro} ${diaCorto(f)}`, valor: cuota })),
  ];
  const prox = conProxima ? proximaDe(d) : null;
  if (prox && !items.some((x) => x.clave === prox)) items.push({ clave: prox, nombre: `${cal ? 'Próxima sesión' : 'Próxima'} ${diaCorto(prox)}`, valor: cuota, futura: true });
  return items;
}
const abonosVigentes = (d) => {
  const desde = new Date(d.saldo_desde); desde.setSeconds(0, 0);
  return abonosDe(d, movReales()).filter((m) => Date.parse(fechaMov(m)) >= desde.getTime());
};
// Reparte los abonos: primero los que dicen qué sesión pagaron; lo que sobra, en orden (lo más viejo primero).
function repartirAbonos(d, items, sinMov = null) {
  const asig = asignaciones();
  for (const it of items) it.pagado = 0;
  let libre = 0;
  for (const m of abonosVigentes(d)) {
    if (m.id === sinMov) continue;
    let resta = Number(m.monto);
    for (const k of asig[m.id] || []) {
      const it = items.find((x) => x.clave === k);
      if (!it) continue;
      const p = Math.min(it.valor - it.pagado, resta);
      it.pagado += p; resta -= p;
    }
    libre += resta;
  }
  for (const it of items) { if (it.futura) continue; const p = Math.min(it.valor - it.pagado, Math.max(0, libre)); it.pagado += p; libre -= p; }
  return items;
}
// Pregunta qué sesiones pagó un abono. Devuelve true si guardó, null si canceló.
async function elegirSesiones(m, d) {
  const items = repartirAbonos(d, itemsDe(d, true), m.id);
  const pendientes = items.filter((x) => x.pagado < x.valor);
  if (!pendientes.length) return true;
  const ya = asignaciones()[m.id];
  let cubre = Number(m.monto);
  const marcado = (x) => {
    if (ya) return ya.includes(x.clave);
    if (cubre <= 0 || x.futura) return false;
    cubre -= x.valor - x.pagado; return true;
  };
  const promesa = dialogo({
    titulo: `¿Qué le pagaste a ${esc(d.nombre)}?`,
    cuerpo: `<p class="ayuda">Este abono es de <b>${pesos(m.monto)}</b>. Marca lo que pagaste con él:</p>
      <div class="opciones-deuda">${pendientes.map((x) => `
        <label class="opcion"><input type="checkbox" name="i_${x.clave}" ${marcado(x) ? 'checked' : ''}>
          <span><b>${esc(x.nombre)}</b> <small>${x.pagado ? `faltan ${pesos(x.valor - x.pagado)}` : pesos(x.valor)}${x.futura ? ' · todavía no ha sido' : ''}</small></span></label>`).join('')}</div>
      <p class="resto" id="suma-sesiones"></p>`,
    aceptar: 'Guardar',
  });
  const dl = dialogo.ultimo;
  const pintarSuma = () => {
    const suma = pendientes.filter((x) => dl.querySelector(`[name="i_${x.clave}"]`).checked).reduce((s, x) => s + x.valor - x.pagado, 0);
    const p = dl.querySelector('#suma-sesiones');
    p.textContent = suma === Number(m.monto) ? '✓ Cuadra con el abono' : suma > Number(m.monto) ? `Lo marcado suma ${pesos(suma)}: queda una parte por pagar` : `Lo marcado suma ${pesos(suma)}: lo que sobra se usa en lo más viejo`;
    p.className = 'resto ' + (suma === Number(m.monto) ? 'monto-ingreso' : 'ayuda');
  };
  dl.addEventListener('change', pintarSuma); pintarSuma();
  const r = await promesa;
  if (!r) return null;
  const elegidas = pendientes.filter((x) => r['i_' + x.clave] === 'on').map((x) => x.clave);
  const nuevas = { ...asignaciones() };
  if (elegidas.length) nuevas[m.id] = elegidas; else delete nuevas[m.id];
  // Se limpian los abonos que ya no existen.
  const ids = new Set(est.movimientos.map((x) => x.id));
  for (const k of Object.keys(nuevas)) if (!ids.has(k)) delete nuevas[k];
  await est.datos.guardarPreferencia('abonos_items', nuevas);
  est.preferencias.abonos_items = nuevas;
  return true;
}
// Desde la tarjeta: escoger qué pagó cada abono que ya hiciste.
async function corregirAbonos(id) {
  const d = deuda(id);
  const abonos = abonosVigentes(d).sort((a, b) => fechaMov(b).localeCompare(fechaMov(a)));
  if (!abonos.length) return aviso('Todavía no tienes abonos a esta deuda');
  let movId = abonos[0].id;
  if (abonos.length > 1) {
    const r = await dialogo({
      titulo: `Abonos a ${esc(d.nombre)}`,
      cuerpo: `<p class="ayuda">¿Cuál abono quieres revisar?</p><div class="opciones-deuda">${abonos.map((m, i) => `
        <label class="opcion"><input type="radio" name="abono" value="${m.id}" ${i ? '' : 'checked'}>
          <span><b>${pesos(m.monto)}</b> <small>${fmtCorta.format(new Date(fechaMov(m)))}${asignaciones()[m.id] ? ' · ✓ ya dice qué pagó' : ''}</small></span></label>`).join('')}</div>`,
      aceptar: 'Continuar',
    });
    if (!r) return;
    movId = r.abono;
  }
  const m = est.movimientos.find((x) => x.id === movId);
  // Se muestran todas las sesiones (no solo las que faltan) para poder cambiar lo que ya dijiste.
  if (await elegirSesiones(m, d)) { aviso('Listo · guardé qué pagaste'); pintar(true); }
}

function tarjetaRecurrente(d) {
  const e = estadoSuma(d);
  const cal = citasDe(d);
  const cuota = Number(d.cuota) || 0;
  const items = repartirAbonos(d, itemsDe(d));
  const total = items.reduce((t, x) => t + x.valor, 0);
  const pct = total > 0 ? Math.min(100, (e.pagado / total) * 100) : 0;
  const pagadas = items.filter((x) => x.pagado >= x.valor);
  const pendientes = items.filter((x) => x.pagado < x.valor);
  const verPagadas = pagadas.slice(-2);
  const ocultas = pagadas.length - verPagadas.length;
  const proxima = proximaDe(d);
  const ultimo = abonosDe(d, movReales()).sort((a, b) => fechaMov(b).localeCompare(fechaMov(a)))[0];
  const revisado = cal?.revisado ? diasDesde(cal.revisado) : null;
  return `
    <article class="deuda">
      <button class="deuda-cab" data-accion="editar-deuda" data-id="${d.id}">
        <span class="deuda-ico">${esc(d.icono || '👤')}</span>
        <span class="deuda-nombre"><b>${esc(d.nombre)}</b>
          <small>${d.tipo === 'persona' ? 'Persona' : 'Entidad'}${proxima ? ` · ${cal ? 'próxima sesión' : 'se suma'} ${diaCorto(proxima)}` : ''}</small></span>
        <span class="deuda-falta"><small>${e.debe < 0 ? 'Adelantaste' : 'Te falta'}</small><b>${pesos(Math.abs(e.debe))}</b></span>
      </button>
      <div class="progreso" role="img" aria-label="Pagado ${Math.round(pct)}%"><span style="width:${pct}%"></span></div>
      <p class="deuda-meta">Has abonado <b>${pesos(e.pagado)}</b> de ${pesos(total)} · ${pesos(cuota)} ${cal ? 'por sesión' : cadaTxt(d)}</p>
      ${items.length || proxima ? `
        <div class="compras">
          ${ocultas ? `<p class="ayuda">✓ ${ocultas} ${ocultas === 1 ? 'pagada' : 'pagadas'} antes</p>` : ''}
          ${verPagadas.map((x) => `
            <div class="compra compra-lista"><span class="compra-nombre">${esc(x.nombre)} <small>${pesos(x.valor)}</small></span><span class="compra-cuotas">✓ Pagada</span></div>`).join('')}
          ${pendientes.map((x) => `
            <div class="compra"><span class="compra-nombre">${esc(x.nombre)} <small>${pesos(x.valor)}</small></span>
              <span class="compra-cuotas tarde">${x.pagado ? `Faltan ${pesos(x.valor - x.pagado)}` : 'Por pagar'}</span>
              <span class="cuotas"><i class="${x.pagado ? 'llena' : ''}" style="flex:${x.pagado || 0.0001}"></i><i style="flex:${x.valor - x.pagado}"></i></span></div>`).join('')}
          ${proxima ? `
            <div class="compra compra-proxima"><span class="compra-nombre">${cal ? 'Próxima sesión' : 'Próxima'} ${diaCorto(proxima)} <small>${pesos(cuota)}</small></span><span class="compra-cuotas">${(() => { const n = diasHasta(proxima); return n <= 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} días`; })()}</span></div>` : ''}
        </div>` : ''}
      ${cal ? `
        <div class="calendario-fila">
          <button class="btn btn-suave btn-chico" data-accion="revisar-calendario" data-id="${d.id}">🔄 Revisar calendario</button>
          <small class="${revisado == null || revisado >= 7 ? 'tarde' : ''}">${revisado == null ? 'Todavía no lo has revisado' : revisado === 0 ? 'Revisado hoy' : `Revisado hace ${revisado} ${revisado === 1 ? 'día' : 'días'}`} · busca ${cal.palabra.includes('@') ? 'citas de' : ''} «${esc(cal.palabra)}»</small>
        </div>` : ''}
      <button class="btn btn-suave btn-chico btn-historial" data-accion="historial-abonos" data-id="${d.id}">📜 Historial de pagos${abonosDe(d, movReales()).length ? ` (${abonosDe(d, movReales()).length})` : ''}</button>
      <div class="deuda-pie">${ultimo ? `<button class="enlace" data-accion="corregir-abonos" data-id="${d.id}">✏️ ¿Qué pagué?</button>` : '<span></span>'}
        <span class="ayuda">${ultimo ? `Último abono: ${pesos(ultimo.monto)} · ${fmtCorta.format(new Date(fechaMov(ultimo)))}` : 'Sin abonos todavía'}</span>
      </div>
    </article>`;
}

function tarjetaDeuda(d) {
  if (seSuma(d)) return tarjetaRecurrente(d);
  const f = falta(d);
  const pagado = Math.max(0, Number(d.saldo) - f);
  const pct = d.saldo > 0 ? Math.min(100, (pagado / d.saldo) * 100) : 0;
  const compras = comprasDe(d);
  const vivas = compras.filter((c) => !compraTerminada(c));
  const listas = compras.filter(compraTerminada);
  const abonos = abonosDe(d, movReales());
  const ultimo = abonos.sort((a, b) => fechaMov(b).localeCompare(fechaMov(a)))[0];
  return `
    <article class="deuda">
      <button class="deuda-cab" data-accion="editar-deuda" data-id="${d.id}">
        <span class="deuda-ico">${esc(d.icono || (d.tipo === 'persona' ? '👤' : '🛍️'))}</span>
        <span class="deuda-nombre"><b>${esc(d.nombre)}</b>
          <small>${d.tipo === 'persona' ? 'Persona' : 'Entidad'}${d.proximo_pago ? ` · próximo pago ${diaCorto(d.proximo_pago)}` : d.tipo === 'persona' ? ' · sin fecha fija' : ''}</small></span>
        <span class="deuda-falta"><small>Te falta</small><b>${pesos(f)}</b></span>
      </button>
      <div class="progreso" role="img" aria-label="Pagado ${Math.round(pct)}%"><span style="width:${pct}%"></span></div>
      <p class="deuda-meta">Has abonado <b>${pesos(pagado)}</b> de ${pesos(d.saldo)}${d.cuota ? ` · cuota ${pesos(d.cuota)}` : ''}</p>
      ${compras.length ? `
        <div class="compras">
          ${vivas.map((c) => `
            <button class="compra" data-accion="editar-compra" data-id="${c.id}">
              <span class="compra-nombre">${esc(c.nombre)}${c.valor ? ` <small>${pesos(c.valor)}</small>` : ''}</span>
              <span class="compra-cuotas">${c.cuotas_pagadas} de ${c.cuotas_total} cuotas${abonadoCompra(c) ? ` · abonaste ${pesos(abonadoCompra(c))}` : ''}</span>
              <span class="cuotas">${Array.from({ length: c.cuotas_total }, (_, i) => `<i class="${i < c.cuotas_pagadas ? 'llena' : ''}"></i>`).join('')}</span>
            </button>`).join('')}
          ${listas.map((c) => `
            <button class="compra compra-lista" data-accion="editar-compra" data-id="${c.id}">
              <span class="compra-nombre">${esc(c.nombre)}</span><span class="compra-cuotas">✓ Pagada</span>
            </button>`).join('')}
        </div>` : ''}
      ${abonosSinContar(d).length ? `<button class="alerta alerta-respaldo" data-accion="revisar-abonos" data-id="${d.id}">⚠️ ${abonosSinContar(d).length === 1 ? 'Hay un abono que no se restó' : `Hay ${abonosSinContar(d).length} abonos que no se restaron`}. <b>Revisar ›</b></button>` : ''}
      <button class="btn btn-suave btn-chico btn-historial" data-accion="historial-abonos" data-id="${d.id}">📜 Historial de pagos${abonos.length ? ` (${abonos.length})` : ''}</button>
      <div class="deuda-pie">
        ${d.tipo === 'entidad' ? `<button class="enlace" data-accion="nueva-compra" data-id="${d.id}">+ Agregar compra</button>` : '<span></span>'}
        <span class="ayuda">${ultimo ? `Último abono: ${pesos(ultimo.monto)} · ${fmtCorta.format(new Date(fechaMov(ultimo)))}` : 'Sin abonos todavía'}</span>
      </div>
    </article>`;
}

function panelPlan(activas) {
  if (!activas.length) return '';
  const mensual = Number(est.preferencias.mensual_deudas) || 0;
  const sobra = sobraPromedio();
  const hoy = diaDe(new Date());
  // Empieza este mes si hay un pago pendiente este mes; si no, el mes siguiente.
  const inicio = proximosPagos().some((p) => !p.servicio && p.fecha.slice(0, 7) <= hoy.slice(0, 7)) ? hoy.slice(0, 7) : sumarMes(hoy.slice(0, 8) + '01').slice(0, 7);
  const plan = planDeudas(activas.map((d) => ({ id: d.id, nombre: d.nombre, falta: falta(d), cuota: Number(d.cuota) || 0, proximo_pago: d.proximo_pago })), mensual, inicio);
  const meses = est.planCompleto ? plan.meses : plan.meses.slice(0, 6);
  return `
    <section class="panel">
      <h3>🎯 Plan para salir de deudas</h3>
      <label class="campo-monto">¿Cuánto puedes pagar de deudas cada mes? <small class="ayuda">(contando las cuotas)</small>
        <div class="fila-plan">
          <div class="monto-input"><span>$</span><input id="mensual" inputmode="numeric" placeholder="0" value="${mensual ? mensual.toLocaleString('es-CO') : ''}"></div>
          <button class="btn btn-primario btn-chico" data-accion="guardar-mensual">Calcular</button>
        </div>
      </label>
      <p class="ayuda">Tus cuotas fijas suman <b>${pesos(plan.cuotasMes)}</b> al mes.
        ${sobra != null ? `En los últimos meses te sobraron en promedio <b>${sobra < 0 ? '−' : ''}${pesos(Math.abs(sobra))}</b> al mes${sobra > 0 && sobra !== mensual ? ` · <button class="enlace" data-accion="usar-sugerido" data-valor="${sobra}">usar este valor</button>` : ''}.` : ''}</p>
      ${!mensual ? '<p class="ayuda">✏️ Escribe un valor para ver en qué mes terminas de pagar todo.</p>' : !plan.alcanza ? `
        <div class="alerta">⚠️ Con ${pesos(mensual)} no alcanzas a cubrir tus cuotas fijas (${pesos(plan.cuotasMes)}). Intenta con un valor más alto.</div>` : `
        <div class="plan-fin">${plan.fin
          ? `🎉 Con <b>${pesos(mensual)}</b> al mes terminas de pagar todo en <b>${nombreMes(plan.fin)}</b> (${plan.meses.length} ${plan.meses.length === 1 ? 'mes' : 'meses'}).`
          : `Con ${pesos(mensual)} al mes te tomaría más de 10 años. Intenta con un valor más alto.`}</div>
        <div class="plan-meses">${meses.map((m) => `
          <div class="plan-mes"><b>${nombreMes(m.mes)}</b>
            <div>${m.pagos.map((p) => `<span class="plan-pago">${esc(p.nombre)} ${pesos(p.monto)}${p.termina ? ' 🎉' : ''}</span>`).join('')}</div></div>`).join('')}</div>
        ${plan.meses.length > 6 ? `<button class="enlace" data-accion="plan-completo">${est.planCompleto ? 'Ver menos' : `Ver los ${plan.meses.length} meses`}</button>` : ''}
        <p class="ayuda">Cómo se arma: primero las <b>cuotas fijas</b> (para no pagar mora). Lo que sobra va a la deuda <b>sin cuota más pequeña</b> hasta terminarla, y luego a la siguiente. 💡 Si un mes te sobra plata, adelantar las deudas con intereses (Addi, Sistecrédito…) te ahorra plata.</p>`}
    </section>`;
}

async function guardarMensual(valor) {
  const v = valor ?? Number(($('#mensual')?.value || '').replace(/\D/g, ''));
  await est.datos.guardarPreferencia('mensual_deudas', v || null);
  est.preferencias.mensual_deudas = v || null;
  pintar();
  document.querySelector('.plan-fin, .panel:last-of-type')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Bandeja: "Es abono a una deuda" → ¿a cuál?
async function elegirDeuda(movId) {
  const opciones = deudasActivas();
  const r = await dialogo({
    titulo: '¿A qué deuda le abonaste?',
    cuerpo: `<div class="opciones-deuda">${opciones.map((d, i) => `
      <label class="opcion"><input type="radio" name="deuda" value="${d.id}" ${i ? '' : 'checked'}>
        <span>${esc(d.icono || '💳')} <b>${esc(d.nombre)}</b> <small>te falta ${pesos(falta(d))}</small></span></label>`).join('')}</div>
      <p class="ayuda">La app recordará este nombre para sugerírtelo la próxima vez.</p>`,
    aceptar: 'Continuar',
  });
  if (r) await abonar(movId, Number(r.deuda));
}

// Marca un movimiento como abono a una deuda (y suma cuotas a sus compras).
async function abonar(movId, deudaId) {
  const m = est.movimientos.find((x) => x.id === movId);
  const d = deuda(deudaId);
  const cambios = { estado: 'clasificado', ambito: 'personal', categoria_id: catDeudas()?.id ?? null, deuda_id: d.id };
  if (est.notas[movId] !== undefined) cambios.nota = est.notas[movId].trim() || null;
  const sumar = await preguntarCompras(m, d);
  if (!sumar) return;
  Object.assign(m, await est.datos.actualizarMovimiento(movId, cambios));
  delete est.notas[movId]; delete est.ambitoTarjeta[movId];
  await trasAbono(m, d, sumar);
}

// Si la deuda tiene compras (ej: Addi con 3 tiendas): ¿cuánto le abonaste a cada una?
// Se puede llenar a mano o leyendo la captura de Addi. Devuelve [{ c, cuotas }] (null = canceló).
// Lo abonado a cada compra se guarda en preferencias "abonos_compras": { [idMov]: { [idCompra]: monto } }.
const abonosCompras = () => est.preferencias.abonos_compras || {};
const abonadoCompra = (c) => Object.values(abonosCompras()).reduce((s, x) => s + (Number(x[c.id]) || 0), 0);
const cuotaDeCompra = (c, d) => (c.valor && c.cuotas_total ? c.valor / c.cuotas_total : Number(d.cuota) || 0);
// Busca en el texto de la captura el valor que aparece junto al nombre de cada compra.
function montosDeCaptura(texto, compras) {
  let lineas = String(texto || '').split(/\n/).map((l) => l.trim()).filter(Boolean);
  // En Addi lo que importa está debajo de "Abono a compras" (arriba está el detalle del pago).
  const desde = lineas.findIndex((l) => /abono\s*a\s*compras/i.test(l));
  if (desde >= 0) lineas = lineas.slice(desde + 1);
  // "$ 40.185,12" → 40185 (se redondean los centavos).
  const valor = (l) => {
    const x = /\$\s?(\d{1,3}(?:[.,]\d{3})+|\d{4,})(?:,(\d{1,2}))?/.exec(l || '');
    return x ? Math.round(Number(x[1].replace(/[.,]/g, '')) + (x[2] ? Number(x[2].padEnd(2, '0')) / 100 : 0)) : null;
  };
  const res = {};
  for (const c of compras) {
    const k = normalizarClave(c.nombre).split(' ').filter((w) => w.length > 2);
    if (!k.length) continue;
    const i = lineas.findIndex((l) => k.every((w) => normalizarClave(l).includes(w))) ;
    const j = i >= 0 ? i : lineas.findIndex((l) => normalizarClave(l).includes(k[0]));
    if (j < 0) continue;
    for (let n = j; n <= Math.min(lineas.length - 1, j + 3); n++) { const v = valor(lineas[n]); if (v) { res[c.id] = v; break; } }
  }
  return res;
}
async function preguntarCompras(m, d, leidos = null) {
  if (seSuma(d)) return (await elegirSesiones(m, d)) ? [] : null;
  const vivas = comprasDe(d).filter((c) => !compraTerminada(c));
  if (!vivas.length) return [];
  const total = Number(m.monto);
  const antes = abonosCompras()[m.id] || {};
  const pre = (c) => leidos?.[c.id] ?? antes[c.id] ?? (vivas.length === 1 ? total : null);
  const promesa = dialogo({
    titulo: `Abono a ${esc(d.nombre)} · ${pesos(total)}`,
    cuerpo: `<p class="ayuda">¿Cuánto le abonaste a cada compra? Si no sabes, déjalo vacío: igual se resta de lo que debes.</p>
      <button type="button" class="btn btn-suave btn-ancho" id="leer-captura-abono">📷 Llenar con la captura de ${esc(d.nombre)}</button>
      <div class="compras-abono">${vivas.map((c) => `
        <label class="campo-monto">${esc(c.nombre)} <small class="ayuda">va en ${c.cuotas_pagadas} de ${c.cuotas_total} cuotas${cuotaDeCompra(c, d) ? ` · cuota ≈ ${pesos(cuotaDeCompra(c, d))}` : ''}</small>
          ${campoPesos('a' + c.id, pre(c))}</label>`).join('')}</div>
      <p class="resto" id="repartido"></p>`,
    aceptar: 'Guardar abono',
  });
  const dl = dialogo.ultimo;
  formatearPesos(dl);
  let capturas = [];
  const pintarRep = () => {
    const suma = vivas.reduce((s, c) => s + aNumero(dl.querySelector(`[name=a${c.id}]`).value), 0);
    const p = dl.querySelector('#repartido');
    const cuadra = Math.abs(suma - total) <= 5; // por los centavos que redondea Addi
    p.textContent = !suma ? '' : cuadra ? '✓ Todo repartido' : suma < total ? `Repartido ${pesos(suma)} de ${pesos(total)}` : `Te pasaste por ${pesos(suma - total)}`;
    p.className = 'resto ' + (cuadra ? 'monto-ingreso' : suma > total ? 'tarde' : 'ayuda');
  };
  dl.addEventListener('input', pintarRep); pintarRep();
  const btnLeer = dl.querySelector('#leer-captura-abono');
  btnLeer.addEventListener('click', async () => {
    const archivos = await elegirImagenes();
    if (!archivos.length) return;
    // La ventana tapa los avisos, así que el progreso se muestra en el mismo botón.
    const txt = btnLeer.textContent;
    btnLeer.disabled = true; btnLeer.textContent = '⏳ Leyendo la captura… (dentro de tu celular)';
    try {
      const textos = await leerImagenes(archivos, () => {});
      const montos = montosDeCaptura(textos.join('\n'), vivas);
      let n = 0;
      for (const c of vivas) if (montos[c.id]) { dl.querySelector(`[name=a${c.id}]`).value = montos[c.id].toLocaleString('es-CO'); n++; }
      capturas = [...capturas, ...archivos];
      btnLeer.textContent = n ? `✓ Encontré ${n} ${n === 1 ? 'valor' : 'valores'}: revisa que esté bien` : '😕 No encontré los valores: escríbelos a mano';
    } catch (e) {
      btnLeer.textContent = 'No se pudo leer la captura: ' + e.message;
    } finally { btnLeer.disabled = false; setTimeout(() => { btnLeer.textContent = txt; }, 6000); }
    pintarRep();
  });
  const r = await promesa;
  if (!r) return null;
  const montos = {};
  for (const c of vivas) { const v = aNumero(r['a' + c.id]); if (v) montos[c.id] = v; }
  const nuevas = { ...abonosCompras() };
  if (Object.keys(montos).length) nuevas[m.id] = montos; else delete nuevas[m.id];
  await est.datos.guardarPreferencia('abonos_compras', nuevas);
  est.preferencias.abonos_compras = nuevas;
  // La captura queda guardada como foto del abono.
  if (capturas.length && est.facturasListas) await agregarFotos(m, capturas).catch(() => {});
  // Cuántas cuotas se pagaron de cada compra (lo abonado ÷ la cuota de esa compra; mínimo una si abonaste algo).
  return vivas.filter((c) => montos[c.id] && !antes[c.id]).map((c) => {
    const q = cuotaDeCompra(c, d);
    return { c, cuotas: Math.max(1, q ? Math.round(montos[c.id] / q) : 1) };
  });
}

// Lo que pasa después de registrar un abono: cuotas, próxima fecha, aprender el nombre y celebrar.
async function trasAbono(m, d, sumar = []) {
  const terminadas = [];
  for (const x of sumar) {
    const c = x.c || x, n = x.cuotas || 1;
    Object.assign(c, await est.datos.actualizarCompra(c.id, { cuotas_pagadas: Math.min(c.cuotas_total, c.cuotas_pagadas + n) }));
    if (compraTerminada(c)) terminadas.push(c.nombre);
  }
  const cambios = {};
  const clave = m.origen === 'sms' ? normalizarClave(m.contraparte) : '';
  if (clave && !sugerirDeuda(m.contraparte, [d])) cambios.claves = [...(d.claves || []), clave];
  let quedan = falta(d);
  if (seSuma(d)) {
    // La fecha de una deuda que se suma sola no se mueve: es el punto de partida de los cobros.
    if (Object.keys(cambios).length) Object.assign(d, await est.datos.actualizarDeuda(d.id, cambios));
    aviso(quedan <= 0 ? `🎉 Quedaste al día con ${d.nombre}` : `Pago guardado · todavía le debes ${pesos(quedan)} a ${d.nombre}`);
    return pintar();
  }
  // Abono de antes de la fecha en que anotaste lo que debías: no se restaría. Se pregunta.
  const base = new Date(d.saldo_desde); base.setSeconds(0, 0);
  if (Date.parse(fechaMov(m)) < base.getTime()) {
    const r = await dialogo({
      titulo: `Abono a ${esc(d.nombre)}`,
      cuerpo: `<p class="ayuda">Este abono es del <b>${fmtCorta.format(new Date(fechaMov(m)))}</b>, de antes de que anotaras lo que debías (${fmtCorta.format(new Date(d.saldo_desde))}). ¿Lo resto de lo que debes?</p>
        <p class="ayuda">Si lo que anotaste ya tenía en cuenta este abono, toca la ✕.</p>`,
      aceptar: `Sí, restar ${pesos(m.monto)}`,
    });
    if (r) {
      Object.assign(d, await est.datos.actualizarDeuda(d.id, { saldo: Number(d.saldo || 0) - Number(m.monto) }));
      const ok = [...abonosOk(), m.id];
      await est.datos.guardarPreferencia('abonos_ok', ok); est.preferencias.abonos_ok = ok;
    } else {
      const ok = [...abonosOk(), m.id];
      await est.datos.guardarPreferencia('abonos_ok', ok); est.preferencias.abonos_ok = ok;
    }
  }
  quedan = falta(d);
  const sigue = siguientePago(d.proximo_pago, fechaMov(m));
  if (quedan <= 0 || (comprasDe(d).length && comprasDe(d).every(compraTerminada))) cambios.proximo_pago = null;
  else if (sigue !== d.proximo_pago) cambios.proximo_pago = sigue;
  if (Object.keys(cambios).length) Object.assign(d, await est.datos.actualizarDeuda(d.id, cambios));
  if (quedan <= 0) aviso(`🎉 ¡Terminaste de pagarle a ${d.nombre}!`);
  else if (terminadas.length) aviso(`🎉 ¡Terminaste de pagar ${terminadas.join(' y ')}! Te faltan ${pesos(quedan)} con ${d.nombre}`);
  else aviso(`Abono guardado · te faltan ${pesos(quedan)} con ${d.nombre}`);
  pintar();
}

const campoPesos = (nombre, valor, extra = '') =>
  `<div class="monto-input"><span>$</span><input name="${nombre}" inputmode="numeric" placeholder="0" ${extra} value="${valor ? Math.round(valor).toLocaleString('es-CO') : ''}"></div>`;
const aNumero = (v) => Number(String(v || '').replace(/\D/g, '')) || 0;
function formatearPesos(d) {
  d.querySelectorAll('.monto-input input').forEach((i) => i.addEventListener('input', () => {
    const n = i.value.replace(/\D/g, ''); i.value = n ? Number(n).toLocaleString('es-CO') : '';
  }));
}

const selectorFrecuencia = (valor, sinOpcion) => !est.frecuenciaLista && !GOOGLE_CLIENT_ID ? '' : `
  <label>¿Se suma sola?<select name="frecuencia" class="sel-frecuencia">
    ${sinOpcion ? `<option value="">${sinOpcion}</option>` : ''}
    ${GOOGLE_CLIENT_ID ? `<option value="calendario" ${valor === 'calendario' ? 'selected' : ''}>Por cada cita en mi Google Calendar</option>` : ''}
    ${est.frecuenciaLista ? `
    <option value="semana" ${valor === 'semana' ? 'selected' : ''}>Cada semana</option>
    <option value="mes" ${valor === 'mes' ? 'selected' : ''}>Cada mes</option>` : ''}
  </select></label>`;

async function editarDeuda(id) {
  const d = id ? deuda(id) : null;
  const f = d ? falta(d) : 0;
  const rec = d && esRecurrente(d) ? teDebe(d, movReales(), diaDe(new Date())) : null;
  const promesa = dialogo({
    titulo: d ? 'Editar deuda' : 'Nueva deuda',
    cuerpo: `
      <div class="segmentado grande" id="dd-tipo">
        <button type="button" data-v="entidad">🛍️ Entidad (Addi, banco…)</button><button type="button" data-v="persona">👤 Persona</button>
      </div>
      <label>Nombre<input name="nombre" required placeholder="Ej: Addi, Juan…" value="${esc(d?.nombre || '')}"></label>
      <label class="campo-monto">¿Cuánto debes hoy?${campoPesos('falta', f)}</label>
      ${d ? '<p class="ayuda">Si no coincide con lo que dice la app de la entidad, cámbialo aquí: desde hoy la app sigue restando tus abonos.</p>' : ''}
      ${selectorFrecuencia(d && citasDe(d) ? 'calendario' : d?.frecuencia, 'No, es una deuda normal')}
      <label class="campo-palabra" hidden>Palabra del título de la cita, o el correo de quien te la manda
        <input name="palabra" placeholder="Ej: Sesion Yulieth, o psicologa@gmail.com" value="${esc(d && citasDe(d) ? citasDe(d).palabra : '')}"></label>
      <div class="dos">
        <label class="campo-monto"><span class="et-cuota">Cuota (opcional)</span>${campoPesos('cuota', d?.cuota)}</label>
        <label class="campo-fecha"><span class="et-fecha">Próximo pago</span><input name="proximo_pago" type="date" value="${rec ? rec.proximo : d?.proximo_pago || ''}"></label>
      </div>
      <p class="ayuda ayuda-frecuencia" hidden>💡 Ese día (y luego ${'<span class="cada">cada semana</span>'}) la app le suma ese valor a lo que debes. Cuando le pagues, se resta. En "¿Cuánto debes hoy?" pon lo que ya debes sin contar la próxima.</p>
      <label>Cómo aparece en el SMS del banco <small class="ayuda">(opcional, separado por comas)</small>
        <input name="claves" placeholder="Ej: ADDI" value="${esc((d?.claves || []).join(', '))}"></label>
      <p class="ayuda">💡 Cuando llegue un pago con ese nombre, la Bandeja te preguntará si es abono a esta deuda.</p>`,
    aceptar: d ? 'Guardar' : 'Agregar deuda',
    peligro: d ? 'Eliminar' : null,
  });
  const dl = dialogo.ultimo;
  let tipo = d?.tipo || 'entidad';
  const pintarTipo = () => {
    dl.querySelectorAll('#dd-tipo button').forEach((b) => b.classList.toggle('activo', b.dataset.v === tipo));
  };
  dl.querySelector('#dd-tipo').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { tipo = b.dataset.v; pintarTipo(); } });
  dl._recoger = () => ({ tipo });
  const selF = dl.querySelector('.sel-frecuencia');
  const ayudaNormal = dl.querySelector('.ayuda-frecuencia').innerHTML;
  const pintarFrec = () => {
    const fr = selF?.value || '';
    const cal = fr === 'calendario';
    dl.querySelector('.et-cuota').textContent = cal ? 'Valor de cada cita' : fr ? 'Valor que se suma (ej: cada sesión)' : 'Cuota (opcional)';
    dl.querySelector('.et-fecha').textContent = fr ? 'Próxima vez que se suma' : 'Próximo pago';
    dl.querySelector('.campo-fecha').hidden = cal;
    dl.querySelector('.campo-palabra').hidden = !cal;
    dl.querySelector('.campo-palabra input').required = cal;
    const ay = dl.querySelector('.ayuda-frecuencia');
    ay.hidden = !fr;
    ay.innerHTML = cal
      ? '💡 Cada vez que pase una cita de tu Google Calendar con esa palabra (o enviada por ese correo), la app suma ese valor a lo que debes (solo las citas desde hoy). Las canceladas no cuentan. En "¿Cuánto debes hoy?" pon lo que ya debes.'
      : ayudaNormal;
    if (!cal && fr) ay.querySelector('.cada').textContent = fr === 'mes' ? 'cada mes' : 'cada semana';
  };
  selF?.addEventListener('change', pintarFrec);
  formatearPesos(dl); pintarTipo(); pintarFrec();
  const r = await promesa;
  if (!r) return;
  if (r.__peligro) {
    if (!confirm(`¿Eliminar la deuda "${d.nombre}"? Sus abonos se quedan en tus movimientos.`)) return;
    await est.datos.borrarDeuda(d.id);
    est.deudas = est.deudas.filter((x) => x.id !== d.id);
    est.compras = est.compras.filter((c) => c.deuda_id !== d.id);
    for (const m of est.movimientos) if (m.deuda_id === d.id) m.deuda_id = null;
    aviso('Deuda eliminada'); return pintar();
  }
  const nueva = aNumero(r.falta);
  const porCitas = r.frecuencia === 'calendario';
  const calAntes = d ? citasDe(d) : null;
  const frecuencia = porCitas ? null : r.frecuencia || null;
  const datos = {
    nombre: r.nombre.trim(), tipo: r.tipo, icono: d?.icono && d.icono !== '👤' && d.icono !== '🛍️' ? d.icono : r.tipo === 'persona' ? '👤' : '🛍️',
    cuota: aNumero(r.cuota) || null, proximo_pago: r.proximo_pago || null,
    claves: r.claves.split(',').map((k) => normalizarClave(k)).filter(Boolean),
  };
  if (est.frecuenciaLista) datos.frecuencia = frecuencia;
  if ((frecuencia || porCitas) && !datos.cuota) return aviso('Escribe el valor que se suma (ej: lo de cada sesión)', 'error');
  if (porCitas) datos.proximo_pago = null;
  if (frecuencia && !datos.proximo_pago) datos.proximo_pago = diaDe(new Date());
  // Si se suma sola y cambió el valor, la frecuencia o la fecha: nuevo punto de partida (la fecha es el primer cobro).
  const cambioRec = (frecuencia || d?.frecuencia) && (!d || frecuencia !== (d.frecuencia || null) || datos.cuota !== (Number(d.cuota) || null) || datos.proximo_pago !== (rec ? rec.proximo : d.proximo_pago));
  if (d && rec && !cambioRec) delete datos.proximo_pago; // se queda la fecha de partida guardada
  const cambioCitas = porCitas && (!calAntes || datos.cuota !== (Number(d.cuota) || null));
  if (!d || nueva !== f || cambioRec || cambioCitas || (calAntes && !porCitas)) {
    // Nuevo punto de partida: desde ahora se debe "nueva" y se restan los abonos que vengan.
    const ahora = new Date(); ahora.setSeconds(0, 0);
    Object.assign(datos, { saldo: nueva, saldo_desde: ahora.toISOString() });
  }
  if (!d && !datos.claves.length && datos.tipo === 'entidad') datos.claves = [normalizarClave(datos.nombre)].filter(Boolean);
  if (!d && !datos.claves.length && datos.tipo === 'persona') datos.claves = [normalizarClave(datos.nombre).split(' ')[0]].filter(Boolean);
  let x = d;
  if (d) Object.assign(d, await est.datos.actualizarDeuda(d.id, datos));
  else { x = await est.datos.crearDeuda({ ...datos, orden: est.deudas.length + 1 }); est.deudas.push(x); }
  if (porCitas) {
    const palabra = r.palabra.trim();
    const mismas = calAntes && normalizarClave(calAntes.palabra) === normalizarClave(palabra);
    await guardarCalendarios({ ...calendarios(), [x.id]: { palabra, citas: mismas ? calAntes.citas : [], revisado: mismas ? calAntes.revisado : null } });
  } else if (calAntes) {
    const resto = { ...calendarios() }; delete resto[x.id]; await guardarCalendarios(resto);
  }
  aviso(porCitas && !(calAntes && calAntes.revisado) ? 'Listo. Ahora toca "🔄 Revisar calendario"' : d ? 'Deuda actualizada' : 'Deuda agregada');
  pintar();
}

// Lee las citas de Google Calendar y cuenta las que ya pasaron.
async function revisarCalendario(id) {
  const d = deuda(id);
  let cal = citasDe(d);
  // Primero el permiso (justo después del toque, para que el celular no bloquee la ventana de Google).
  const token = await pedirPermiso(GOOGLE_CLIENT_ID, ALCANCE_CALENDARIO);
  cargando('Revisando tu calendario…');
  const desde = new Date(d.saldo_desde); desde.setHours(0, 0, 0, 0);
  const hasta = new Date(Date.now() + 90 * 864e5);
  let eventos;
  try {
    // Un mes antes también, para poder mostrarte tus citas si no encuentra ninguna.
    eventos = await listarEventos(token, new Date(desde.getTime() - 30 * 864e5).toISOString(), hasta.toISOString());
  } finally { cargando(null); }
  const enRango = eventos.filter((e) => Date.parse(e.inicio) >= desde.getTime());
  let citas = enRango.filter((e) => coincideCita(e.titulo, cal.palabra, e.correos));
  if (!citas.length) {
    // No encontró nada con lo que escribiste: te muestra tus citas para que escojas la correcta.
    const elegida = await elegirCitaCalendario(cal.palabra, eventos);
    if (!elegida) return pintar(true);
    const palabra = [cal.palabra, elegida].filter(Boolean).join(', ');
    cal = { ...cal, palabra };
    citas = enRango.filter((e) => coincideCita(e.titulo, palabra, e.correos));
  }
  await guardarCalendarios({ ...calendarios(), [d.id]: { ...cal, citas: citas.map(({ id: cid, inicio }) => ({ id: cid, inicio })), revisado: new Date().toISOString() } });
  const e = estadoSuma(d);
  const prox = citas.find((c) => Date.parse(c.inicio) > Date.now());
  aviso(`📅 ${e.cobros ? `${e.cobros} ${e.cobros === 1 ? 'cita' : 'citas'} desde que la agregaste` : 'Ninguna cita ha pasado todavía'} · le debes ${pesos(Math.max(0, e.debe))}${prox ? ` · próxima ${fmtCorta.format(new Date(prox.inicio))}` : ''}`);
  pintar(true);
}

// Lista de citas del calendario para escoger cuál es la de esta deuda. Devuelve el título elegido.
async function elegirCitaCalendario(palabra, eventos) {
  const titulos = [];
  // La más cercana a hoy primero; cada título una sola vez.
  const cerca = [...eventos].sort((x, y) => Math.abs(Date.parse(x.inicio) - Date.now()) - Math.abs(Date.parse(y.inicio) - Date.now()));
  for (const e of cerca) if (!titulos.some((t) => t.titulo === e.titulo)) titulos.push(e);
  if (!titulos.length) {
    await dialogo({ titulo: '📅 No encontré citas', cuerpo: `<p class="ayuda">Tu Google Calendar no tiene citas en estas fechas. Revisa que estés usando la misma cuenta de Google donde te llegan las citas.</p>`, aceptar: 'Entendido' });
    return null;
  }
  const r = await dialogo({
    titulo: '📅 ¿Cuál es la cita?',
    cuerpo: `
      <p class="ayuda">No encontré citas con «${esc(palabra)}». Estas son las de tu calendario: toca la de tu sesión y desde ahora la reconozco sola.</p>
      <div class="opciones-deuda">${titulos.slice(0, 25).map((e) => `
        <label class="opcion"><input type="radio" name="cita" value="${esc(e.titulo)}" required>
          <span><b>${esc(e.titulo)}</b> <small>${fmtCorta.format(new Date(e.inicio))}${e.correos[0] ? ` · ${esc(e.correos[0])}` : ''}</small></span></label>`).join('')}
      </div>`,
    aceptar: 'Es esta',
  });
  return r?.cita || null;
}

async function editarCompra(id, deudaId) {
  const c = id ? est.compras.find((x) => x.id === id) : null;
  const d = deuda(c ? c.deuda_id : deudaId);
  const r = await dialogo({
    titulo: c ? `Compra en ${esc(d.nombre)}` : `Nueva compra en ${esc(d.nombre)}`,
    cuerpo: `
      <label>¿Qué compraste?<input name="nombre" required placeholder="Ej: Zapatos" value="${esc(c?.nombre || '')}"></label>
      <label class="campo-monto">Valor de la compra (opcional)${campoPesos('valor', c?.valor)}</label>
      <div class="dos">
        <label>Número de cuotas<input name="cuotas_total" type="number" min="1" max="60" required value="${c?.cuotas_total || 1}"></label>
        <label>Cuotas ya pagadas<input name="cuotas_pagadas" type="number" min="0" max="60" required value="${c?.cuotas_pagadas || 0}"></label>
      </div>
      ${c ? '' : `<p class="ayuda">💡 Recuerda sumar esta compra a lo que debes en ${esc(d.nombre)} (toca la deuda → "¿Cuánto debes hoy?").</p>`}`,
    aceptar: c ? 'Guardar' : 'Agregar compra',
    peligro: c ? 'Eliminar' : null,
  });
  if (!r) return;
  if (r.__peligro) {
    await est.datos.borrarCompra(c.id);
    est.compras = est.compras.filter((x) => x.id !== c.id);
    aviso('Compra eliminada'); return pintar();
  }
  const total = Math.max(1, Number(r.cuotas_total) || 1);
  const datos = { nombre: r.nombre.trim(), valor: aNumero(r.valor) || null, cuotas_total: total,
    cuotas_pagadas: Math.min(total, Math.max(0, Number(r.cuotas_pagadas) || 0)) };
  if (c) Object.assign(c, await est.datos.actualizarCompra(c.id, datos));
  else est.compras.push(await est.datos.crearCompra({ ...datos, deuda_id: d.id }));
  aviso(c ? 'Compra actualizada' : 'Compra agregada');
  pintar();
}

// ── Deuda desde una captura de pantalla (se lee dentro del celular) ──
function elegirImagenes() {
  return new Promise((ok) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*'; i.multiple = true;
    i.addEventListener('change', () => ok([...i.files]));
    i.click();
  });
}

function cargando(texto) {
  let caja = document.getElementById('leyendo');
  if (!texto) return caja?.remove();
  if (!caja) {
    caja = document.createElement('div'); caja.id = 'leyendo'; caja.className = 'leyendo';
    caja.innerHTML = '<div class="leyendo-caja"><div class="punto"></div><p></p></div>';
    document.body.append(caja);
  }
  caja.querySelector('p').innerHTML = texto;
}

async function leerImagenes(archivos, progreso = cargando) {
  if (!window.Tesseract) await new Promise((ok, falla) => {
    const s = document.createElement('script');
    s.src = 'vendor/tesseract/tesseract.min.js'; s.onload = ok; s.onerror = () => falla(new Error('No se pudo cargar el lector'));
    document.head.append(s);
  });
  const base = new URL('vendor/tesseract/', location.href).href;
  const worker = await window.Tesseract.createWorker('spa', 1, {
    workerPath: base + 'worker.min.js', corePath: base + 'core/', langPath: base + 'lang/', gzip: true,
  });
  try {
    const textos = [];
    for (let k = 0; k < archivos.length; k++) {
      progreso(`Leyendo captura ${k + 1} de ${archivos.length}…<small>Todo pasa dentro de tu celular 🔒</small>`);
      textos.push((await worker.recognize(archivos[k])).data.text);
    }
    return textos;
  } finally { worker.terminate(); }
}

async function deudaDesdeCaptura() {
  const archivos = await elegirImagenes();
  if (!archivos.length) return;
  let r;
  try {
    cargando('Preparando el lector…<small>La primera vez tarda un poquito</small>');
    const textos = await leerImagenes(archivos);
    r = juntarCapturas(textos.map((t) => leerCaptura(t)));
  } finally { cargando(null); }
  if (!r.compras.length && !r.cuota && !r.proximo_pago) {
    return aviso('No encontré datos de una deuda en esa captura. Prueba con la pantalla del detalle.', 'error');
  }
  await revisarCaptura(r);
}

async function revisarCaptura(r, deudaId = null) {
  const nombreEnt = r.entidad || '';
  const existente = (deudaId && deuda(deudaId)?.tipo === 'entidad' ? deuda(deudaId) : null) || soloDeudas().find((d) => nombreEnt && normalizarClave(d.nombre) === normalizarClave(nombreEnt));
  const comprasExistentes = (deudaId) => est.compras.filter((c) => c.deuda_id === deudaId);
  const coincideCompra = (deudaId, nombre) => {
    const k = normalizarClave(nombre);
    return k && comprasExistentes(deudaId).find((c) => { const j = normalizarClave(c.nombre); return j.includes(k) || k.includes(j); });
  };
  const promesa = dialogo({
    titulo: '📷 Esto encontré',
    cuerpo: `
      <p class="ayuda">Revisa que esté bien y corrige lo que haga falta antes de guardar.</p>
      <label>¿A qué deuda pertenece?
        <select name="destino" id="cap-destino">
          <option value="nueva">➕ Deuda nueva</option>
          ${est.deudas.filter((d) => d.tipo === 'entidad').map((d) => `<option value="${d.id}" ${existente?.id === d.id ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}
        </select></label>
      <label id="cap-nombre">Nombre de la deuda<input name="nombre" placeholder="Ej: Addi" value="${esc(nombreEnt)}"></label>
      <div class="dos">
        <label class="campo-monto">Cuota${campoPesos('cuota', r.cuota)}</label>
        <label>Próximo pago<input name="proximo_pago" type="date" value="${r.proximo_pago || ''}"></label>
      </div>
      ${r.compras.length ? `<h4 class="sub-grupo">Compras</h4>
        <div class="cap-compras">${r.compras.map((c, i) => `
          <div class="cap-compra">
            <label class="check"><input type="checkbox" name="c${i}_usar" checked> <span class="cap-estado" data-i="${i}">Guardar esta compra</span></label>
            <label>Nombre<input name="c${i}_nombre" value="${esc(c.nombre)}" placeholder="¿Qué compraste?"></label>
            <div class="tres">
              <label>Valor${campoPesos(`c${i}_valor`, c.valor)}</label>
              <label>Cuotas<input name="c${i}_total" type="number" min="1" max="60" value="${c.cuotas_total ?? ''}" placeholder="?"></label>
              <label>Pagadas<input name="c${i}_pagadas" type="number" min="0" max="60" value="${c.cuotas_pagadas ?? ''}" placeholder="0"></label>
            </div>
            <small class="ayuda">Te falta de esta compra: ${c.falta ? pesos(c.falta) : '—'}</small>
          </div>`).join('')}</div>` : ''}
      <label class="campo-monto">¿Cuánto debes en total en esta deuda?${campoPesos('falta', 0, 'id="cap-falta"')}</label>
      <p class="ayuda" id="cap-ayuda-falta"></p>`,
    aceptar: 'Guardar',
  });
  const dl = dialogo.ultimo;
  formatearPesos(dl);
  const sel = dl.querySelector('#cap-destino');
  const nuevasFaltan = (deudaId) => r.compras.reduce((s, c, i) =>
    s + (dl.querySelector(`[name=c${i}_usar]`).checked && !(deudaId && coincideCompra(deudaId, c.nombre)) ? c.falta || 0 : 0), 0);
  const actualizar = () => {
    const deudaId = sel.value === 'nueva' ? null : Number(sel.value);
    dl.querySelector('#cap-nombre').hidden = !!deudaId;
    r.compras.forEach((c, i) => {
      dl.querySelector(`.cap-estado[data-i="${i}"]`).textContent = deudaId && coincideCompra(deudaId, c.nombre) ? 'Actualizar (ya la tienes)' : 'Agregar esta compra';
    });
    const d = deudaId ? deuda(deudaId) : null;
    const sumaCompras = r.compras.reduce((s, c, i) => s + (dl.querySelector(`[name=c${i}_usar]`).checked ? c.falta || 0 : 0), 0);
    // Deuda nueva: lo que falta de las compras (o el pago total). Existente: lo que ya debías + las compras nuevas.
    const sugerido = d ? falta(d) + nuevasFaltan(deudaId) : sumaCompras || r.pago_total || 0;
    dl.querySelector('#cap-falta').value = sugerido ? Math.round(sugerido).toLocaleString('es-CO') : '';
    dl.querySelector('#cap-ayuda-falta').innerHTML = d
      ? `Ya debías ${pesos(falta(d))}${nuevasFaltan(deudaId) ? ` + ${pesos(nuevasFaltan(deudaId))} de compras nuevas` : ''}. Si la app de ${esc(d.nombre)} dice otro total, cámbialo.`
      : 'Si la app de la entidad dice otro total (con intereses), cámbialo.';
  };
  sel.addEventListener('change', actualizar);
  dl.querySelectorAll('[name$=_usar]').forEach((x) => x.addEventListener('change', actualizar));
  actualizar();
  const f = await promesa;
  if (!f) return;

  // Guardar
  const ahora = new Date(); ahora.setSeconds(0, 0);
  let d = f.destino === 'nueva' ? null : deuda(Number(f.destino));
  const datos = { cuota: aNumero(f.cuota) || d?.cuota || null, proximo_pago: f.proximo_pago || d?.proximo_pago || null };
  const nuevoTotal = aNumero(f.falta);
  if (!d || nuevoTotal !== falta(d)) Object.assign(datos, { saldo: nuevoTotal, saldo_desde: ahora.toISOString() });
  if (d) Object.assign(d, await est.datos.actualizarDeuda(d.id, datos));
  else {
    const nombre = (f.nombre || '').trim() || 'Deuda';
    d = await est.datos.crearDeuda({ ...datos, nombre, tipo: 'entidad', icono: '🛍️', claves: [normalizarClave(nombre)].filter(Boolean), orden: est.deudas.length + 1 });
    est.deudas.push(d);
  }
  let n = 0;
  for (let i = 0; i < r.compras.length; i++) {
    if (f[`c${i}_usar`] !== 'on') continue;
    const total = Math.max(1, Number(f[`c${i}_total`]) || 1);
    const c = {
      nombre: (f[`c${i}_nombre`] || '').trim() || 'Compra',
      valor: aNumero(f[`c${i}_valor`]) || null,
      cuotas_total: total,
      cuotas_pagadas: Math.min(total, Math.max(0, Number(f[`c${i}_pagadas`]) || 0)),
    };
    const ya = coincideCompra(d.id, c.nombre);
    if (ya) Object.assign(ya, await est.datos.actualizarCompra(ya.id, c));
    else est.compras.push(await est.datos.crearCompra({ ...c, deuda_id: d.id }));
    n++;
  }
  est.vista = 'deudas';
  aviso(`Listo ✅ ${d.nombre}${n ? ` · ${n} ${n === 1 ? 'compra' : 'compras'}` : ''}`);
  pintar();
}

// ── COPIA DE SEGURIDAD ──
const DIAS_RESPALDO = 30;
const ultimoRespaldo = () => est.preferencias.respaldo?.fecha || null;
const diasDesde = (iso) => Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);

function avisoRespaldo() {
  if (!est.deudasListas || movReales().length < 10) return '';
  const u = ultimoRespaldo();
  if (u && diasDesde(u) < DIAS_RESPALDO) return '';
  const accion = GOOGLE_CLIENT_ID ? 'respaldo-drive' : 'respaldo-descargar';
  return `<button class="alerta alerta-respaldo" data-accion="${accion}">☁️ ${u ? `Hace ${diasDesde(u)} días que no haces copia de seguridad.` : 'Todavía no tienes copia de seguridad de tus datos.'} <b>Hacerla ahora ›</b></button>`;
}

function panelRespaldo() {
  const u = ultimoRespaldo();
  const cuando = !u ? 'Todavía no has hecho ninguna copia.'
    : `Última copia: <b>${fmtCorta.format(new Date(u))}</b>${est.preferencias.respaldo?.donde === 'drive' ? ' en Google Drive' : ' (descargada)'}${diasDesde(u) ? ` · hace ${diasDesde(u)} ${diasDesde(u) === 1 ? 'día' : 'días'}` : ' · hoy'}.`;
  return `
    <section class="panel">
      <h3>☁️ Copia de seguridad</h3>
      <p class="ayuda">${cuando}</p>
      ${GOOGLE_CLIENT_ID ? `
        <button class="btn btn-primario" data-accion="respaldo-drive">Guardar copia en Google Drive</button>
        <p class="ayuda">Se guarda en tu Drive como <b>«${NOMBRE_ARCHIVO}»</b>. Cada copia <b>reemplaza la anterior</b>, así siempre tienes una sola y al día. La app solo puede ver ese archivo, no el resto de tu Drive.</p>`
      : '<p class="ayuda">Falta conectar Google Drive. Mientras tanto puedes descargar la copia al celular.</p>'}
      <button class="btn btn-suave" data-accion="respaldo-descargar">Descargar copia al celular</button>
      <p class="ayuda">Es un Excel con todo: movimientos, deudas, compras a cuotas, servicios y categorías. Te recordaré cada ${DIAS_RESPALDO} días.</p>
    </section>`;
}

const datosRespaldo = () => ({
  movimientos: est.movimientos, categorias: est.categorias, reglas: est.reglas,
  deudas: est.deudas, compras: est.compras, preferencias: est.preferencias,
});
async function blobRespaldo() {
  const XLSX = await import('../vendor/xlsx.mjs');
  const datos = XLSX.write(armarLibro(XLSX, datosRespaldo()), { type: 'array', bookType: 'xlsx' });
  return new Blob([datos], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
async function marcarRespaldo(extra) {
  const r = { ...(est.preferencias.respaldo || {}), ...extra, fecha: new Date().toISOString() };
  await est.datos.guardarPreferencia('respaldo', r);
  est.preferencias.respaldo = r;
}

async function respaldarEnDrive() {
  // Primero el permiso (tiene que ser justo después del toque, si no el celular bloquea la ventana de Google).
  const token = await pedirPermiso(GOOGLE_CLIENT_ID);
  cargando('Guardando copia en Google Drive…');
  try {
    const id = await subirADrive(await blobRespaldo(), token, est.preferencias.respaldo?.drive_id);
    await marcarRespaldo({ drive_id: id, donde: 'drive' });
  } finally { cargando(null); }
  aviso('☁️ Copia guardada en tu Google Drive');
  pintar(true);
}

async function descargarRespaldo() {
  aviso('Preparando la copia…');
  const blob = await blobRespaldo();
  descargar(blob, `mis-cuentas-copia-${diaDe(new Date())}.xlsx`);
  await marcarRespaldo({ donde: 'descarga' });
  pintar(true);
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
    ${panelHoja()}
    ${panelRespaldo()}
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
  let deudaSel = base.tipo !== 'ingreso' ? base.deuda_id || null : null;
  let cobroSel = base.tipo === 'ingreso' ? base.deuda_id || null : null;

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
      ${metas().length || meDeben().length ? `<label id="ed-ahorro-caja">${metas().length ? '🐷 ¿Es de un ahorro' : ''}${metas().length && meDeben().length ? ' o ' : '🤝 '}${meDeben().length ? 'lo pagaste por alguien que te lo debe' : ''}?<select name="ahorro_id"><option value="">No</option>${metas()
        .map((x) => `<option value="${x.id}" ${x.id === base.deuda_id ? 'selected' : ''}>🐷 ${esc(x.nombre)}</option>`).join('')}${meDeben()
        .map((x) => `<option value="${x.id}" ${x.id === base.deuda_id ? 'selected' : ''}>🤝 ${esc(x.nombre)} me lo debe</option>`).join('')}</select></label>` : ''}
      <div class="segmentado" id="ed-ambito">
        <button type="button" data-v="personal">Personal</button><button type="button" data-v="trabajo">Trabajo</button>
      </div>
      <div class="chips" id="ed-cats"></div>
      ${catCobros() && meDeben().length ? `<label id="ed-cobro-caja">🤝 ¿Es un pago de alguien que te debe?<select name="cobro_id" id="ed-cobro"><option value="">No</option>${meDeben()
        .map((d) => `<option value="${d.id}" ${d.id === base.deuda_id ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}</select></label>` : ''}
      ${soloDeudas().length ? `<label id="ed-deuda-caja">💳 ¿Es abono a una deuda?<select name="deuda_id" id="ed-deuda"><option value="">No</option>${soloDeudas()
        .filter((d) => seSuma(d) || falta(d) > 0 || d.id === base.deuda_id)
        .map((d) => `<option value="${d.id}" ${d.id === base.deuda_id ? 'selected' : ''}>${esc(d.nombre)}</option>`).join('')}</select></label>` : ''}
      <label>Nota (opcional)<input name="nota" placeholder="¿De qué fue?" value="${esc(base.nota || '')}"></label>
      ${est.facturasListas ? `<div class="ed-factura">
        <span>🧾 Factura: <b id="ed-fac-txt">${base.adjunto ? textoFotos(fotosDe(base).length) : 'sin fotos'}</b></span>
        ${base.adjunto ? '<button type="button" class="enlace" id="ed-fac-ver">Ver</button>' : ''}
        <button type="button" class="enlace" id="ed-fac">📷 Agregar ${base.adjunto ? 'más' : 'fotos'}</button>
      </div>` : ''}
      ${!nuevo && base.tipo && !esInterno(base) && !base.deuda_id ? '<button type="button" class="enlace" id="ed-dividir">✂️ Dividir en varias categorías</button>' : ''}
      ${!nuevo && base.tipo === 'ingreso' && !esInterno(base) && !base.deuda_id && est.deudasListas ? '<button type="button" class="enlace" id="ed-prestamo">💸 Fue plata que me prestaron</button>' : ''}
      ${base.texto_original ? `<details class="original-det"><summary>Mensaje original</summary><p class="texto-sms">${esc(base.texto_original)}</p></details>` : ''}`,
    aceptar: nuevo ? 'Agregar' : 'Guardar',
    peligro: nuevo ? null : 'Eliminar',
  });

  const d = dialogo.ultimo;
  const pintarEd = () => {
    d.querySelectorAll('#ed-tipo button').forEach((b) => b.classList.toggle('activo', b.dataset.v === tipo));
    d.querySelectorAll('#ed-ambito button').forEach((b) => b.classList.toggle('activo', b.dataset.v === ambito));
    const cajaAhorro = d.querySelector('#ed-ahorro-caja');
    if (cajaAhorro) cajaAhorro.hidden = !interno;
    const cajaDeuda = d.querySelector('#ed-deuda-caja');
    if (cajaDeuda) cajaDeuda.hidden = interno || tipo !== 'gasto';
    const cajaCobro = d.querySelector('#ed-cobro-caja');
    if (cajaCobro) cajaCobro.hidden = interno || tipo !== 'ingreso';
    const esAbono = !interno && ((!!deudaSel && tipo === 'gasto') || (!!cobroSel && tipo === 'ingreso'));
    d.querySelector('#ed-interno').closest('label').hidden = esAbono;
    d.querySelector('#ed-ambito').hidden = interno || esAbono;
    d.querySelector('#ed-cats').hidden = interno || esAbono;
    const cats = est.categorias.filter((c) => (c.activa || c.id === catId) && c.tipo === tipo && c.ambito === ambito && (!c.especial || c.id === catId));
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
  d.querySelector('#ed-deuda')?.addEventListener('change', (e) => { deudaSel = Number(e.target.value) || null; pintarEd(); });
  d.querySelector('#ed-cobro')?.addEventListener('change', (e) => { cobroSel = Number(e.target.value) || null; pintarEd(); });
  d._recoger = () => ({ tipo, ambito, categoria_id: catId, interno });
  let fotosNuevas = [];
  d.querySelector('#ed-fac')?.addEventListener('click', async () => {
    const f = await pedirFotos();
    if (f.length) { fotosNuevas = [...fotosNuevas, ...f]; d.querySelector('#ed-fac-txt').textContent = `📷 ${textoFotos(fotosNuevas.length)} lista${fotosNuevas.length === 1 ? '' : 's'} (se guardan al guardar)`; }
  });
  d.querySelector('#ed-fac-ver')?.addEventListener('click', () => { d.close(); verFactura(m.id); });
  d.querySelector('#ed-dividir')?.addEventListener('click', () => { d.close(); dividirMovimiento(m.id); });
  d.querySelector('#ed-prestamo')?.addEventListener('click', () => { d.close(); meprestaron(m.id); });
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
  const deudaId = r.interno ? Number(r.ahorro_id) || null : r.tipo === 'gasto' ? Number(r.deuda_id) || null : Number(r.cobro_id) || null;
  if (est.deudasListas) datos.deuda_id = deudaId;
  if (deudaId && !r.interno) Object.assign(datos, { ambito: 'personal', categoria_id: (r.tipo === 'gasto' ? catDeudas() : catCobros())?.id ?? null, estado: 'clasificado' });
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
  if (fotosNuevas.length) {
    try { await agregarFotos(est.movimientos.find((x) => x.id === guardado.id) || guardado, fotosNuevas); }
    catch (e) { aviso('No se pudo guardar la foto: ' + e.message, 'error'); }
  }
  if (deudaId && deudaId !== base.deuda_id && r.interno) return trasAhorro(guardado, deuda(deudaId));
  if (deudaId && deudaId !== base.deuda_id && r.tipo === 'ingreso') return trasCobro(guardado, deuda(deudaId));
  if (deudaId && deudaId !== base.deuda_id) {
    const dd = deuda(deudaId);
    return trasAbono(guardado, dd, (await preguntarCompras(guardado, dd)) || []);
  }
  if (guardado.estado === 'clasificado' && guardado.origen === 'sms' && !deudaId) await aprender(guardado);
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
