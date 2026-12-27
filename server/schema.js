/**
 * Validación y saneado de las colecciones de contenido.
 * Todo lo que llega del panel pasa por aquí antes de escribirse en disco:
 * se descartan claves desconocidas, se recortan longitudes y se comprueban
 * formatos (fechas, URLs, rutas de medios, IDs de YouTube...).
 */
const crypto = require('node:crypto');

class ValidationError extends Error {}

const fail = (path, msg) => { throw new ValidationError(`${path}: ${msg}`); };

const str = (max = 300) => (v, path) => {
  if (v == null) return '';
  if (typeof v !== 'string') fail(path, 'debe ser texto');
  const s = v.replace(/\r\n/g, '\n').trim();
  if (s.length > max) fail(path, `máximo ${max} caracteres`);
  return s;
};

const date = () => (v, path) => {
  const s = str(10)(v, path);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) fail(path, 'fecha no válida (AAAA-MM-DD)');
  return s;
};

const time = () => (v, path) => {
  const s = str(5)(v, path);
  if (s && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) fail(path, 'hora no válida (HH:MM)');
  return s;
};

/** URL externa: solo http(s) o mailto. Vacía permitida. */
const url = () => (v, path) => {
  const s = str(500)(v, path);
  if (!s) return s;
  let u;
  try { u = new URL(s); } catch { fail(path, 'URL no válida'); }
  if (!['http:', 'https:', 'mailto:'].includes(u.protocol)) fail(path, 'solo se permiten enlaces http(s)');
  return s;
};

const email = () => (v, path) => {
  const s = str(200)(v, path);
  if (s && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(s)) fail(path, 'email no válido');
  return s;
};

/** Sí/no; si falta, no. */
const bool = () => (v, path) => {
  if (v == null) return false;
  if (typeof v !== 'boolean') fail(path, 'debe ser verdadero o falso');
  return v;
};

/** Ruta a un archivo propio: /media/... (subido) o assets/... (incluido en la web). */
const media = () => (v, path) => {
  const s = str(300)(v, path);
  if (s && !/^(\/media\/[A-Za-z0-9._-]+|assets\/[A-Za-z0-9._\/-]+)$/.test(s)) fail(path, 'ruta de archivo no válida');
  if (s.includes('..')) fail(path, 'ruta de archivo no válida');
  return s;
};

const youtube = () => (v, path) => {
  const s = str(20)(v, path);
  if (s && !/^[A-Za-z0-9_-]{6,20}$/.test(s)) fail(path, 'ID de YouTube no válido');
  return s;
};

const oneOf = (values) => (v, path) => {
  const s = str(50)(v, path);
  if (!values.includes(s)) fail(path, `debe ser uno de: ${values.join(', ')}`);
  return s;
};

/** Número acotado; vacío = valor por defecto. */
const num = (min, max, def) => (v, path) => {
  if (v == null || v === '') return def;
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n)) fail(path, 'debe ser un número');
  return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
};

/** Número entero acotado; vacío = valor por defecto. */
const int = (min, max, def) => (v, path) => Math.round(num(min, max, def)(v, path));

/**
 * Encuadre de una foto: punto de interés (x, y en %) y zoom (1 = sin zoom).
 * Los valores de primer nivel son los de ordenador; `tablet` y `mobile`, si
 * existen, son el encuadre propio de esas pantallas (si faltan, se usa el de
 * ordenador).
 */
const frameOf = (x, y) => obj({ x: num(0, 100, x), y: num(0, 100, y), zoom: num(1, 3, 1) });
const optFrame = (x, y) => (v, path) => (v == null ? null : frameOf(x, y)(v, path));
const frame = (x = 50, y = 50) => (v, path) => {
  const out = frameOf(x, y)(v, path);
  out.tablet = optFrame(x, y)(v && v.tablet, `${path}.tablet`);
  out.mobile = optFrame(x, y)(v && v.mobile, `${path}.mobile`);
  return out;
};

/** Texto con valor por defecto si el campo no existe (vacío sí se respeta). */
const strDef = (max, def) => (v, path) => (v === undefined ? def : str(max)(v, path));

/** Opción de una lista, con valor por defecto si falta. */
const choice = (values, def) => (v, path) => (v == null || v === '' ? def : oneOf(values)(v, path));

