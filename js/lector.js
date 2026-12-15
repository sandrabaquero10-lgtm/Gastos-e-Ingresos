// ─────────────────────────────────────────────────────────────
//  LECTOR DE MENSAJES DE BANCOLOMBIA
//  Convierte el texto de un SMS en un movimiento:
//  tipo (gasto/ingreso), monto, comercio o persona, fecha y hora.
//  Si no lo entiende, lo marca como "revisar" (nunca se pierde).
// ─────────────────────────────────────────────────────────────

// Convierte "$3.900,00", "$15,500", "35,000.00" o "$735,000" en un número.
export function leerMonto(texto) {
  if (texto == null) return null;
  const s = String(texto).replace(/[$\s]/g, '');
  if (!/\d/.test(s)) return null;
  const ultPunto = s.lastIndexOf('.');
  const ultComa = s.lastIndexOf(',');
  let decimal = null;
  if (ultPunto >= 0 && ultComa >= 0) {
    decimal = ultPunto > ultComa ? '.' : ',';
  } else {
    const sep = ultPunto >= 0 ? '.' : ultComa >= 0 ? ',' : null;
    if (sep) {
      const veces = s.split(sep).length - 1;
      const despues = s.length - s.lastIndexOf(sep) - 1;
      // Un solo separador seguido de 2 dígitos = centavos ("12,50").
      // Si no, es separador de miles ("15,500" o "3.900").
      if (veces === 1 && despues === 2) decimal = sep;
    }
  }
  let entero = s;
  let centavos = '';
  if (decimal) {
    const i = s.lastIndexOf(decimal);
    entero = s.slice(0, i);
    centavos = s.slice(i + 1);
  }
  entero = entero.replace(/[.,]/g, '');
  const n = Number(entero + (centavos ? '.' + centavos : ''));
  return Number.isFinite(n) ? n : null;
}

// Fecha "08/12/2026 a las 01:31" o "01/12/26 17:16" → ISO con hora de Colombia.
const RE_FECHA = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s*,?\s*a\s+las)?\s+(\d{1,2}):(\d{2})/i;
export function leerFecha(texto) {
  const m = RE_FECHA.exec(texto || '');
  if (!m) return null;
  let [, d, mes, a, h, min] = m;
  if (a.length === 2) a = '20' + a;
  const dos = (x) => String(x).padStart(2, '0');
  if (+mes < 1 || +mes > 12 || +d < 1 || +d > 31 || +h > 23 || +min > 59) return null;
  return `${a}-${dos(mes)}-${dos(d)}T${dos(h)}:${min}:00-05:00`;
}

const MONTO = String.raw`(?<monto>\$?\s?[\d.,]*\d)`;
const QUIEN = String.raw`(?<quien>.+?)`;
const FIN = String.raw`(?:,|\s+el\s+\d)`; // donde termina el nombre

function patron(s) {
  return new RegExp(s.replace('{M}', MONTO).replace('{Q}', QUIEN), 'i');
}

// Cada tipo de mensaje que conocemos. "pregunta" = la bandeja te pregunta "¿De qué fue?".
const FORMATOS = [
  { subtipo: 'compra', tipo: 'gasto',
    re: patron(String.raw`compraste\s+{M}\s+en\s+{Q}\s+con\s+tu`) },
  { subtipo: 'transferencia', tipo: 'gasto', pregunta: true,
    re: patron(String.raw`transferiste\s+{M}\s+a\s+la\s+llave\s+\S+\s+desde\s+tu\s+cuenta\s+\S+\s+a\s+{Q}\s+el\s+\d`) },
  { subtipo: 'transferencia', tipo: 'gasto', pregunta: true,
    re: patron(String.raw`transferiste\s+{M}\s+desde\s+tu\s+cuenta\s+\S+\s+a\s+la\s+cuenta\s+{Q}\s+el\s+\d`),
    nombre: (q) => 'Cuenta ' + q },
  { subtipo: 'transferencia', tipo: 'gasto', pregunta: true,
    re: patron(String.raw`transferiste\s+{M}\s+.*?\s+a\s+{Q}\s+el\s+\d`) },
  { subtipo: 'recarga', tipo: 'gasto',
    re: patron(String.raw`recargaste\s+{M}\s+a\s+{Q}\s+desde`),
    nombre: () => 'Recarga celular' },
  { subtipo: 'pago', tipo: 'gasto',
    re: patron(String.raw`pagaste\s+{M}\s+a\s+{Q}\s+desde\s+tu`) },
  { subtipo: 'retiro', tipo: 'gasto', pregunta: true,
    re: patron(String.raw`retiraste\s+{M}\s+en\s+(?:nuestro\s+)?(?:corresponsal\s+|cajero\s+)?{Q}${FIN}`),
    nombre: (q) => 'Retiro · ' + q },
  { subtipo: 'transferencia', tipo: 'ingreso',
    re: patron(String.raw`recibiste\s+una\s+transferencia\s+de\s+{Q}\s+por\s+{M}`) },
  { subtipo: 'consignacion', tipo: 'ingreso',
    re: patron(String.raw`recibiste\s+una\s+consignaci[oó]n\s+por\s+{M}\s+desde\s+(?:el\s+)?(?:corresponsal\s+)?{Q}${FIN}`),
    nombre: (q) => 'Consignación · ' + q },
];

