/**
 * Servidor de la web de Sara Sío.
 * Sin dependencias externas: solo módulos de Node.
 *
 *  /                 -> web pública (PUBLIC_DIR)
 *  /admin/           -> panel de edición
 *  /data/<n>.json    -> contenido (DATA_DIR)
 *  /media/<archivo>  -> multimedia subida desde el panel (MEDIA_DIR)
 *  /api/...          -> sesión, guardar contenido, subir archivos
 */
const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { validate, ValidationError, collections } = require('./schema');

const ROOT = path.resolve(__dirname, '..');
const cfg = {
  port: Number(process.env.PORT) || 8080,
  publicDir: path.resolve(process.env.PUBLIC_DIR || path.join(ROOT, 'public')),
  dataDir: path.resolve(process.env.DATA_DIR || path.join(ROOT, 'storage', 'data')),
  mediaDir: path.resolve(process.env.MEDIA_DIR || path.join(ROOT, 'storage', 'media')),
  defaultsDir: path.resolve(process.env.DEFAULTS_DIR || path.join(ROOT, 'data')),
  adminUser: process.env.ADMIN_USER || 'sara',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  resetPassword: process.env.RESET_ADMIN_PASSWORD === 'true',
  trustProxy: process.env.TRUST_PROXY !== 'false',
  maxUpload: (Number(process.env.MAX_UPLOAD_MB) || 25) * 1024 * 1024,
  sessionHours: 8,
  backupsKept: 30,
};
const AUTH_FILE = path.join(cfg.dataDir, '.auth.json');
const BACKUP_DIR = path.join(cfg.dataDir, 'backups');

/* ------------------------------------------------------------------ */
/* Arranque: carpetas, contenido inicial y credenciales                */
/* ------------------------------------------------------------------ */
function init() {
  for (const d of [cfg.dataDir, cfg.mediaDir, BACKUP_DIR]) fs.mkdirSync(d, { recursive: true });

  for (const name of collections) {
    const target = path.join(cfg.dataDir, `${name}.json`);
    const seed = path.join(cfg.defaultsDir, `${name}.json`);
    if (!fs.existsSync(target) && fs.existsSync(seed)) {
      fs.copyFileSync(seed, target);
      console.log(`[init] contenido inicial copiado: ${name}.json`);
    }
  }

  if ((!fs.existsSync(AUTH_FILE) || cfg.resetPassword) && cfg.adminPassword) {
    if (cfg.adminPassword.length < 8) {
      console.warn('[auth] ADMIN_PASSWORD debe tener al menos 8 caracteres; panel desactivado.');
    } else {
      writeAuth(cfg.adminUser, cfg.adminPassword);
      console.log(`[auth] usuario del panel configurado: ${cfg.adminUser}`);
    }
  }
  if (!fs.existsSync(AUTH_FILE)) {
    console.warn('[auth] Sin credenciales: define ADMIN_PASSWORD para activar el panel /admin.');
  }
}

