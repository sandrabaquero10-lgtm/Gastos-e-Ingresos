// ─────────────────────────────────────────────────────────────
//  CAPTURA · Lee el texto de una captura de pantalla de una deuda
//  (Addi, Sistecrédito u otra) y saca: compras, cuotas, valor de la
//  cuota, próximo pago y cuánto falta. El texto lo saca Tesseract
//  (dentro del celular); aquí solo se interpreta.
// ─────────────────────────────────────────────────────────────

const MESES = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12 };
const dos = (n) => String(n).padStart(2, '0');
const sinTildes = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');

// "$ 1.234.567" o "$103.437" → 1234567 (pesos colombianos: el punto separa miles)
function pesos(t) {
  const m = /\$\s?(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,]\d{2}(?!\d))?/.exec(t || '');
  return m ? Number(m[1].replace(/[.,]/g, '')) : null;
}
const todosLosPesos = (t) => [...(t || '').matchAll(/\$\s?(\d{1,3}(?:[.,]\d{3})+|\d+)/g)].map((m) => Number(m[1].replace(/[.,]/g, '')));

// "06/01/2027", "1 de ene. de 2027", "01 de ene." (sin año → la próxima vez que llegue esa fecha)
export function leerFechaTexto(t, hoy = new Date()) {
  let m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(t);
  if (m) {
    const a = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${a}-${dos(m[2])}-${dos(m[1])}`;
  }
  m = /(\d{1,2})\s*(?:de\s*)?([a-z]{3})[a-z]*\.?(?:\s*(?:de|del)?\s*(\d{4}))?/i.exec(sinTildes(t));
  if (!m || !MESES[m[2].toLowerCase()]) return null;
  const d = Number(m[1]), mes = MESES[m[2].toLowerCase()];
  if (d < 1 || d > 31) return null;
  let a = m[3] ? Number(m[3]) : hoy.getFullYear();
  if (!m[3] && `${a}-${dos(mes)}-${dos(d)}` < hoy.toISOString().slice(0, 10)) a++;
  return `${a}-${dos(mes)}-${dos(d)}`;
}

// ¿De qué entidad es la captura?
export function adivinarEntidad(texto) {
  const t = sinTildes(texto).toLowerCase();
  if (/\baddi\b|adelante soluciones|abonar a esta compra|fianza pagada/.test(t)) return 'Addi';
  if (/sistecredito|credinet|cuotas pendientes|pagare\b/.test(t)) return 'Sistecrédito';
  return null;
}

const limpiarNombre = (s) => s.replace(/^[^A-Za-zÁÉÍÓÚÑáéíóúñ0-9]+/, '').replace(/[|<>€©®]+/g, '').replace(/\s+/g, ' ').trim();
const esBasura = (s) => !s || s.length < 3 || /^\d{1,2}:\d{2}/.test(s) || !/[a-zA-Z]{3}/.test(s);

export function leerCaptura(textoOriginal, hoy = new Date()) {
  const lineas = String(textoOriginal || '').replace(/\$\s?[Oo](?![\w.,])/g, '$ 0').split(/\n/).map((l) => l.trim()).filter(Boolean);
  const t = lineas.join('\n');
  const tn = sinTildes(t).toLowerCase();
  const buscar = (re) => { const i = lineas.findIndex((l) => re.test(sinTildes(l).toLowerCase())); return i < 0 ? null : { i, linea: lineas[i] }; };
  const valorDe = (re) => { const r = buscar(re); return r ? pesos(r.linea) ?? pesos(lineas[r.i + 1]) : null; };

  const r = { entidad: adivinarEntidad(t), compras: [], cuota: null, proximo_pago: null, pago_total: null };

  // Próximo pago (fecha)
  for (const re of [/proxim[oa]\s+(fecha\s+de\s+)?pago/, /paga\s+hasta/, /fecha\s+limite/, /vence/]) {
    const x = buscar(re);
    if (!x) continue;
    const f = leerFechaTexto(x.linea.replace(/^.*?(pago|hasta|limite|vence)/i, ''), hoy) || leerFechaTexto(lineas[x.i + 1] || '', hoy);
    if (f) { r.proximo_pago = f; break; }
  }
  // Valor de la cuota
  r.cuota = valorDe(/valor\s+(de\s+la\s+)?cuota|pago\s+minimo|cuota\s+mensual/);
  if (!r.cuota) { const x = buscar(/paga\s+hasta/); if (x) r.cuota = pesos(lineas[x.i - 1]) ?? pesos(x.linea); }
  r.pago_total = valorDe(/^pago\s+total/);

  // Detalle de UNA compra (ej: Addi → "Fajas Salome", Sistecrédito → "Bata Manizales 16")
  const valor = valorDe(/valor\s+(de\s+la\s+compra|del\s+credito)/);
  const totalCuotas = (() => {
    let m = /(?:nro|numero|no)\.?\s*de\s*cuotas\D{0,4}(\d{1,2})/.exec(tn);
    if (m) return { total: Number(m[1]) };
    m = /cuotas\s+pendientes\D{0,4}(\d{1,2})\s*de\s*(\d{1,2})/.exec(tn);
    if (m) return { total: Number(m[2]), pendientes: Number(m[1]) };
    m = /cuota\s+(\d{1,2})\s*de\s*(\d{1,2})/.exec(tn);
    if (m) return { total: Number(m[2]), pagadas: Number(m[1]) - 1 };
    return null;
  })();
  if (valor || totalCuotas) {
    let nombre = '';
    const id = buscar(/^id\s+del\s+credito/);
    const det = buscar(/detalle\s+del\s+credito/);
    if (id && !esBasura(lineas[id.i - 1])) nombre = limpiarNombre(lineas[id.i - 1]);
    else if (det && !esBasura(lineas[det.i + 1])) nombre = limpiarNombre(lineas[det.i + 1]);
    // Capital abonado / pendiente (a veces vienen en dos columnas: títulos en una línea, valores en la siguiente)
    let abonado = null, pendiente = null;
    const cols = buscar(/capital\s+abonado\s+capital\s+pendiente/);
    if (cols) { const v = todosLosPesos(lineas[cols.i + 1]); if (v.length === 2) [abonado, pendiente] = v; }
    abonado ??= valorDe(/capital\s+(abonado|pagado)/);
    pendiente ??= valorDe(/capital\s+pendiente|saldo\s+pendiente/);
    const total = totalCuotas?.total || null;
    let pagadas = null;
    if (total && totalCuotas.pendientes != null) pagadas = Math.max(0, total - totalCuotas.pendientes);
    else if (total && totalCuotas.pagadas != null) pagadas = Math.max(0, totalCuotas.pagadas);
    else if (total && valor && abonado != null) pagadas = Math.min(total, Math.round((abonado / valor) * total));
    // Lo que falta: cuotas que quedan × valor de la cuota; si no, el capital pendiente; si no, el pago total.
    const quedan = total != null && pagadas != null ? total - pagadas : null;
    const falta = r.cuota && quedan != null ? r.cuota * quedan : pendiente ?? r.pago_total ?? valor;
    r.compras.push({ nombre, valor, cuotas_total: total, cuotas_pagadas: pagadas, falta });
  } else {
    // Lista de compras (ej: pantalla principal de Addi): "Trendy $ 79.600" + "Capital pendiente $ 70.565"
    lineas.forEach((l, i) => {
      if (!/capital\s+pendiente|saldo\s+pendiente/i.test(sinTildes(l))) return;
      const pendiente = pesos(l);
      for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
        const v = pesos(lineas[k]);
        const nombre = limpiarNombre(lineas[k].replace(/\$.*$/, ''));
        if (v != null && !esBasura(nombre) && !/capital|cupo|pago/i.test(nombre)) {
          r.compras.push({ nombre, valor: v, cuotas_total: null, cuotas_pagadas: null, falta: pendiente });
          break;
        }
      }
    });
  }
  return r;
}

// Junta lo leído de varias capturas (ej: la lista + el detalle de cada compra).
export function juntarCapturas(lista) {
  const r = { entidad: null, compras: [], cuota: null, proximo_pago: null, pago_total: null };
  const clave = (n) => sinTildes(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  // Primero las compras con nombre; las capturas sin nombre se unen después por el valor.
  const compras = lista.flatMap((x) => x.compras).sort((a, b) => !!b.nombre - !!a.nombre);
  for (const x of lista) {
    r.entidad ||= x.entidad;
    r.cuota ||= x.cuota;
    r.pago_total ||= x.pago_total;
    if (x.proximo_pago && (!r.proximo_pago || x.proximo_pago < r.proximo_pago)) r.proximo_pago = x.proximo_pago;
  }
  for (const c of compras) {
    const igual = c.nombre
      ? r.compras.find((y) => clave(y.nombre) && (clave(y.nombre).includes(clave(c.nombre)) || clave(c.nombre).includes(clave(y.nombre))))
      : r.compras.find((y) => y.valor && y.valor === c.valor); // captura sin nombre (bajada): se une por el valor
    if (!igual) { r.compras.push({ ...c }); continue; }
    for (const k of Object.keys(c)) if (igual[k] == null || igual[k] === '') igual[k] = c[k];
    if ((c.nombre || '').length > (igual.nombre || '').length) igual.nombre = c.nombre;
  }
  return r;
}