// Palabras que indican el tipo, para mensajes nuevos que no reconocemos del todo.
const PISTAS_INGRESO = /\b(recibiste|te\s+consignaron|abono|te\s+transfirieron|reembolso)\b/i;
const PISTAS_GASTO = /\b(compraste|pagaste|transferiste|retiraste|recargaste|debito|débito|cobro)\b/i;

function limpiarNombre(s) {
  return s.replace(/\s+/g, ' ').replace(/[.,;]+$/, '').trim();
}

// Bolsillos de Bancolombia (ahorros): la plata solo cambia de lugar, no es gasto ni ingreso.
// "…a tu bolsillo Viaje…" = metiste plata al ahorro (sale de la cuenta);
// "…desde tu bolsillo Viaje…" = sacaste plata del ahorro (entra a la cuenta).
function leerBolsillo(texto, fecha) {
  if (!/bolsillo/i.test(texto)) return null;
  const mMonto = /\$\s?([\d.,]*\d)/.exec(texto);
  const monto = mMonto ? leerMonto(mMonto[1]) : null;
  if (!monto) return null;
  const hacia = /\b(a|al|hacia)\s+(tu\s+|el\s+|su\s+)?bolsillo/i.test(texto);
  const desde = /\b(desde|de|del)\s+(tu\s+|el\s+|su\s+)?bolsillo/i.test(texto);
  const n = /bolsillo\s+(?!(?:el|de|a|en|por|con|desde)\b)([^\d$,.*]+?)(?=\s+(?:el|desde|a|al|en|por|con|hacia)\s|[,.*]|$)/i.exec(texto);
  return {
    estado: 'por_clasificar', tipo: desde && !hacia ? 'ingreso' : 'gasto', subtipo: 'bolsillo', monto,
    contraparte: 'Bolsillo' + (n ? ' ' + limpiarNombre(n[1]) : ''), fecha, pregunta: false,
  };
}

export function leerMensaje(textoOriginal) {
  const texto = String(textoOriginal || '').replace(/\s+/g, ' ').trim();

  // Solo nos interesan los mensajes de Bancolombia (ej: los de Claro se ignoran).
  if (!/bancolombia/i.test(texto)) return { estado: 'ignorado' };

  const fecha = leerFecha(texto);

  const bolsillo = leerBolsillo(texto, fecha);
  if (bolsillo) return bolsillo;

  for (const f of FORMATOS) {
    const m = f.re.exec(texto);
    if (!m) continue;
    const monto = leerMonto(m.groups.monto);
    const quien = limpiarNombre(m.groups.quien || '');
    if (!monto || !quien) continue;
    return {
      estado: 'por_clasificar',
      tipo: f.tipo,
      subtipo: f.subtipo,
      monto,
      contraparte: f.nombre ? f.nombre(quien) : quien,
      fecha,
      pregunta: !!f.pregunta,
    };
  }

  // No lo reconocimos completo: guardamos lo que se pueda y lo dejamos "por revisar".
  const tipo = PISTAS_INGRESO.test(texto) ? 'ingreso' : PISTAS_GASTO.test(texto) ? 'gasto' : null;
  const mMonto = /\$\s?([\d.,]*\d)/.exec(texto);
  return {
    estado: 'revisar',
    tipo,
    subtipo: null,
    monto: mMonto ? leerMonto(mMonto[1]) : null,
    contraparte: null,
    fecha,
    pregunta: true,
  };
}

// ── Aprendizaje: "clave" de un comercio o persona para recordarlo ──
export function normalizarClave(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Busca una sugerencia: primero coincidencia exacta; si no, una palabra clave contenida.
export function sugerir(contraparte, reglas) {
  const clave = normalizarClave(contraparte);
  if (!clave || !reglas?.length) return null;
  const exacta = reglas.find((r) => r.clave === clave);
  if (exacta) return exacta;
  const palabras = ` ${clave} `;
  let mejor = null;
  for (const r of reglas) {
    if (r.clave && palabras.includes(` ${r.clave} `) && (!mejor || r.clave.length > mejor.clave.length)) {
      mejor = r;
    }
  }
  return mejor;
}