/** Posición de un bloque en pantalla, en % (0 = izquierda/arriba, 100 = derecha/abajo). */
const point = (x, y) => obj({ x: num(0, 100, x), y: num(0, 100, y) });

const id = () => (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : crypto.randomUUID().slice(0, 8));

const obj = (shape) => (v, path) => {
  if (v == null) v = {};
  if (typeof v !== 'object' || Array.isArray(v)) fail(path, 'debe ser un objeto');
  const out = {};
  for (const [k, check] of Object.entries(shape)) out[k] = check(v[k], `${path}.${k}`);
  return out;
};

const list = (item, max = 500) => (v, path) => {
  if (v == null) return [];
  if (!Array.isArray(v)) fail(path, 'debe ser una lista');
  if (v.length > max) fail(path, `máximo ${max} elementos`);
  return v.map((x, i) => item(x, `${path}[${i}]`));
};

/** Encabezado de una sección: texto pequeño, título (vacíos = no se muestran) y tamaños. */
const heading = (eyebrow, title) => obj({
  eyebrow: strDef(120, eyebrow),
  ...(title === undefined ? {} : { title: strDef(200, title) }),
  eyebrowSize: num(0.5, 2.5, 1),
  titleSize: num(0.5, 2.5, 1),
});

const schemas = {
  profile: obj({
    heroName: strDef(80, 'Sara Sío'),
    heroVoice: strDef(80, 'Soprano'),
    tagline: str(300),
    heroLayout: obj({
      align: choice(['left', 'center', 'right'], 'left'),
      desktop: point(0, 100),
      mobile: point(0, 100),
      nameSize: num(0.5, 1.6, 1),
      voiceSize: num(0.5, 2, 1),
      taglineSize: num(0.5, 1.6, 1),
    }),
    bioTitle: str(200),
    sections: obj({
      biography: heading('Biography'), // su título es bioTitle
      gallery: heading('Gallery', 'Photographs'),
      videos: heading('Videos', 'Watch & listen'),
      calendar: heading('Calendar', 'Upcoming performances'),
      contact: heading('Contact', 'Get in touch'),
      calendarPage: heading('Calendar', 'Concerts & productions'),
    }),
    // Espacio arriba y abajo de cada sección, en px
    sectionSpacing: obj({ mobile: int(0, 240, 28), desktop: int(0, 240, 68) }),
    galleryLimit: int(0, 500, 8), // fotos visibles antes de «View more» (0 = todas)
    hero: media(),
    heroFrame: frame(50, 25),
    portrait: media(),
    portraitFrame: frame(),
    bio: list(str(3000), 30),
    repertoire: list(obj({ role: str(120), work: str(160), composer: str(120) }), 200),
    contact: obj({
      email: email(),
      location: str(120),
      management: obj({ name: str(160), agent: str(160), email: email(), phone: str(40) }),
      pressKit: media(),
    }),
    socials: list(obj({ name: str(60), url: url() }), 20),
    credits: list(obj({ type: str(60), name: str(160), note: str(200) }), 50),
  }),

  concerts: list(obj({
    id: id(),
    date: date(),
    time: time(),
    title: str(200),
    composer: str(200),
    role: str(160),
    venue: str(200),
    city: str(120),
    details: str(600),
    free: bool(), // entrada gratuita: muestra «Free»
    unlimited: bool(), // sin límite de aforo: muestra «Unlimited capacity»
    tickets: url(),
  }), 1000),

  videos: list(obj({
    id: id(),
    youtubeId: youtube(),
    title: str(200),
    subtitle: str(200),
    credit: str(160),
  }), 200),

  gallery: list(obj({
    id: id(),
    src: media(),
    frame: frame(),
    caption: str(200),
    credit: str(160),
    orientation: oneOf(['portrait', 'landscape']),
  }), 500),
};

/** Normaliza una colección; lanza ValidationError si algo no es válido. */
function validate(name, value) {
  const schema = schemas[name];
  if (!schema) throw new ValidationError(`colección desconocida: ${name}`);
  const clean = schema(value, name);
  if (name === 'concerts') clean.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return clean;
}

module.exports = { validate, ValidationError, collections: Object.keys(schemas) };
