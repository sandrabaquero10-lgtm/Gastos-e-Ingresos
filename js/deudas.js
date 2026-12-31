// ─────────────────────────────────────────────────────────────
//  DEUDAS · Cálculos (sin pantallas): cuánto falta, a qué deuda
//  corresponde un pago y el plan mes a mes para salir de deudas.
// ─────────────────────────────────────────────────────────────
import { normalizarClave } from './lector.js';

const fechaDe = (m) => m.fecha || m.creado_en;
// Al minuto, igual que la hora de los SMS (para no dejar por fuera un pago del mismo minuto).
const alMinuto = (iso) => { const d = new Date(iso); d.setSeconds(0, 0); return d.getTime(); };

export const abonosDe = (d, movimientos) =>
  movimientos.filter((m) => m.deuda_id === d.id && m.tipo === 'gasto' && m.monto);

// Lo que falta = lo que se debía en "saldo_desde" − abonos hechos desde ese momento.
// Si la deuda se suma sola (ej: la psicóloga cada semana), también cuenta lo que se ha sumado.
export function faltaDe(d, movimientos, hoy) {
  if (hoy && esRecurrente(d)) return Math.max(0, teDebe(d, movimientos, hoy).debe);
  const desde = alMinuto(d.saldo_desde);
  const pagado = abonosDe(d, movimientos)
    .filter((m) => new Date(fechaDe(m)).getTime() >= desde)
    .reduce((s, m) => s + Number(m.monto), 0);
  return Math.max(0, Number(d.saldo || 0) - pagado);
}