/* ------------------------------------------------------------------ */
/* Contraseñas (scrypt) y sesiones                                     */
/* ------------------------------------------------------------------ */
function hashPassword(pw, salt = crypto.randomBytes(16)) {
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}
function writeAuth(user, pw) {
  fs.writeFileSync(AUTH_FILE, JSON.stringify({ user, hash: hashPassword(pw) }, null, 2), { mode: 0o600 });
}
function readAuth() {
  try { return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8')); } catch { return null; }
}

const sessions = new Map(); // token -> { user, csrf, expires }
const SESSION_MS = cfg.sessionHours * 3600 * 1000;

function createSession(user) {
  const token = crypto.randomBytes(32).toString('hex');
  const s = { user, csrf: crypto.randomBytes(24).toString('hex'), expires: Date.now() + SESSION_MS };
  sessions.set(token, s);
  return { token, ...s };
}
function getSession(req) {
  const token = parseCookies(req).sid;
  const s = token && sessions.get(token);
  if (!s) return null;
  if (s.expires < Date.now()) { sessions.delete(token); return null; }
  s.expires = Date.now() + SESSION_MS; // caducidad deslizante
  return { token, ...s };
}
setInterval(() => {
  const now = Date.now();
  for (const [t, s] of sessions) if (s.expires < now) sessions.delete(t);
  for (const [ip, a] of attempts) if (a.until < now && a.last + 3600e3 < now) attempts.delete(ip);
}, 10 * 60 * 1000).unref();

/* Limitar intentos de login: 5 fallos -> 15 minutos bloqueado */
const attempts = new Map(); // ip -> { count, until, last }
const clientIp = (req) =>
  (cfg.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress;

/* ------------------------------------------------------------------ */
/* Utilidades HTTP                                                     */
/* ------------------------------------------------------------------ */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.pdf': 'application/pdf',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
const isHttps = (req) => req.socket.encrypted || (cfg.trustProxy && req.headers['x-forwarded-proto'] === 'https');

function setSessionCookie(req, res, token, maxAge) {
  res.setHeader('Set-Cookie',
    `sid=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) ? '; Secure' : ''}`);
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, headers);
  res.end(body);
}
function json(res, status, data) {
  send(res, status, JSON.stringify(data), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > limit) return reject(Object.assign(new Error('too large'), { status: 413 }));
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req, limit = 2 * 1024 * 1024) {
  const buf = await readBody(req, limit);
  try { return JSON.parse(buf.toString('utf8') || '{}'); }
  catch { throw Object.assign(new Error('JSON no válido'), { status: 400 }); }
}

/** Resuelve una ruta dentro de `base` sin permitir salir de ella. */
function safeJoin(base, urlPath) {
  let rel;
  try { rel = decodeURIComponent(urlPath); } catch { return null; }
  if (rel.includes('\0')) return null;
  const full = path.resolve(base, '.' + path.posix.normalize('/' + rel));
  return full === base || full.startsWith(base + path.sep) ? full : null;
}

/**
 * Añade ?v=<versión> a los CSS y JS propios que enlaza una página, para que
 * al actualizar la web cambie su URL y ninguna caché (navegador, Cloudflare...)
 * siga sirviendo la copia antigua.
 */
async function versionAssets(html, file) {
  const dir = path.dirname(file);
  const refs = [...new Set([...html.matchAll(/\b(?:href|src)="([^":?#]+\.(?:css|js))"/g)].map((m) => m[1]))];
  const versions = new Map();
  await Promise.all(refs.map(async (ref) => {
    const target = ref.startsWith('/') ? safeJoin(cfg.publicDir, ref) : path.resolve(dir, ref);
    if (!target || !(target === cfg.publicDir || target.startsWith(cfg.publicDir + path.sep))) return;
    try {
      const st = await fsp.stat(target);
      versions.set(ref, crypto.createHash('sha1').update(`${st.size}-${st.mtimeMs}`).digest('hex').slice(0, 10));
    } catch { /* el archivo no existe: se deja el enlace tal cual */ }
  }));
  return html.replace(/\b(href|src)="([^":?#]+\.(?:css|js))"/g, (m, attr, ref) =>
    (versions.has(ref) ? `${attr}="${ref}?v=${versions.get(ref)}"` : m));
}

async function serveFile(req, res, file, cache) {
  let stat;
  try { stat = await fsp.stat(file); } catch { return false; }
  if (stat.isDirectory()) return serveFile(req, res, path.join(file, 'index.html'), cache);
  const name = path.basename(file);
  if (name.startsWith('.')) return false;
  if (path.extname(file).toLowerCase() === '.html') {
    const body = Buffer.from(await versionAssets(await fsp.readFile(file, 'utf8'), file));
    const etag = `"${crypto.createHash('sha1').update(body).digest('hex').slice(0, 16)}"`;
    const headers = { 'Content-Type': TYPES['.html'], 'Cache-Control': cache, ETag: etag };
    if (req.headers['if-none-match'] === etag) { send(res, 304, null, headers); return true; }
    res.writeHead(200, { ...headers, 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  }
  const etag = `"${stat.size.toString(16)}-${stat.mtimeMs.toString(16)}"`;
  const headers = {
    'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': cache, ETag: etag, 'Last-Modified': stat.mtime.toUTCString(),
  };
  if (req.headers['if-none-match'] === etag) { send(res, 304, null, headers); return true; }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') { res.end(); return true; }
  fs.createReadStream(file).pipe(res);
  return true;
}

/* ------------------------------------------------------------------ */
/* Escritura segura de contenido (con copia de seguridad)              */
/* ------------------------------------------------------------------ */
const writeQueue = new Map(); // serializa escrituras por colección

async function saveCollection(name, data) {
  const prev = writeQueue.get(name) || Promise.resolve();
  const job = prev.catch(() => {}).then(async () => {
    const file = path.join(cfg.dataDir, `${name}.json`);
    if (fs.existsSync(file)) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      await fsp.copyFile(file, path.join(BACKUP_DIR, `${name}-${stamp}.json`));
      const old = (await fsp.readdir(BACKUP_DIR)).filter((f) => f.startsWith(`${name}-`)).sort();
      for (const f of old.slice(0, Math.max(0, old.length - cfg.backupsKept))) await fsp.unlink(path.join(BACKUP_DIR, f));
    }
    const tmp = `${file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(data, null, 2) + '\n');
    await fsp.rename(tmp, file);
  });
  writeQueue.set(name, job);
  return job;
}

/* Detección del tipo real del archivo por su cabecera (no por la extensión) */
function sniff(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', kind: 'image' };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', kind: 'image' };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', kind: 'image' };
  if (buf.toString('ascii', 0, 5) === '%PDF-') return { ext: 'pdf', kind: 'pdf' };
  return null;
}
const slug = (s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */
async function handleApi(req, res, pathname) {
  const route = `${req.method} ${pathname}`;
  const session = getSession(req);

  // Protección CSRF: el origen debe coincidir y las escrituras llevan token
  const origin = req.headers.origin;
  if (req.method !== 'GET' && origin) {
    let host;
    try { host = new URL(origin).host; } catch { host = ''; }
    if (host !== req.headers.host) return json(res, 403, { error: 'Origen no permitido' });
  }

  if (route === 'GET /api/session') {
    return json(res, 200, {
      authenticated: !!session, user: session?.user || null, csrf: session?.csrf || null,
      configured: fs.existsSync(AUTH_FILE),
    });
  }

  if (route === 'POST /api/login') {
    const ip = clientIp(req);
    const a = attempts.get(ip) || { count: 0, until: 0, last: 0 };
    if (a.until > Date.now()) {
      return json(res, 429, { error: 'Demasiados intentos. Prueba de nuevo en unos minutos.' });
    }
    const { username, password } = await readJson(req, 10 * 1024);
    const auth = readAuth();
    const ok = auth && typeof username === 'string' && typeof password === 'string'
      && username.trim().toLowerCase() === String(auth.user).toLowerCase()
      && verifyPassword(password, auth.hash);
    if (!ok) {
      a.count += 1; a.last = Date.now();
      if (a.count >= 5) { a.until = Date.now() + 15 * 60 * 1000; a.count = 0; }
      attempts.set(ip, a);
      await new Promise((r) => setTimeout(r, 600));
      return json(res, 401, { error: auth ? 'Usuario o contraseña incorrectos.' : 'El panel no está configurado.' });
    }
    attempts.delete(ip);
    const s = createSession(auth.user);
    setSessionCookie(req, res, s.token, cfg.sessionHours * 3600);
    return json(res, 200, { authenticated: true, user: s.user, csrf: s.csrf });
  }

  // A partir de aquí todo requiere sesión y token CSRF
  if (!session) return json(res, 401, { error: 'Sesión caducada. Vuelve a entrar.' });
  if (req.method !== 'GET' && req.headers['x-csrf-token'] !== session.csrf) {
    return json(res, 403, { error: 'Token de seguridad no válido. Recarga la página.' });
  }

  if (route === 'POST /api/logout') {
    sessions.delete(session.token);
    setSessionCookie(req, res, '', 0);
    return json(res, 200, { ok: true });
  }

  const content = pathname.match(/^\/api\/content\/([a-z]+)$/);
  if (content && req.method === 'PUT') {
    const name = content[1];
    if (!collections.includes(name)) return json(res, 404, { error: 'Colección desconocida' });
    const body = await readJson(req);
    const clean = validate(name, body);
    await saveCollection(name, clean);
    return json(res, 200, { ok: true, data: clean });
  }

  if (route === 'POST /api/upload') {
    const buf = await readBody(req, cfg.maxUpload);
    const type = sniff(buf);
    if (!type) return json(res, 415, { error: 'Formato no admitido. Usa JPG, PNG, WebP o PDF.' });
    let original = String(req.headers['x-filename'] || '');
    try { original = decodeURIComponent(original); } catch { /* nombre raro: se ignora */ }
    const base = slug(original) || type.kind;
    const name = `${base}-${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}.${type.ext}`;
    await fsp.writeFile(path.join(cfg.mediaDir, name), buf, { flag: 'wx' });
    return json(res, 201, { path: `/media/${name}`, kind: type.kind, size: buf.length });
  }

  if (route === 'POST /api/password') {
    const { current, next } = await readJson(req, 10 * 1024);
    const auth = readAuth();
    if (!auth || typeof current !== 'string' || !verifyPassword(current, auth.hash)) {
      return json(res, 400, { error: 'La contraseña actual no es correcta.' });
    }
    if (typeof next !== 'string' || next.length < 8 || next.length > 200) {
      return json(res, 400, { error: 'La nueva contraseña debe tener al menos 8 caracteres.' });
    }
    writeAuth(auth.user, next);
    // Cierra el resto de sesiones abiertas
    for (const [t, s] of sessions) if (t !== session.token && s.user === auth.user) sessions.delete(t);
    return json(res, 200, { ok: true });
  }

  return json(res, 404, { error: 'No encontrado' });
}

/* ------------------------------------------------------------------ */
/* Servidor                                                            */
/* ------------------------------------------------------------------ */
const ADMIN_CSP = [
  "default-src 'self'", "img-src 'self' data: blob: https://i.ytimg.com", "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "script-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
].join('; ');

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');

  let pathname, search;
  try { ({ pathname, search } = new URL(req.url, 'http://x')); } catch { return send(res, 400, 'Bad request'); }

  try {
    if (pathname.startsWith('/api/')) return await handleApi(req, res, pathname);

    if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, 'Method not allowed');

    const data = pathname.match(/^\/data\/([a-z]+)\.json$/);
    if (data && collections.includes(data[1])) {
      if (await serveFile(req, res, path.join(cfg.dataDir, `${data[1]}.json`), 'no-cache')) return;
      return send(res, 404, 'Not found');
    }

    if (pathname.startsWith('/media/')) {
      const file = safeJoin(cfg.mediaDir, pathname.slice('/media'.length));
      // Los nombres son únicos, así que pueden cachearse mucho tiempo
      if (file && await serveFile(req, res, file, 'public, max-age=2592000, immutable')) return;
      return send(res, 404, 'Not found');
    }

    if (pathname === '/admin') return send(res, 301, null, { Location: '/admin/' });
    const isAdmin = pathname.startsWith('/admin/');
    if (isAdmin) res.setHeader('Content-Security-Policy', ADMIN_CSP);

    const file = safeJoin(cfg.publicDir, pathname);
    // Páginas: siempre se revalidan. CSS/JS con ?v= (versión puesta por
    // versionAssets): la URL cambia con el archivo, así que pueden cachearse mucho.
    // El panel no se guarda en cachés compartidas.
    const isPage = /\.(html)$|\/$/.test(pathname);
    const versioned = /^\?v=[0-9a-f]{10}$/.test(search);
    const cache = isAdmin
      ? (isPage ? 'no-store' : versioned ? 'private, max-age=31536000, immutable' : 'private, no-cache')
      : (isPage ? 'no-cache' : versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=3600');
    if (file && await serveFile(req, res, file, cache)) return;

    send(res, 404, '<!DOCTYPE html><meta charset="utf-8"><title>Not found</title><p style="font-family:serif;text-align:center;margin-top:20vh">Page not found · <a href="/">Sara Sío</a></p>',
      { 'Content-Type': TYPES['.html'] });
  } catch (err) {
    if (err instanceof ValidationError) return json(res, 400, { error: err.message });
    if (err.status) return json(res, err.status, { error: err.status === 413 ? 'Archivo demasiado grande.' : err.message });
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: 'Error interno del servidor' });
  }
});

init();
server.listen(cfg.port, () => {
  console.log(`Sara Sío web escuchando en http://localhost:${cfg.port}`);
  console.log(`  datos: ${cfg.dataDir}\n  multimedia: ${cfg.mediaDir}`);
});

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
