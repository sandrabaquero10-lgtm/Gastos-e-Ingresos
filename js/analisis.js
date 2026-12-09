// ─────────────────────────────────────────────────────────────
//  ANÁLISIS · "Así te fue este mes", suscripciones y presupuestos
//  sugeridos. Trabaja con movimientos ya "aplanados":
//  { mes: 'AAAA-MM', dia: 'AAAA-MM-DD', tipo, monto, cat, clave, nombre, subtipo }
// ─────────────────────────────────────────────────────────────

export function mesAnterior(mes, n = 1) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 - n, 15));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function totalesMes(movs, mes, hastaDia = 31) {
  const r = { ing: 0, gas: 0, porCat: {}, n: 0 };
  for (const m of movs) {
    if (m.mes !== mes || Number(m.dia.slice(8, 10)) > hastaDia) continue;
    r.n++;
    if (m.tipo === 'ingreso') r.ing += m.monto;
    if (m.tipo === 'gasto') { r.gas += m.monto; r.porCat[m.cat ?? 'sin'] = (r.porCat[m.cat ?? 'sin'] || 0) + m.monto; }
  }
  return r;
}

// Compara un mes con el anterior: totales y las categorías que más subieron / bajaron.
// Con hastaDia (mes en curso) compara solo del día 1 a ese día en los dos meses.
// Las categorías en `ignorar` (ej: sin clasificar, abonos a deudas) no salen en subidas/bajadas.
export function compararMeses(movs, mes, { hastaDia = 31, ignorar = [] } = {}) {
  const a = totalesMes(movs, mes, hastaDia), b = totalesMes(movs, mesAnterior(mes), hastaDia);
  const fuera = ignorar.map(String);
  const cats = new Set([...Object.keys(a.porCat), ...Object.keys(b.porCat)].filter((c) => !fuera.includes(c)));
  const cambios = [...cats].map((c) => ({ cat: c, ahora: a.porCat[c] || 0, antes: b.porCat[c] || 0, dif: (a.porCat[c] || 0) - (b.porCat[c] || 0) }));
  const pct = (x, y) => (y > 0 ? Math.round(((x - y) / y) * 100) : null);
  return {
    actual: a, anterior: b, hayAnterior: totalesMes(movs, mesAnterior(mes)).n > 0,
    gastoPct: pct(a.gas, b.gas), ingresoPct: pct(a.ing, b.ing),
    subidas: cambios.filter((c) => c.dif > 0).sort((x, y) => y.dif - x.dif),
    bajadas: cambios.filter((c) => c.dif < 0).sort((x, y) => x.dif - y.dif),
  };
}

// Suscripciones: cobros que se repiten mes a mes (este mes y el anterior) por casi el mismo
// valor (±8 %, por si cobran en dólares), o cualquier cobro en la categoría "Suscripciones".
export function detectarSuscripciones(movs, { catSuscripciones, mesActual, ignorar = [] }) {
  const grupos = new Map();
  for (const m of movs) {
    if (m.tipo !== 'gasto' || !m.clave || ignorar.includes(m.clave)) continue;
    if (m.subtipo && !['compra', 'pago'].includes(m.subtipo) && m.cat !== catSuscripciones) continue;
    if (!grupos.has(m.clave)) grupos.set(m.clave, []);
    grupos.get(m.clave).push(m);
  }
  const recientes = new Set([mesActual, mesAnterior(mesActual), mesAnterior(mesActual, 2)]);
  const lista = [];
  for (const [clave, ms] of grupos) {
    ms.sort((x, y) => y.dia.localeCompare(x.dia));
    const ultimo = ms[0];
    if (!recientes.has(ultimo.mes)) continue; // ya no se cobra
    const meses = new Set(ms.map((m) => m.mes));
    const deCategoria = ms.some((m) => m.cat === catSuscripciones);
    const parecidos = ms.filter((m) => Math.abs(m.monto - ultimo.monto) <= ultimo.monto * 0.08);
    const mesesParecidos = new Set(parecidos.map((m) => m.mes));
    const seguidos = mesesParecidos.has(mesAnterior(ultimo.mes));
    // Más de 2 cobros en un mismo mes suele ser una tienda, no una suscripción.
    const porMes = Math.max(...[...meses].map((x) => ms.filter((m) => m.mes === x).length));
    if (!(deCategoria || (seguidos && porMes <= 2))) continue;
    lista.push({ clave, nombre: ultimo.nombre, monto: ultimo.monto, ultimo: ultimo.dia, meses: meses.size, cat: ultimo.cat });
  }
  return lista.sort((a, b) => b.monto - a.monto);
}

// Presupuesto sugerido por categoría: el promedio de los últimos meses COMPLETOS con datos
// (hasta 3), redondeado hacia arriba a miles. Necesita al menos 2 meses.
export function sugerirPresupuestos(movs, mesActual, { excluir = [] } = {}) {
  const meses = [1, 2, 3].map((k) => mesAnterior(mesActual, k)).filter((x) => movs.some((m) => m.mes === x));
  if (meses.length < 2) return { meses: meses.length, sugeridos: {} };
  const suma = {};
  for (const m of movs) {
    if (m.tipo !== 'gasto' || m.cat == null || excluir.includes(m.cat) || !meses.includes(m.mes)) continue;
    suma[m.cat] = (suma[m.cat] || 0) + m.monto;
  }
  const sugeridos = {};
  for (const [c, v] of Object.entries(suma)) sugeridos[c] = Math.ceil(v / meses.length / 1000) * 1000;
  return { meses: meses.length, sugeridos };
}