// ── LO QUE SE SUMA SOLO (cada semana o cada mes) ──
const sumarDias = (f, n) => new Date(Date.parse(f + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// Fecha del cobro número k (0 = el primero, que es proximo_pago).
export const fechaCargo = (d, k) => (d.frecuencia === 'semana' ? sumarDias(d.proximo_pago, 7 * k) : sumarMes(d.proximo_pago, k));
// Una deuda tuya que crece sola (ej: sesiones con la psicóloga).
export const esRecurrente = (d) => !!(d.frecuencia && d.cuota && d.proximo_pago);

// ── TE DEBEN ──
// Pagos que te hizo una persona que te debe (ingresos unidos a ella).
export const pagosRecibidos = (d, movimientos) =>
  movimientos.filter((m) => m.deuda_id === d.id && m.tipo === 'ingreso' && m.monto);

// Cuánto se debe hoy (te deben, o debes tú si la deuda se suma sola):
//   lo que se debía en "saldo_desde"
// + la cuota de cada semana/mes que ya se cumplió (desde proximo_pago, que es el primer cobro)
// − lo pagado desde "saldo_desde".
// Si es negativo, se pagó por adelantado. Sin frecuencia, "te deben" se suma cada mes.
// Con "citas" (fechas ISO de Google Calendar): se suma la cuota por cada cita desde "saldo_desde" hasta hoy.
export function teDebe(d, movimientos, hoy, citas = null) {
  let cobros = 0;
  const desde = alMinuto(d.saldo_desde);
  if (citas) cobros = citas.filter((c) => Date.parse(c) >= desde && c.slice(0, 10) <= hoy).length;
  else if (d.cuota && d.proximo_pago) while (cobros < 2000 && fechaCargo(d, cobros) <= hoy) cobros++;
  const pagos = d.tipo === 'me_deben' ? pagosRecibidos(d, movimientos) : abonosDe(d, movimientos);
  const pagado = pagos
    .filter((m) => new Date(fechaDe(m)).getTime() >= desde)
    .reduce((s, m) => s + Number(m.monto), 0);
  // A alguien que te debe también se le suma lo que pagaste por él/ella (gastos unidos a esa persona).
  const prestado = d.tipo === 'me_deben'
    ? movimientos.filter((m) => m.deuda_id === d.id && m.tipo === 'gasto' && m.monto && new Date(fechaDe(m)).getTime() >= desde).reduce((s, m) => s + Number(m.monto), 0)
    : 0;
  const debe = Number(d.saldo || 0) + cobros * Number(d.cuota || 0) + prestado - pagado;
  return { debe, cobros, pagado, prestado, proximo: !citas && d.cuota && d.proximo_pago ? fechaCargo(d, cobros) : null };
}

// ── AHORROS (metas) ──
// Lo ahorrado = lo que tenías en "saldo_desde" + lo que metiste − lo que sacaste desde ese momento.
// Meta: d.cuota = cuánto quieres juntar; d.proximo_pago = para cuándo (opcional).
export function ahorradoEn(d, movimientos) {
  const desde = alMinuto(d.saldo_desde);
  return movimientos
    .filter((m) => m.deuda_id === d.id && m.monto && new Date(fechaDe(m)).getTime() >= desde)
    .reduce((s, m) => s + (m.tipo === 'ingreso' ? -1 : 1) * Number(m.monto), Number(d.saldo || 0));
}
// ¿Cuánto apartar al mes para llegar a la meta a tiempo?
export function porMesAhorro(d, ahorrado, hoy) {
  const falta = Number(d.cuota || 0) - ahorrado;
  if (!d.cuota || !d.proximo_pago || falta <= 0) return null;
  // Meses de verdad que faltan (por días): del 17 dic al 16 ene es 1 mes, no 2.
  const dias = Math.round((Date.parse(d.proximo_pago + 'T12:00:00Z') - Date.parse(hoy + 'T12:00:00Z')) / 864e5);
  const meses = Math.max(1, Math.round(dias / 30.44));
  return { meses, monto: Math.ceil(falta / meses / 1000) * 1000 };
}

export const compraTerminada = (c) => c.cuotas_pagadas >= c.cuotas_total;

// ¿Este pago (por el nombre que trae el SMS) es de alguna deuda?
export function sugerirDeuda(contraparte, deudas) {
  const texto = ` ${normalizarClave(contraparte)} `;
  if (!texto.trim()) return null;
  let mejor = null, largo = 0;
  for (const d of deudas) {
    for (const k of d.claves || []) {
      const c = normalizarClave(k);
      if (c && texto.includes(` ${c} `) && c.length > largo) { mejor = d; largo = c.length; }
    }
  }
  return mejor;
}

// "2027-01-31" + 1 mes → "2027-02-28"
export function sumarMes(fecha, n = 1) {
  const [a, m, d] = fecha.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
  const x = new Date(Date.UTC(a, m - 1 + n, Math.min(d, ultimo)));
  return x.toISOString().slice(0, 10);
}

// Después de un abono: si la fecha de pago estaba cerca (o ya pasó), pasa al mes siguiente.
export function siguientePago(proximo, fechaAbono) {
  if (!proximo) return null;
  const limite = sumarMes(proximo, -1); // un mes antes de la fecha de pago
  const dia = fechaAbono.slice(0, 10);
  return dia > limite ? sumarMes(proximo) : proximo;
}

const mesSig = (mes) => sumarMes(mes + '-01').slice(0, 7);

// Plan para salir de deudas.
// Cada mes: primero las cuotas fijas (Addi, Sistecrédito…), para no pagar mora;
// lo que sobra va a la deuda MÁS PEQUEÑA sin cuota (los amigos) hasta terminarla, y luego a la siguiente.
// Si ya no quedan deudas sin cuota, lo que sobra adelanta las de cuota (y así ahorras intereses).
// deudas: [{ id, nombre, falta, cuota, proximo_pago }]
export function planDeudas(deudas, mensual, mesInicio) {
  const vivas = deudas.filter((d) => d.falta > 0).map((d) => ({ ...d, resta: d.falta }));
  const cuotasMes = vivas.filter((d) => d.cuota > 0).reduce((s, d) => s + Math.min(d.cuota, d.resta), 0);
  if (!vivas.length) return { meses: [], fin: null, cuotasMes: 0, alcanza: true };
  if (!(mensual > 0)) return { meses: [], fin: null, cuotasMes, alcanza: false };
  const meses = [];
  let mes = mesInicio;
  for (let i = 0; i < 120 && vivas.some((d) => d.resta > 0); i++) {
    let caja = mensual;
    const pagos = {};
    const pagar = (d, v) => { v = Math.min(v, d.resta, caja); if (v <= 0) return; d.resta -= v; caja -= v; pagos[d.id] = (pagos[d.id] || 0) + v; };
    // 1) Cuotas fijas (solo si ya empezó a cobrar).
    for (const d of vivas) if (d.cuota > 0 && (!d.proximo_pago || d.proximo_pago.slice(0, 7) <= mes)) pagar(d, d.cuota);
    // 2) Lo que sobra: a la deuda sin cuota más pequeña primero.
    for (const d of vivas.filter((x) => !(x.cuota > 0) && x.resta > 0).sort((a, b) => a.resta - b.resta)) pagar(d, caja);
    // 3) Si sobra todavía: adelantar las de cuota (la más pequeña primero).
    for (const d of vivas.filter((x) => x.cuota > 0 && x.resta > 0 && (!x.proximo_pago || x.proximo_pago.slice(0, 7) <= mes)).sort((a, b) => a.resta - b.resta)) pagar(d, caja);
    const lista = vivas.filter((d) => pagos[d.id]).map((d) => ({ id: d.id, nombre: d.nombre, monto: pagos[d.id], termina: d.resta <= 0 }));
    meses.push({ mes, pagos: lista, total: lista.reduce((s, p) => s + p.monto, 0) });
    mes = mesSig(mes);
  }
  const pendiente = vivas.some((d) => d.resta > 0);
  return { meses, fin: pendiente ? null : meses.at(-1)?.mes || null, cuotasMes, alcanza: mensual >= cuotasMes };
}

// ── SERVICIOS (luz, agua, gas…): la app aprende la fecha y el valor de tus pagos ──
const restarDias = (f, n) => new Date(Date.parse(f + 'T12:00:00Z') - n * 864e5).toISOString().slice(0, 10);

// diaDe: convierte una fecha ISO al día "AAAA-MM-DD" en Colombia.
export function estadoServicio(s, movimientos, diaDe) {
  const pagos = movimientos
    .filter((m) => m.tipo === 'gasto' && m.monto && m.fecha && sugerirDeuda(m.contraparte, [s]))
    .sort((a, b) => b.fecha.localeCompare(a.fecha));
  const ultimos = pagos.slice(0, 3);
  const monto = ultimos.length ? Math.round(ultimos.reduce((t, m) => t + Number(m.monto), 0) / ultimos.length) : Number(s.cuota) || null;
  const ultimo = pagos[0] ? diaDe(pagos[0].fecha) : null;
  let proximo = s.proximo_pago || null, estimado = !!s.estimado;
  // Si ya pagaste este mes (o no había fecha), el próximo es un mes después del último pago.
  if (ultimo && (!proximo || ultimo >= restarDias(proximo, 20))) { proximo = sumarMes(ultimo); estimado = true; }
  return { proximo, estimado, monto, ultimo, pagos: pagos.length };
}

// Servicios que la app encuentra en tus pagos clasificados como "Servicios del hogar" y que aún no tienes.
export function serviciosNuevos(movimientos, servicios, catId, nombreDe, ignorados = []) {
  const nuevos = new Map();
  for (const m of movimientos) {
    if (m.tipo !== 'gasto' || m.categoria_id !== catId || !m.contraparte) continue;
    if (sugerirDeuda(m.contraparte, servicios)) continue;
    const { nombre, clave } = nombreDe(m.contraparte);
    if (!clave || ignorados.includes(clave) || nuevos.has(clave)) continue;
    nuevos.set(clave, { nombre, clave });
  }
  return [...nuevos.values()];
}
