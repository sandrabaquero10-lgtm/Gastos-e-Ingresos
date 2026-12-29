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
      // Deudas (si todavía no se ejecutó la actualización 03 en Supabase, siguen vacías)
      const [deudas, compras, prefs] = await Promise.all([
        sb.from('deudas').select('*').order('orden').order('id'),
        sb.from('deuda_compras').select('*').order('id'),
        sb.from('preferencias').select('*'),
      ]);
      const deudasListas = !deudas.error && !compras.error && !prefs.error;
      // ¿Ya se ejecutó la actualización 04 (servicios)?
      const serviciosListos = deudasListas && !(await sb.from('deudas').select('estimado').limit(1)).error;
      // ¿Ya se ejecutó la actualización 06 (deudas que se suman cada semana o mes)?
      const frecuenciaLista = deudasListas && !(await sb.from('deudas').select('frecuencia').limit(1)).error;
      // ¿Ya se ejecutó la actualización 08 (fotos de facturas)?
      const facturasListas = !(await sb.from('movimientos').select('adjunto').limit(1)).error;
      return {
        categorias: ok(categorias), reglas: ok(reglas), movimientos: ok(movimientos),
        deudasListas, serviciosListos, frecuenciaLista, facturasListas,
        deudas: deudasListas ? deudas.data : [],
        compras: deudasListas ? compras.data : [],
        preferencias: deudasListas ? Object.fromEntries(prefs.data.map((p) => [p.clave, p.valor])) : {},
      };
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
    async crearDeuda(d) { return ok(await sb.from('deudas').insert(d).select().single()); },
    async actualizarDeuda(id, d) { return ok(await sb.from('deudas').update(d).eq('id', id).select().single()); },
    async borrarDeuda(id) { ok(await sb.from('deudas').delete().eq('id', id)); },
    async crearCompra(c) { return ok(await sb.from('deuda_compras').insert(c).select().single()); },
    async actualizarCompra(id, c) { return ok(await sb.from('deuda_compras').update(c).eq('id', id).select().single()); },
    async borrarCompra(id) { ok(await sb.from('deuda_compras').delete().eq('id', id)); },
    async guardarPreferencia(clave, valor) { ok(await sb.from('preferencias').upsert({ clave, valor })); },
    // Fotos de facturas (carpeta privada "facturas" de Supabase)
    async subirFactura(movId, blob) {
      const ruta = `${movId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
      ok(await sb.storage.from('facturas').upload(ruta, blob, { contentType: 'image/jpeg' }));
      return ruta;
    },
    async urlFactura(ruta) { return ok(await sb.storage.from('facturas').createSignedUrl(ruta, 3600)).signedUrl; },
    async borrarFactura(ruta) { await sb.storage.from('facturas').remove([ruta]); },
  };
}

// ── Modo demostración: datos de ejemplo (ficticios) guardados en este navegador ──
function datosDemo() {
  const LLAVE = 'mis-cuentas-demo-v7';
  let db = JSON.parse(localStorage.getItem(LLAVE) || 'null') || semilla();
  const guardar = () => localStorage.setItem(LLAVE, JSON.stringify(db));
  const id = () => crypto.randomUUID();
  const sig = (lista) => Math.max(0, ...lista.map((x) => x.id)) + 1;
  return {
    modo: 'demo',
    async sesion() { return sessionStorage.getItem('demo-sesion') ? { user: { email: 'demo@ejemplo.co' } } : null; },
    async entrar() { sessionStorage.setItem('demo-sesion', '1'); },
    async salir() { sessionStorage.removeItem('demo-sesion'); },
    async cargarTodo() { return { ...structuredClone(db), deudasListas: true, serviciosListos: true, frecuenciaLista: true, facturasListas: true }; },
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
    async crearDeuda(d) {
      const n = { id: sig(db.deudas), claves: [], saldo: 0, saldo_desde: new Date().toISOString(), orden: 0, ...d };
      db.deudas.push(n); guardar(); return structuredClone(n);
    },
    async actualizarDeuda(did, d) { const x = db.deudas.find((k) => k.id === did); Object.assign(x, d); guardar(); return structuredClone(x); },
    async borrarDeuda(did) {
      db.deudas = db.deudas.filter((k) => k.id !== did);
      db.compras = db.compras.filter((k) => k.deuda_id !== did);
      for (const m of db.movimientos) if (m.deuda_id === did) m.deuda_id = null;
      guardar();
    },
    async crearCompra(c) { const n = { id: sig(db.compras), cuotas_pagadas: 0, ...c }; db.compras.push(n); guardar(); return structuredClone(n); },
    async actualizarCompra(cid, c) { const x = db.compras.find((k) => k.id === cid); Object.assign(x, c); guardar(); return structuredClone(x); },
    async borrarCompra(cid) { db.compras = db.compras.filter((k) => k.id !== cid); guardar(); },
    async guardarPreferencia(clave, valor) { db.preferencias[clave] = valor; guardar(); },
    async subirFactura(movId, blob) {
      return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
    },
    async urlFactura(ruta) { return ruta; },
    async borrarFactura() {},
  };
}

function semilla() {
  const cats = [
    ['Mercado', 'personal', 'gasto', '🛒'], ['Comida y restaurantes', 'personal', 'gasto', '🍽️'],
    ['Transporte', 'personal', 'gasto', '🚌'], ['Servicios del hogar', 'personal', 'gasto', '💡'],
    ['Celular', 'personal', 'gasto', '📱'], ['Salud', 'personal', 'gasto', '💊'],
    ['Suscripciones', 'personal', 'gasto', '🔁'], ['Entretenimiento y juegos', 'personal', 'gasto', '🎮'],
    ['Transferencias a personas', 'personal', 'gasto', '🤝'], ['Abonos a deudas', 'personal', 'gasto', '💳'], ['Otros', 'personal', 'gasto', '•'],
    ['Equipo', 'trabajo', 'gasto', '📷'], ['Software y apps', 'trabajo', 'gasto', '💻'],
    ['Transporte de trabajo', 'trabajo', 'gasto', '🚕'], ['Publicidad', 'trabajo', 'gasto', '📣'],
    ['Impuestos y trámites', 'trabajo', 'gasto', '🧾'], ['Otros de trabajo', 'trabajo', 'gasto', '•'],
    ['Pago de cliente', 'trabajo', 'ingreso', '💼'], ['Otros ingresos de trabajo', 'trabajo', 'ingreso', '✨'],
    ['Regalos y otros ingresos', 'personal', 'ingreso', '🎁'], ['Me pagaron lo que me deben', 'personal', 'ingreso', '🤝'],
  ].map(([nombre, ambito, tipo, icono], i) => ({ id: i + 1, nombre, ambito, tipo, icono, orden: i, activa: true,
    especial: nombre === 'Abonos a deudas' ? 'deudas' : nombre === 'Me pagaron lo que me deben' ? 'cobros' : null }));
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
    [0, `Bancolombia: ANA, recibiste una transferencia de PEDRO RAMIREZ por $21,000.00 en tu cuenta *0000 conectada a la llave 3000000000 el ${f(0, '08:30')}. Dudas al 018000912345.`],
    [0, `Bancolombia: Trasladaste $150.000 de tu cuenta *0000 a tu Bolsillo Viaje el ${f(0, '09:10')}. Estamos cerca.`],
    [5, `Bancolombia: Retiraste $120,000 en nuestro corresponsal TIENDA CENTRO en MANIZALES, el ${f(5, '08:57')}. A tu lado siempre.`],
    [2, 'Bancolombia: Te informamos un movimiento por $48.000 en tu cuenta *0000. Estamos cerca.'],
    [0, `Bancolombia: Pagaste $95,000.00 a P A CUOTAFACIL desde tu producto 0000 el ${f(0, '07:40').replace(' a las', '')}:12. ¿Dudas? Llamanos al 018000912345. Estamos cerca`],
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
    ['gasto', 16900, 'STREAMFLIX', 'Entretenimiento y juegos', 5],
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
      ...(k <= 4 ? [['gasto', 16900, 'Entretenimiento y juegos', 'STREAMFLIX']] : []),
    ];
    for (const [tipo, monto, n, contraparte] of plan) {
      const d = new Date(base); d.setDate(3 + pasados.length % 24);
      pasados.push({ id: crypto.randomUUID(), creado_en: d.toISOString(), origen: 'sms', estado: 'clasificado', tipo, monto,
        contraparte, fecha: d.toISOString(), ambito: cat(n).ambito, categoria_id: cat(n).id, pregunta: false });
    }
  }
  // Deudas de ejemplo (ficticias)
  const dia = (n) => { const d = new Date(hoy); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const hace = (n) => { const d = new Date(hoy); d.setDate(d.getDate() - n); return d.toISOString(); };
  const deudas = [
    { id: 1, nombre: 'CuotaFácil', tipo: 'entidad', icono: '🛍️', claves: ['CUOTAFACIL'], saldo: 280000, saldo_desde: hace(20), cuota: 95000, proximo_pago: dia(2), orden: 1 },
    { id: 2, nombre: 'Crédito Tienda', tipo: 'entidad', icono: '🛍️', claves: ['CREDITIENDA'], saldo: 360000, saldo_desde: hace(20), cuota: 90000, proximo_pago: dia(12), orden: 2 },
    { id: 3, nombre: 'Carlos', tipo: 'persona', icono: '👤', claves: ['CARLOS'], saldo: 600000, saldo_desde: hace(20), cuota: null, proximo_pago: null, orden: 3 },
    { id: 5, nombre: 'Efigas', tipo: 'servicio', icono: '🔥', claves: ['EFIGAS'], saldo: 0, saldo_desde: hace(20), cuota: 55000, proximo_pago: dia(13), estimado: false, orden: 5 },
    { id: 8, nombre: 'Viaje a la costa', tipo: 'ahorro', icono: '🏖️', claves: ['VIAJE'], saldo: 300000, saldo_desde: hace(30), cuota: 2000000, proximo_pago: dia(180), orden: 300 },
    { id: 7, nombre: 'Psicóloga', tipo: 'persona', icono: '🧠', claves: ['MARTA'], saldo: 0, saldo_desde: hace(10), cuota: 70000, frecuencia: 'semana', proximo_pago: dia(-8), orden: 6 },
    { id: 6, nombre: 'Pedro', tipo: 'me_deben', frecuencia: 'mes', icono: '🤝', claves: ['PEDRO'], saldo: 14000, saldo_desde: hace(40), cuota: 7000, proximo_pago: dia(-25), orden: 200 },
    { id: 4, nombre: 'Laura', tipo: 'persona', icono: '👤', claves: ['LAURA'], saldo: 400000, saldo_desde: hace(20), cuota: null, proximo_pago: null, orden: 4 },
  ];
  const compras = [
    { id: 1, deuda_id: 1, nombre: 'Zapatos', valor: 120000, cuotas_total: 3, cuotas_pagadas: 2 },
    { id: 2, deuda_id: 1, nombre: 'Chaqueta', valor: 90000, cuotas_total: 2, cuotas_pagadas: 0 },
    { id: 3, deuda_id: 1, nombre: 'Audífonos', valor: 60000, cuotas_total: 4, cuotas_pagadas: 1 },
    { id: 4, deuda_id: 2, nombre: 'Tenis', valor: 330000, cuotas_total: 4, cuotas_pagadas: 0 },
  ];
  const abono = { id: crypto.randomUUID(), creado_en: hace(6), origen: 'sms', estado: 'clasificado', tipo: 'gasto', subtipo: 'transferencia',
    monto: 100000, contraparte: 'LAURA GOMEZ', fecha: hace(6), ambito: 'personal', categoria_id: cat('Abonos a deudas').id, deuda_id: 4, pregunta: true };
  return {
    deudas, compras, preferencias: {},
    categorias: cats,
    reglas: [regla('TIENDAS ARA', 'Mercado'), regla('CAPCUT', 'Software y apps'), regla('EMPOCALDAS', 'Servicios del hogar'),
      regla('DROGUERIA', 'Salud'), regla('ESTUDIO LUZ NORTE SAS', 'Pago de cliente')],
    movimientos: [...sms, ...clasif, ...pasados, abono].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')),
  };
}
