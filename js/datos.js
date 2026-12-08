// ─────────────────────────────────────────────────────────────
//  DATOS · Habla con Supabase (o con una base de demostración
//  guardada en el navegador si todavía no hay Supabase configurado).
// ─────────────────────────────────────────────────────────────
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { leerMensaje } from './lector.js';

export async function crearDatos() {
  const forzarDemo = new URLSearchParams(location.search).has('demo');
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || forzarDemo) return datosDemo();
  await cargarScript('vendor/supabase.js'); // librería oficial de Supabase, incluida en la app
  return datosNube(window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY));
}

function cargarScript(src) {
  return new Promise((ok, falla) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => falla(new Error('No se pudo cargar ' + src));
    document.head.append(s);
  });
}

function ok({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

function datosNube(sb) {
  return {
    modo: 'nube',
    async sesion() {
      const { data } = await sb.auth.getSession();
      return data.session;
    },
    async entrar(email, clave) {
      const { error } = await sb.auth.signInWithPassword({ email, password: clave });
      if (error) throw new Error(error.message.includes('Invalid') ? 'Correo o contraseña incorrectos' : error.message);
      const esDuena = ok(await sb.rpc('reclamar_duena'));
      if (!esDuena) {
        await sb.auth.signOut();
        throw new Error('Esta cuenta no tiene acceso a la app.');
      }
    },
    async salir() { await sb.auth.signOut(); },
    async cargarTodo() {
      const [categorias, reglas, movimientos] = await Promise.all([
        sb.from('categorias').select('*').order('orden'),
        sb.from('reglas').select('*'),
        sb.from('movimientos').select('*').order('fecha', { ascending: false, nullsFirst: true }).limit(10000),
      ]);
      return { categorias: ok(categorias), reglas: ok(reglas), movimientos: ok(movimientos) };
    },
    async actualizarMovimiento(id, cambios) {
      return ok(await sb.from('movimientos').update(cambios).eq('id', id).select().single());
    },
    async crearMovimiento(m) {
      return ok(await sb.from('movimientos').insert(m).select().single());
    },
    async borrarMovimiento(id) { ok(await sb.from('movimientos').delete().eq('id', id)); },
    async guardarRegla(r) {
      return ok(await sb.from('reglas').upsert({ ...r, actualizado: new Date().toISOString() }).select().single());
    },
    async crearCategoria(c) { return ok(await sb.from('categorias').insert(c).select().single()); },
    async actualizarCategoria(id, c) { return ok(await sb.from('categorias').update(c).eq('id', id).select().single()); },
  };
}

// ── Modo demostración: datos de ejemplo (ficticios) guardados en este navegador ──
function datosDemo() {
  const LLAVE = 'mis-cuentas-demo-v2';
  let db = JSON.parse(localStorage.getItem(LLAVE) || 'null') || semilla();
  const guardar = () => localStorage.setItem(LLAVE, JSON.stringify(db));
  const id = () => crypto.randomUUID();
  return {
    modo: 'demo',
    async sesion() { return sessionStorage.getItem('demo-sesion') ? { user: { email: 'demo@ejemplo.co' } } : null; },
    async entrar() { sessionStorage.setItem('demo-sesion', '1'); },
    async salir() { sessionStorage.removeItem('demo-sesion'); },
    async cargarTodo() { return structuredClone(db); },
    async actualizarMovimiento(mid, cambios) {
      const m = db.movimientos.find((x) => x.id === mid);
      Object.assign(m, cambios); guardar(); return structuredClone(m);
    },
    async crearMovimiento(m) {
      const nuevo = { id: id(), creado_en: new Date().toISOString(), ...m };
      db.movimientos.unshift(nuevo); guardar(); return structuredClone(nuevo);
    },
    async borrarMovimiento(mid) { db.movimientos = db.movimientos.filter((x) => x.id !== mid); guardar(); },
    async guardarRegla(r) {
      db.reglas = db.reglas.filter((x) => x.clave !== r.clave).concat(r); guardar(); return r;
    },
    async crearCategoria(c) {
      const n = { id: Math.max(0, ...db.categorias.map((x) => x.id)) + 1, activa: true, ...c };
      db.categorias.push(n); guardar(); return n;
    },
    async actualizarCategoria(cid, c) {
      const x = db.categorias.find((k) => k.id === cid); Object.assign(x, c); guardar(); return x;
    },
  };
}

function semilla() {
  const cats = [
    ['Mercado', 'personal', 'gasto', '🛒'], ['Comida y restaurantes', 'personal', 'gasto', '🍽️'],
    ['Transporte', 'personal', 'gasto', '🚌'], ['Servicios del hogar', 'personal', 'gasto', '💡'],
    ['Celular', 'personal', 'gasto', '📱'], ['Salud', 'personal', 'gasto', '💊'],
    ['Suscripciones', 'personal', 'gasto', '🔁'], ['Entretenimiento y juegos', 'personal', 'gasto', '🎮'],
    ['Transferencias a personas', 'personal', 'gasto', '🤝'], ['Otros', 'personal', 'gasto', '•'],
    ['Equipo', 'trabajo', 'gasto', '📷'], ['Software y apps', 'trabajo', 'gasto', '💻'],
    ['Transporte de trabajo', 'trabajo', 'gasto', '🚕'], ['Publicidad', 'trabajo', 'gasto', '📣'],
    ['Impuestos y trámites', 'trabajo', 'gasto', '🧾'], ['Otros de trabajo', 'trabajo', 'gasto', '•'],
    ['Pago de cliente', 'trabajo', 'ingreso', '💼'], ['Otros ingresos de trabajo', 'trabajo', 'ingreso', '✨'],
    ['Ingresos personales', 'personal', 'ingreso', '🎁'],
  ].map(([nombre, ambito, tipo, icono], i) => ({ id: i + 1, nombre, ambito, tipo, icono, orden: i, activa: true }));
  const cat = (n) => cats.find((c) => c.nombre === n);
  const regla = (clave, n) => ({ clave, ambito: cat(n).ambito, categoria_id: cat(n).id });

  const hoy = new Date();
  const f = (diasAtras, h = '10:15') => {
    const d = new Date(hoy); d.setDate(d.getDate() - diasAtras);
    const dd = String(d.getDate()).padStart(2, '0'), mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${d.getFullYear()} a las ${h}`;
  };
  const sms = [
    [0, `Bancolombia: Compraste $12.410,00 en TIENDAS ARA con tu T.Deb *0000, el ${f(0, '06:07')}. Estamos cerca.`],
    [0, `Bancolombia: ANA, recibiste una transferencia de ESTUDIO LUZ NORTE SAS por $850,000.00 en tu cuenta *0000 conectada a la llave 3000000000 el ${f(0, '05:12')}. Dudas al 018000912345.`],
    [1, `Bancolombia: Compraste $29.900,00 en CapCut con tu T.Deb *0000, el ${f(1, '00:03')}. Estamos cerca.`],
    [1, `Bancolombia: ANA, transferiste $45,000.00 a la llave @3000000000 desde tu cuenta *0000 a JUAN PEREZ GOMEZ el ${f(1, '12:53')}. Dudas al 018000912345.`],
    [5, `Bancolombia: Retiraste $120,000 en nuestro corresponsal TIENDA CENTRO en MANIZALES, el ${f(5, '08:57')}. A tu lado siempre.`],
    [2, 'Bancolombia: Te informamos un movimiento por $48.000 en tu cuenta *0000. Estamos cerca.'],
  ].map(([dias, texto]) => {
    const r = leerMensaje(texto);
    const creado = new Date(hoy); creado.setDate(creado.getDate() - dias);
    return { id: crypto.randomUUID(), creado_en: creado.toISOString(), origen: 'sms', texto_original: texto,
      ...r, fecha: r.fecha || creado.toISOString() };
  });
  const clasif = [
    ['gasto', 66800, 'DROGUERIA SAN JOSE', 'Salud', 3], ['gasto', 56763, 'Empocaldas', 'Servicios del hogar', 6],
    ['gasto', 41350, 'EPC*EPIC GAMES STORE', 'Entretenimiento y juegos', 8], ['ingreso', 1200000, 'PRODUCTORA ANDINA SAS', 'Pago de cliente', 9],
    ['gasto', 389000, 'ADOBE SYSTEMS', 'Software y apps', 10], ['gasto', 35000, 'Recarga celular', 'Celular', 4],
    ['gasto', 92000, 'RESTAURANTE EL MOLINO', 'Comida y restaurantes', 7], ['ingreso', 320000, 'Pago en efectivo · Boda Gómez', 'Pago de cliente', 2],
    ['gasto', 18000, 'Taxi a rodaje', 'Transporte de trabajo', 2], ['gasto', 210000, 'MERCADO LA 14', 'Mercado', 11],
  ].map(([tipo, monto, contraparte, n, dias]) => {
    const d = new Date(hoy); d.setDate(d.getDate() - dias);
    return { id: crypto.randomUUID(), creado_en: d.toISOString(), origen: contraparte.includes('efectivo') || contraparte.includes('Taxi') ? 'manual' : 'sms',
      estado: 'clasificado', tipo, monto, contraparte, fecha: d.toISOString(), ambito: cat(n).ambito, categoria_id: cat(n).id, pregunta: false };
  });
  // Meses anteriores (ejemplo) para ver el gráfico mes a mes.
  const pasados = [];
  for (let k = 1; k <= 10; k++) {
    const base = new Date(hoy.getFullYear(), hoy.getMonth() - k, 12, 12);
    const plan = [
      ['ingreso', 900000 + ((k * 370000) % 1600000), 'Pago de cliente', 'CLIENTE ' + k],
      ['gasto', 180000 + ((k * 53000) % 160000), 'Mercado', 'MERCADO LA 14'],
      ['gasto', 59000 + ((k * 7000) % 30000), 'Servicios del hogar', 'Empocaldas'],
      ['gasto', 29900, 'Software y apps', 'CapCut'],
      ['gasto', 60000 + ((k * 41000) % 220000), 'Comida y restaurantes', 'RESTAURANTE'],
      ...(k % 3 === 0 ? [['gasto', 850000, 'Equipo', 'LENTE CAMARA']] : []),
    ];
    for (const [tipo, monto, n, contraparte] of plan) {
      const d = new Date(base); d.setDate(3 + pasados.length % 24);
      pasados.push({ id: crypto.randomUUID(), creado_en: d.toISOString(), origen: 'sms', estado: 'clasificado', tipo, monto,
        contraparte, fecha: d.toISOString(), ambito: cat(n).ambito, categoria_id: cat(n).id, pregunta: false });
    }
  }
  return {
    categorias: cats,
    reglas: [regla('TIENDAS ARA', 'Mercado'), regla('CAPCUT', 'Software y apps'), regla('EMPOCALDAS', 'Servicios del hogar'),
      regla('DROGUERIA', 'Salud'), regla('ESTUDIO LUZ NORTE SAS', 'Pago de cliente')],
    movimientos: [...sms, ...clasif, ...pasados].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')),
  };
}
