/* Panel de edición de la web de Sara Sío.
 * Carga los JSON de /data, los edita en memoria y los guarda con la API.
 * Sin dependencias: formularios generados a partir de la definición TABS. */
(() => {
  'use strict';

  /* ------------------------------------------------------------ */
  /* Utilidades                                                    */
  /* ------------------------------------------------------------ */
  const $ = (s, r = document) => r.querySelector(s);
  let uid = 0;
  const nextId = () => `f${++uid}`;

  /** Crea un elemento: h('div', {class: 'x', onclick: fn}, hijo1, 'texto'...) */
  function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
    return el;
  }

  const clone = (x) => JSON.parse(JSON.stringify(x));
  const mediaUrl = (p) => (!p ? '' : p.startsWith('/') ? p : `/${p}`);
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const fmtDate = (iso) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return 'Sin fecha';
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  let toastTimer;
  function toast(msg, isError = false) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = `toast is-on${isError ? ' toast--error' : ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.className = 'toast'), isError ? 6000 : 3000);
  }

  /* ------------------------------------------------------------ */
  /* API                                                           */
  /* ------------------------------------------------------------ */
  const api = {
    csrf: null,
    async call(method, url, { json, body, headers = {} } = {}) {
      const opts = { method, headers: { ...headers }, credentials: 'same-origin', cache: 'no-store' };
      if (this.csrf && method !== 'GET') opts.headers['X-CSRF-Token'] = this.csrf;
      if (json !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(json); }
      else if (body) opts.body = body;
      let res;
      try { res = await fetch(url, opts); } catch { throw new Error('No hay conexión con el servidor.'); }
      let data = {};
      try { data = await res.json(); } catch { /* sin cuerpo JSON */ }
      if (res.status === 401 && url !== '/api/login') sessionLost();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      return data;
    },
  };

  /* ------------------------------------------------------------ */
  /* Imágenes: reducción en el navegador antes de subir            */
  /* ------------------------------------------------------------ */
  async function prepareImage(file, max = 2400) {
    if (!file.type.startsWith('image/')) return { blob: file };
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { return { blob: file }; } // el servidor dirá si el formato no vale
    const { width, height } = bmp;
    const scale = Math.min(1, max / Math.max(width, height));
    const nativeOk = /^image\/(jpeg|png|webp)$/.test(file.type);
    if (scale === 1 && nativeOk && file.size < 3e6) { bmp.close(); return { blob: file, width, height }; }
    const w = Math.round(width * scale), hgt = Math.round(height * scale);
    const canvas = h('canvas', { width: w, height: hgt });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, hgt);
    ctx.drawImage(bmp, 0, 0, w, hgt);
    bmp.close();
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.86));
    return { blob: blob || file, width: w, height: hgt };
  }

  async function upload(file, { image = true } = {}) {
    const prepared = image ? await prepareImage(file) : { blob: file };
    const res = await api.call('POST', '/api/upload', {
      body: prepared.blob,
      headers: { 'Content-Type': prepared.blob.type || 'application/octet-stream', 'X-Filename': encodeURIComponent(file.name) },
    });
    return { ...res, width: prepared.width, height: prepared.height };
  }

  const ytId = (s) => {
    s = String(s || '').trim();
    const m = s.match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{6,20})/);
    if (m) return m[1];
    return /^[A-Za-z0-9_-]{6,20}$/.test(s) ? s : null;
  };

  /* ------------------------------------------------------------ */
  /* Definición de secciones del panel                             */
  /* ------------------------------------------------------------ */
  const TABS = [
    {
      id: 'profile', label: 'Portada y biografía', file: 'profile',
      intro: 'La foto y la frase de la portada, la biografía y el repertorio.',
      fields: [
        { key: 'hero', label: 'Foto de portada', type: 'image', wide: true, help: 'Horizontal, de al menos 2000 px de ancho. Ocupa toda la pantalla al entrar.',
          frame: { key: 'heroFrame', default: { x: 50, y: 25, zoom: 1 }, views: () => [
            { label: 'Ordenador', ratio: 16 / 9 }, { label: 'Móvil', ratio: 9 / 19, sub: ['mobile'] },
          ] } },
        { key: 'heroLayout', label: 'Textos de la portada', type: 'heroText' },
        { key: 'portrait', label: 'Retrato de la biografía', type: 'image', help: 'Vertical (proporción 4:5).',
          frame: { key: 'portraitFrame', default: { x: 50, y: 50, zoom: 1 }, views: () => [
            { label: 'Ordenador y móvil', ratio: 4 / 5 },
          ] } },
        { key: 'bio', label: 'Biografía', type: 'paragraphs', help: 'Los dos primeros párrafos se ven siempre; el resto aparece al pulsar «Read more».' },
        {
          key: 'repertoire', label: 'Repertorio destacado', type: 'list', addLabel: 'Añadir papel',
          newItem: () => ({ role: '', work: '', composer: '' }),
          summary: (r) => [r.role || 'Nuevo papel', [r.work, r.composer].filter(Boolean).join(' · ')],
          fields: [{ type: 'row', fields: [
            { key: 'role', label: 'Papel', type: 'text', placeholder: 'Susanna' },
            { key: 'work', label: 'Obra', type: 'text', placeholder: 'Le nozze di Figaro' },
            { key: 'composer', label: 'Compositor', type: 'text', placeholder: 'W. A. Mozart' },
          ] }],
        },
      ],
    },
    {
      id: 'titles', label: 'Títulos y espacios', file: 'profile',
      intro: 'Los títulos de cada sección de la web: cambia el texto y el tamaño. Para quitar uno, deja su texto vacío. También puedes ajustar el espacio entre secciones.',
      fields: [
        { key: 'sectionSpacing', label: 'Espacio entre secciones', type: 'group', fields: [
          { type: 'row', fields: [
            { key: 'mobile', label: 'Móvil (px)', type: 'number', min: 0, max: 240, default: 28, help: 'De 0 a 240. Original: 28.' },
            { key: 'desktop', label: 'Ordenador (px)', type: 'number', min: 0, max: 240, default: 68, help: 'De 0 a 240. Original: 68. En tablet se usa un valor intermedio.' },
          ] },
          { type: 'note', text: 'Es el margen que se deja encima del título de cada sección y también al final de ella. Menos píxeles = secciones más juntas.' },
        ] },
        { key: 'biography', label: 'Biografía', type: 'heading', titleKey: 'bioTitle', default: { eyebrow: 'Biography' } },
        { key: 'gallery', label: 'Galería', type: 'heading', default: { eyebrow: 'Gallery', title: 'Photographs' } },
        { key: 'videos', label: 'Vídeos', type: 'heading', default: { eyebrow: 'Videos', title: 'Watch & listen' } },
        { key: 'calendar', label: 'Agenda (portada)', type: 'heading', default: { eyebrow: 'Calendar', title: 'Upcoming performances' } },
        { key: 'contact', label: 'Contacto', type: 'heading', default: { eyebrow: 'Contact', title: 'Get in touch' } },
        { key: 'calendarPage', label: 'Página del calendario completo', type: 'heading', default: { eyebrow: 'Calendar', title: 'Concerts & productions' } },
      ],
    },
    {
      id: 'gallery', label: 'Galería', file: 'gallery', root: true,
      intro: 'Sube varias fotos a la vez y ordénalas con las flechas. El crédito del fotógrafo aparece al ampliar la foto.',
      // Ajustes de la sección que se guardan en otro archivo; salen encima de la lista
      settings: { file: 'profile', fields: [
        { key: 'galleryLimit', label: 'Fotos visibles antes de «View more»', type: 'number', min: 0, max: 500, default: 8,
          help: 'Si hay más fotos, el resto aparece al pulsar «View more». Pon 0 para mostrarlas todas siempre.' },
      ] },
      list: {
        addLabel: 'Añadir una foto', bulkUpload: true, addAt: 'start',
        newItem: () => ({ src: '', frame: { x: 50, y: 50, zoom: 1 }, caption: '', credit: '', orientation: 'portrait' }),
        thumb: (g) => g.src,
        summary: (g) => [g.caption || 'Sin pie de foto', g.credit ? `© ${g.credit}` : 'Sin crédito'],
        fields: [
          { key: 'src', label: 'Foto', type: 'image',
            // Proporción de la casilla en la cuadrícula de la web (ver .gallery en css/styles.css)
            frame: { key: 'frame', default: { x: 50, y: 50, zoom: 1 }, views: (g) => (g.orientation === 'landscape'
              ? [{ label: 'Ordenador', ratio: 2.25 }, { label: 'Tablet', ratio: 1.63, sub: ['tablet'] }, { label: 'Móvil', ratio: 3 / 2, sub: ['mobile'] }]
              : [{ label: 'Ordenador', ratio: 0.54 }, { label: 'Tablet y móvil', ratio: 4 / 5, sub: ['tablet', 'mobile'] }]) } },
          { type: 'row', fields: [
            { key: 'caption', label: 'Pie de foto', type: 'text', placeholder: 'On stage' },
            { key: 'credit', label: 'Fotógrafo/a (crédito)', type: 'text' },
          ] },
          { key: 'orientation', label: 'Formato en la cuadrícula', type: 'select', help: 'Al cambiarlo, revisa el encuadre de la foto.', options: [
            { value: 'portrait', label: 'Vertical' }, { value: 'landscape', label: 'Horizontal (ocupa dos columnas)' },
          ] },
        ],
      },
    },
    {
      id: 'videos', label: 'Vídeos', file: 'videos', root: true,
      intro: 'Pega el enlace de YouTube del vídeo: se reconoce automáticamente.',
      list: {
        addLabel: 'Añadir vídeo', addAt: 'start',
        newItem: () => ({ youtubeId: '', title: '', subtitle: '', credit: '' }),
        thumb: (v) => (v.youtubeId ? `https://i.ytimg.com/vi/${v.youtubeId}/mqdefault.jpg` : ''),
        summary: (v) => [v.title || 'Nuevo vídeo', v.subtitle],
        fields: [
          { key: 'youtubeId', label: 'Enlace de YouTube', type: 'youtube' },
          { key: 'title', label: 'Título', type: 'text', placeholder: '“Caro nome” · Rigoletto' },
          { type: 'row', fields: [
            { key: 'subtitle', label: 'Subtítulo', type: 'text', placeholder: 'G. Verdi · Live' },
            { key: 'credit', label: 'Crédito (grabación / productora)', type: 'text' },
          ] },
        ],
      },
    },
    {
      id: 'concerts', label: 'Agenda', file: 'concerts', root: true,
      intro: 'Las actuaciones se ordenan solas por fecha al guardar y pasan a «Past» cuando la fecha ya ha pasado.',
      list: {
        addLabel: 'Añadir actuación', addAt: 'start',
        newItem: () => ({ date: todayIso(), time: '19:30', title: '', composer: '', role: '', venue: '', city: '', details: '', free: false, unlimited: false, tickets: '' }),
        summary: (c) => [`${fmtDate(c.date)} · ${c.title || 'Sin título'}`, [c.venue, c.city].filter(Boolean).join(', ')],
        badge: (c) => (c.date >= todayIso() ? ['Próxima', 'badge badge--next'] : ['Pasada', 'badge']),
        fields: [
          { type: 'row', fields: [
            { key: 'date', label: 'Fecha', type: 'date', required: true },
            { key: 'time', label: 'Hora', type: 'time' },
          ] },
          { key: 'title', label: 'Título (obra o programa)', type: 'text', required: true, placeholder: 'Le nozze di Figaro' },
          { type: 'row', fields: [
            { key: 'composer', label: 'Compositor(es)', type: 'text', placeholder: 'Wolfgang Amadeus Mozart' },
            { key: 'role', label: 'Papel', type: 'text', placeholder: 'Susanna' },
          ] },
          { type: 'row', fields: [
            { key: 'venue', label: 'Teatro / sala', type: 'text' },
            { key: 'city', label: 'Ciudad', type: 'text' },
          ] },
          { key: 'details', label: 'Detalles', type: 'textarea', rows: 2, placeholder: 'Conductor, director, orchestra…' },
          { type: 'row', fields: [
            { key: 'free', label: 'Concierto gratuito', type: 'checkbox', help: 'Muestra «Free» en la agenda. Si hay enlace de entradas, el botón «Tickets» también aparece.' },
            { key: 'unlimited', label: 'Sin límite de aforo', type: 'checkbox', help: 'Muestra «Unlimited capacity» en la agenda.' },
          ] },
          { key: 'tickets', label: 'Enlace de entradas', type: 'url', placeholder: 'https://…' },
        ],
      },
    },
    {
      id: 'contact', label: 'Contacto', file: 'profile',
      intro: 'Datos de contacto, agencia, dossier de prensa y redes sociales.',
      fields: [
        { key: 'contact', type: 'group', label: 'Contacto directo', fields: [
          { type: 'row', fields: [
            { key: 'email', label: 'Email', type: 'email' },
            { key: 'location', label: 'Ciudad / país', type: 'text', placeholder: 'Madrid, Spain' },
          ] },
        ] },
        { key: 'contact', type: 'group', label: 'Agencia (management)', subkey: 'management', fields: [
          { type: 'row', fields: [
            { key: 'name', label: 'Agencia', type: 'text' },
            { key: 'agent', label: 'Agente', type: 'text' },
          ] },
          { type: 'row', fields: [
            { key: 'email', label: 'Email', type: 'email' },
            { key: 'phone', label: 'Teléfono', type: 'text' },
          ] },
        ] },
        { key: 'contact', type: 'group', label: 'Dossier de prensa', fields: [
          { key: 'pressKit', label: 'Archivo PDF', type: 'file', accept: 'application/pdf', help: 'Si no hay archivo, el bloque no aparece en la web.' },
        ] },
        {
          key: 'socials', label: 'Redes sociales', type: 'list', addLabel: 'Añadir red',
          newItem: () => ({ name: '', url: '' }),
          summary: (s) => [s.name || 'Nueva red', s.url],
          fields: [{ type: 'row', fields: [
            { key: 'name', label: 'Nombre', type: 'text', placeholder: 'Instagram', suggestions: ['Instagram', 'YouTube', 'Spotify', 'Facebook', 'TikTok', 'X', 'Apple Music'] },
            { key: 'url', label: 'Enlace', type: 'url', placeholder: 'https://instagram.com/…' },
          ] }],
        },
      ],
    },
    {
      id: 'credits', label: 'Créditos', file: 'profile',
      intro: 'Estos son los créditos que se muestran en el pie de la web (fotografía, vídeo, diseño web…). Solo aparecen los que añadas aquí.',
      fields: [{
        key: 'credits', label: 'Créditos', type: 'list', addLabel: 'Añadir crédito',
        newItem: () => ({ type: 'Photography', name: '', note: '' }),
        summary: (c) => [c.name || 'Sin nombre', c.type],
        fields: [{ type: 'row', fields: [
          { key: 'type', label: 'Tipo (en inglés)', type: 'text', suggestions: ['Photography', 'Video', 'Web design', 'Make-up', 'Styling'] },
          { key: 'name', label: 'Nombre', type: 'text' },
          { key: 'note', label: 'Nota interna (no se publica)', type: 'text', placeholder: 'Portada y retrato' },
        ] }],
      }],
    },
    { id: 'account', label: 'Mi cuenta', intro: 'Cambia tu contraseña de acceso al panel.', custom: renderAccount },
  ];

  /* ------------------------------------------------------------ */
  /* Estado                                                        */
  /* ------------------------------------------------------------ */
  const FILES = ['profile', 'concerts', 'videos', 'gallery'];
  const state = { data: {}, saved: {}, dirty: new Set(), tab: 'profile', loaded: false };

  async function loadAll() {
    await Promise.all(FILES.map(async (f) => {
      const res = await fetch(`/data/${f}.json`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`No se pudo cargar ${f}`);
      state.data[f] = await res.json();
      state.saved[f] = clone(state.data[f]);
    }));
    state.loaded = true;
  }

  function markDirty(file) {
    state.dirty.add(file);
    updateDirtyUi();
  }
  function updateDirtyUi() {
    $('#savebar').hidden = state.dirty.size === 0;
    document.querySelectorAll('.tab').forEach((b) => {
      const t = TABS.find((x) => x.id === b.dataset.tab);
      b.querySelector('.tab__dot').hidden = !(state.dirty.has(t.file) || (t.settings && state.dirty.has(t.settings.file)));
    });
  }

  /* ------------------------------------------------------------ */
  /* Avisos de cambio por objeto (para que un campo reaccione a otro) */
  /* ------------------------------------------------------------ */
  const watchers = new WeakMap();
  function watch(obj, el, fn) {
    if (!watchers.has(obj)) watchers.set(obj, []);
    watchers.get(obj).push({ el, fn });
  }
  function changed(obj) {
    const list = watchers.get(obj);
    if (!list) return;
    const alive = list.filter((w) => w.el.isConnected);
    watchers.set(obj, alive);
    alive.forEach((w) => w.fn());
  }

  /* ------------------------------------------------------------ */
  /* Campos                                                        */
  /* ------------------------------------------------------------ */
  function wrap(f, id, control) {
    return h('div', { class: 'field' },
      f.label && h('label', { for: id }, f.label, f.required ? ' *' : ''),
      control,
      f.help && h('p', { class: 'field__help' }, f.help));
  }

  function renderField(f, obj, notify) {
    if (f.type === 'row') return h('div', { class: 'row' }, f.fields.map((x) => renderField(x, obj, notify)));

    if (f.type === 'group') {
      let target = (obj[f.key] = obj[f.key] || {});
      if (f.subkey) target = (target[f.subkey] = target[f.subkey] || {});
      return h('fieldset', { class: 'group' }, h('legend', {}, f.label), f.fields.map((x) => renderField(x, target, notify)));
    }

    const id = nextId();
    const set = (v) => { obj[f.key] = v; notify(); changed(obj); };

    switch (f.type) {
      case 'text': case 'email': case 'url': case 'date': case 'time': {
        const listId = f.suggestions ? nextId() : null;
        const input = h('input', {
          id, type: f.type, value: obj[f.key] ?? '', placeholder: f.placeholder, required: f.required, list: listId,
          oninput: (e) => set(e.target.value),
        });
        return wrap(f, id, [input, listId && h('datalist', { id: listId }, f.suggestions.map((s) => h('option', { value: s })))]);
      }
      case 'note':
        return h('p', { class: 'field__help field__note' }, f.text);
      case 'number':
        return wrap(f, id, h('input', {
          id, type: 'number', value: obj[f.key] ?? f.default, min: f.min, max: f.max, step: 1, inputmode: 'numeric',
          oninput: (e) => set(e.target.value === '' ? f.default : Number(e.target.value)),
        }));
      case 'checkbox':
        return h('div', { class: 'field' },
          h('label', { class: 'field__check', for: id },
            h('input', { id, type: 'checkbox', checked: obj[f.key] === true, onchange: (e) => set(e.target.checked) }), f.label),
          f.help && h('p', { class: 'field__help' }, f.help));
      case 'textarea':
        return wrap(f, id, h('textarea', { id, rows: f.rows || 4, placeholder: f.placeholder, value: obj[f.key] ?? '', oninput: (e) => set(e.target.value) }));
      case 'select':
        return wrap(f, id, h('select', { id, onchange: (e) => set(e.target.value) },
          f.options.map((o) => h('option', { value: o.value, selected: obj[f.key] === o.value }, o.label))));
      case 'image': case 'file':
        return mediaField(f, obj, notify, id);
      case 'youtube':
        return youtubeField(f, obj, notify, id);
      case 'paragraphs':
        return paragraphsField(f, obj, notify);
      case 'heroText':
        return heroTextField(f, obj, notify);
      case 'heading':
        return headingField(f, obj, notify);
      case 'list':
        obj[f.key] = obj[f.key] || [];
        return h('div', { class: 'field' }, h('span', { class: 'field__label' }, f.label), listField(f, obj[f.key], notify));
      default:
        return h('p', {}, `Campo desconocido: ${f.type}`);
    }
  }

  function mediaField(f, obj, notify, id) {
    const isImage = f.type === 'image';
    const preview = h('div', { class: `media__preview${f.wide ? ' media__preview--wide' : ''}` });
    const pathEl = h('p', { class: 'media__path' });
    const resetFrame = () => { if (f.frame) obj[f.frame.key] = { ...f.frame.default }; };
    const removeBtn = h('button', { type: 'button', class: 'btn btn--small btn--danger', onclick: () => { obj[f.key] = ''; resetFrame(); notify(); paint(); changed(obj); } }, 'Quitar');
    const input = h('input', { id, type: 'file', hidden: true, accept: f.accept || 'image/*', onchange: onFile });
    const box = h('div', { class: 'media' }, preview, h('div', { class: 'media__actions' },
      h('button', { type: 'button', class: 'btn btn--small', onclick: () => input.click() }, isImage ? 'Subir foto' : 'Subir archivo'),
      removeBtn, pathEl, input));
    const framer = isImage && f.frame ? frameEditor(f, obj, notify) : null;

    function paint() {
      const v = obj[f.key];
      preview.hidden = Boolean(framer && v); // el editor de encuadre ya hace de vista previa
      preview.replaceChildren();
      if (!v) preview.append(isImage ? 'Sin foto' : 'Sin archivo');
      else if (isImage) preview.append(h('img', { src: mediaUrl(v), alt: '', onerror: (e) => e.target.replaceWith('Archivo no encontrado') }));
      else preview.append(h('a', { href: mediaUrl(v), target: '_blank', rel: 'noopener' }, 'Ver PDF'));
      pathEl.textContent = v || '';
      removeBtn.hidden = !v;
    }
    async function onFile() {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      box.classList.add('is-busy');
      try {
        const res = await upload(file, { image: isImage });
        if (isImage && res.kind !== 'image') throw new Error('Ese archivo no es una imagen.');
        obj[f.key] = res.path;
        resetFrame();
        notify();
        paint();
        changed(obj);
        toast('Archivo subido. Recuerda guardar los cambios.');
      } catch (e) { toast(e.message, true); }
      finally { box.classList.remove('is-busy'); }
    }
    paint();
    return wrap(f, id, framer ? [box, framer] : box);
  }

  /**
   * Encuadre de una foto. Bajo la foto se ven miniaturas con la proporción con
   * la que saldrá en la web (ordenador, móvil...); «Ajustar encuadre» abre una
   * ventana con las mismas vistas en grande, donde se arrastra la foto y se
   * ajusta el zoom. Cada vista tiene su propio encuadre: se guarda
   * { x, y, zoom, tablet?: {x, y, zoom}, mobile?: {x, y, zoom} } en
   * obj[f.frame.key], donde el primer nivel es el de ordenador y view.sub dice
   * qué encuadre(s) edita cada vista. La web lo aplica con object-position /
   * background-position y transform: scale.
   */
  const clampPct = (v) => Math.min(100, Math.max(0, Math.round(v * 10) / 10));
  const clampZoom = (z) => Math.round(Math.min(3, Math.max(1, z)) * 100) / 100;
  const FRAME_SUBS = ['tablet', 'mobile'];
  const viewSubs = (view) => (view && view.sub) || [null]; // null = encuadre de ordenador
  const normOne = (f) => ({ x: clampPct(f.x ?? 50), y: clampPct(f.y ?? 50), zoom: clampZoom(f.zoom ?? 1) });
  /** Encuadre limpio: el de ordenador y solo los de tablet/móvil que existan. */
  function normFrame(fr) {
    const out = normOne(fr);
    for (const k of FRAME_SUBS) if (fr[k]) out[k] = normOne(fr[k]);
    return out;
  }
  /** Encuadre que se ve en una vista (si no tiene uno propio, el de ordenador). */
  function viewFrame(fr, view) {
    const k = viewSubs(view)[0];
    return normOne(k && fr[k] ? fr[k] : fr);
  }
  /** Copia de `fr` con el encuadre de `view` cambiado a `vf`. */
  function withViewFrame(fr, view, vf) {
    const out = { ...fr };
    for (const k of viewSubs(view)) {
      if (k) out[k] = normOne(vf);
      else Object.assign(out, normOne(vf));
    }
    return out;
  }

  function setFrameVars(imgs, fr, views) {
    imgs.forEach((im, i) => {
      const vf = viewFrame(fr, views[i]);
      im.style.setProperty('--fx', `${vf.x}%`);
      im.style.setProperty('--fy', `${vf.y}%`);
      im.style.setProperty('--zoom', String(vf.zoom));
    });
  }

  /** Crea las vistas (una por proporción) de `height` px de alto. Devuelve { el, imgs, frames }. */
  function frameViews(src, views, height, { onClick } = {}) {
    const imgs = [], frames = [];
    const el = h('div', { class: 'framer__views' }, views.map((v) => {
      const im = h('img', { src: mediaUrl(src), alt: '', draggable: 'false' });
      imgs.push(im);
      const frameEl = onClick
        ? h('button', { type: 'button', class: 'framer__frame', title: 'Ajustar encuadre', onclick: onClick }, im)
        : h('div', { class: 'framer__frame', tabindex: 0, 'aria-label': `Encuadre (${v.label})` }, im);
      frameEl.style.aspectRatio = String(v.ratio);
      // Ancho fijo en px (max-width: 100% en el CSS): un % aquí depende del
      // ancho del padre, que a su vez depende de este; Firefox lo encoge.
      frameEl.style.width = `${Math.round(height * v.ratio)}px`;
      frames.push(frameEl);
      return h('figure', { class: 'framer__view' }, frameEl, h('figcaption', {}, v.label));
    }));
    return { el, imgs, frames };
  }

  function frameEditor(f, obj, notify) {
    const cfg = f.frame;
    const read = () => ({ ...cfg.default, ...(obj[cfg.key] || {}) });

    const viewsBox = h('div');
    const info = h('span', { class: 'framer__info' });
    const box = h('div', { class: 'framer' },
      viewsBox,
      h('div', { class: 'framer__tools' },
        h('button', { type: 'button', class: 'btn btn--small btn--primary', onclick: () => openModal() }, '⤢ Ajustar encuadre'),
        info));

    let imgs = [];
    let thumbViews = [];
    let builtFor = '';
    function apply() {
      const fr = read();
      setFrameVars(imgs, fr, thumbViews);
      const pct = (v) => `${Math.round(viewFrame(fr, v).zoom * 100)} %`;
      info.textContent = thumbViews.length > 1
        ? `Zoom: ${thumbViews.map((v) => `${v.label} ${pct(v)}`).join(' · ')}`
        : `Zoom ${pct(thumbViews[0] || {})}`;
    }
    function build() {
      const src = obj[f.key];
      box.hidden = !src;
      const views = src ? cfg.views(obj) : [];
      const key = `${src}|${views.map((v) => v.ratio).join(',')}`;
      if (key !== builtFor) {
        builtFor = key;
        thumbViews = views;
        const v = frameViews(src, views, 110, { onClick: () => openModal() });
        imgs = v.imgs;
        viewsBox.replaceChildren(v.el);
      }
      apply();
    }

    function openModal() {
      const src = obj[f.key];
      if (!src) return;
      const views = cfg.views(obj);
      // Cada vista empieza con su encuadre (o una copia del de ordenador) y a
      // partir de ahí es independiente: cambiar una no mueve las demás.
      let draft = normFrame(read());
      for (const v of views) for (const k of viewSubs(v)) if (k && !draft[k]) draft[k] = viewFrame(draft, v);
      const original = JSON.stringify(draft);
      let sel = 0; // vista seleccionada: la que cambian la barra de zoom y las flechas
      const multi = views.length > 1;
      const cur = (i = sel) => viewFrame(draft, views[i]);
      /** Cambia solo el encuadre de la vista i (por defecto, la seleccionada). */
      const setCur = (vf, i = sel) => update(withViewFrame(draft, views[i], { ...cur(i), ...vf }));
      const setZoom = (z, i = sel) => setCur({ zoom: z }, i);

      const zoom = h('input', { type: 'range', min: 1, max: 3, step: 0.01, 'aria-label': 'Zoom',
        oninput: (e) => setZoom(Number(e.target.value)) });
      const zoomOut = h('span', { class: 'framer__value' });
      const zoomLabel = h('span', { class: 'framer__zoom-label' }, 'Zoom');
      const stage = h('div', { class: 'framer-modal__stage' });
      const dlg = h('dialog', { class: 'framer-modal', 'aria-label': `Encuadre: ${f.label}` },
        h('div', { class: 'framer-modal__head' },
          h('h2', {}, `Encuadre · ${f.label}`),
          h('button', { type: 'button', class: 'icon-btn', title: 'Cerrar sin aplicar', 'aria-label': 'Cerrar sin aplicar', onclick: () => close(false) }, '×')),
        h('p', { class: 'field__help' }, multi
          ? 'Cada pantalla tiene su propio encuadre: arrastra la foto dentro de una vista para elegir qué parte se ve en esa pantalla, y usa la rueda del ratón o la barra para el zoom de la vista seleccionada (resaltada). También con las flechas del teclado; con Mayús va más rápido.'
          : 'Arrastra la foto para elegir qué parte se ve (o usa las flechas del teclado; con Mayús va más rápido). Con la rueda del ratón o la barra puedes hacer zoom.'),
        stage,
        h('div', { class: 'framer-modal__foot' },
          h('div', { class: 'framer__zoom', role: 'group', 'aria-label': 'Zoom' }, zoomLabel,
            h('button', { type: 'button', class: 'icon-btn', title: 'Alejar', onclick: () => setZoom(cur().zoom - 0.1) }, '−'),
            zoom,
            h('button', { type: 'button', class: 'icon-btn', title: 'Acercar', onclick: () => setZoom(cur().zoom + 0.1) }, '+'),
            zoomOut),
          multi && h('button', { type: 'button', class: 'btn btn--small', title: 'Copia el encuadre de la vista seleccionada a las demás',
            onclick: () => { const vf = cur(); views.forEach((_, i) => setCur(vf, i)); } }, 'Copiar a las demás'),
          h('button', { type: 'button', class: 'btn btn--small', title: 'Vuelve a centrar la vista seleccionada, sin zoom',
            onclick: () => setCur(normOne(cfg.default)) }, multi ? 'Restablecer vista' : 'Restablecer'),
          h('div', { class: 'framer-modal__actions' },
            h('button', { type: 'button', class: 'btn', onclick: () => close(false) }, 'Cancelar'),
            h('button', { type: 'button', class: 'btn btn--primary', onclick: () => close(true) }, 'Aplicar'))));

      let big = { imgs: [], frames: [] };
      function update(fr) {
        draft = normFrame(fr);
        setFrameVars(big.imgs, draft, views);
        const z = cur().zoom;
        zoom.value = String(z);
        zoomOut.textContent = `${Math.round(z * 100)} %`;
      }
      function select(i) {
        sel = i;
        big.frames.forEach((el, j) => el.classList.toggle('is-selected', multi && j === i));
        zoomLabel.textContent = multi ? `Zoom · ${views[i].label}` : 'Zoom';
        update(draft);
      }
      // Alto de las vistas: lo mayor posible para que quepan todas en una fila
      function layout() {
        const availW = Math.min(1200, window.innerWidth - 48) - 48 - (views.length - 1) * 16;
        const availH = window.innerHeight - 260;
        const sum = views.reduce((t, v) => t + v.ratio, 0);
        const height = Math.max(200, Math.min(availH, availW / sum, 640));
        big = frameViews(src, views, height);
        big.frames.forEach((frameEl, i) => enableDrag(frameEl, big.imgs[i], i));
        stage.replaceChildren(big.el);
        select(sel);
      }
      function enableDrag(frameEl, im, i) {
        let start = null;
        frameEl.addEventListener('focus', () => { if (sel !== i) select(i); });
        frameEl.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          frameEl.focus();
          if (sel !== i) select(i);
          if (!im.naturalWidth) return;
          frameEl.setPointerCapture(e.pointerId);
          const r = frameEl.getBoundingClientRect();
          const cover = Math.max(r.width / im.naturalWidth, r.height / im.naturalHeight);
          const z = cur(i).zoom;
          // Cuántos px se desplaza la foto al pasar el punto de 0 % a 100 %
          start = { px: e.clientX, py: e.clientY, fr: cur(i),
            spanX: z * im.naturalWidth * cover - r.width,
            spanY: z * im.naturalHeight * cover - r.height };
          frameEl.classList.add('is-dragging');
        });
        frameEl.addEventListener('pointermove', (e) => {
          if (!start) return;
          const vf = {};
          if (start.spanX > 0.5) vf.x = start.fr.x - ((e.clientX - start.px) / start.spanX) * 100;
          if (start.spanY > 0.5) vf.y = start.fr.y - ((e.clientY - start.py) / start.spanY) * 100;
          setCur(vf, i);
        });
        const end = () => { start = null; frameEl.classList.remove('is-dragging'); };
        frameEl.addEventListener('pointerup', end);
        frameEl.addEventListener('pointercancel', end);
        frameEl.addEventListener('wheel', (e) => {
          e.preventDefault();
          if (sel !== i) select(i);
          setZoom(cur(i).zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06), i);
        }, { passive: false });
        frameEl.addEventListener('keydown', (e) => {
          const step = e.shiftKey ? 10 : 2;
          const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
          if (d) { e.preventDefault(); const c = cur(i); setCur({ x: c.x + d[0], y: c.y + d[1] }, i); }
          if (e.key === '+' || e.key === '-') { e.preventDefault(); setZoom(cur(i).zoom + (e.key === '+' ? 0.1 : -0.1), i); }
        });
      }

      function close(save) {
        window.removeEventListener('resize', onResize);
        if (save && JSON.stringify(draft) !== original) {
          obj[cfg.key] = { ...draft };
          apply();
          notify();
          changed(obj);
        }
        dlg.close();
        dlg.remove();
      }
      let resizeTimer;
      const onResize = () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 150); };
      window.addEventListener('resize', onResize);
      dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(false); }); // tecla Esc
      document.body.append(dlg);
      layout();
      dlg.showModal();
      big.frames[0]?.focus();
    }

    build();
    watch(obj, box, build);
    return box;
  }

  /**
   * Textos de la portada (nombre, voz y frase): contenido, alineación, tamaños y
   * posición. La posición se elige arrastrando los textos sobre dos vistas a
   * escala de la portada (ordenador y móvil), que usan la foto y su encuadre.
   * Guarda heroName, heroVoice, tagline y heroLayout = { align, desktop: {x, y},
   * mobile: {x, y}, nameSize, voiceSize, taglineSize } (x, y en %).
   */
  const HERO_LAYOUT_DEFAULT = { align: 'left', desktop: { x: 0, y: 100 }, mobile: { x: 0, y: 100 }, nameSize: 1, voiceSize: 1, taglineSize: 1 };
  // Tamaño real (px) de las pantallas que se simulan; se muestran reducidas
  const HERO_SCREENS = [
    { key: 'desktop', label: 'Ordenador', w: 1440, h: 810 },
    { key: 'mobile', label: 'Móvil', w: 390, h: 844 },
  ];

  function heroTextField(f, obj, notify) {
    if (obj.heroName === undefined) obj.heroName = 'Sara Sío';
    if (obj.heroVoice === undefined) obj.heroVoice = 'Soprano';
    const cur = obj[f.key] || {};
    const L = (obj[f.key] = {
      ...HERO_LAYOUT_DEFAULT, ...cur,
      desktop: { ...HERO_LAYOUT_DEFAULT.desktop, ...(cur.desktop || {}) },
      mobile: { ...HERO_LAYOUT_DEFAULT.mobile, ...(cur.mobile || {}) },
    });
    const commit = () => { notify(); paint(); };

    // Alineación
    const alignBtns = [['left', 'Izquierda'], ['center', 'Centro'], ['right', 'Derecha']].map(([v, label]) =>
      h('button', { type: 'button', class: 'seg__btn', 'data-v': v, onclick: () => { L.align = v; commit(); } }, label));

    // Tamaños
    const sizeCtl = (key, label, min, max) => {
      const out = h('span', { class: 'framer__value' });
      const input = h('input', { type: 'range', min, max, step: 0.05, 'aria-label': `Tamaño: ${label}`,
        oninput: (e) => { L[key] = Number(e.target.value); commit(); } });
      return { key, input, out, el: h('label', { class: 'hero-ed__size' }, h('span', {}, label), input, out) };
    };
    const sizes = [sizeCtl('nameSize', 'Nombre', 0.5, 1.6), sizeCtl('voiceSize', 'Voz', 0.5, 2), sizeCtl('taglineSize', 'Frase', 0.5, 1.6)];

    // Vistas a escala
    const views = HERO_SCREENS.map((scr) => {
      const name = h('h1', { class: 'hp__name' });
      const voice = h('p', { class: 'hp__voice' });
      const tagline = h('p', { class: 'hp__tagline' });
      const text = h('div', { class: 'hp__text' }, name, voice, tagline);
      const content = h('div', { class: 'hp__content' }, text);
      const hero = h('div', { class: 'hp__hero' }, content);
      const media = h('div', { class: 'hp__media' });
      const screen = h('div', { class: 'hp__screen' }, media, hero);
      screen.style.width = `${scr.w}px`;
      screen.style.height = `${scr.h}px`;
      const box = h('div', { class: 'hp', tabindex: 0, role: 'application',
        'aria-label': `Posición de los textos (${scr.label}). Arrastra o usa las flechas.` }, screen);
      const v = { scr, box, screen, media, hero, content, text, name, voice, tagline };
      enableDrag(v);
      return v;
    });
    const viewsEl = h('div', { class: 'hero-ed__views' },
      views.map((v) => h('figure', { class: 'framer__view' }, v.box, h('figcaption', {}, v.scr.label))));

    function scaleViews() {
      const avail = viewsEl.clientWidth - 16 * (views.length - 1) - 4;
      if (avail <= 0) return;
      const sumRatio = views.reduce((t, v) => t + v.scr.w / v.scr.h, 0);
      const height = Math.max(160, Math.min(320, avail / sumRatio));
      for (const v of views) {
        const s = height / v.scr.h;
        v.scale = s;
        v.box.style.width = `${Math.round(v.scr.w * s)}px`;
        v.box.style.height = `${Math.round(height)}px`;
        v.screen.style.transform = `scale(${s})`;
      }
    }
    new ResizeObserver(scaleViews).observe(viewsEl);

    let shownHero = null;
    function paint() {
      for (const b of alignBtns) b.setAttribute('aria-pressed', String(b.dataset.v === L.align));
      for (const c of sizes) { c.input.value = String(L[c.key]); c.out.textContent = `${Math.round(L[c.key] * 100)} %`; }
      const fr = { x: 50, y: 25, zoom: 1, ...(obj.heroFrame || {}) };
      if (obj.hero !== shownHero) {
        // Como en la web: solo se pone la foto si carga; si no, queda el degradado
        shownHero = obj.hero;
        const src = mediaUrl(obj.hero);
        const setBg = (val) => { if (shownHero === obj.hero) for (const v of views) v.media.style.backgroundImage = val; };
        setBg('');
        if (src) { const probe = new Image(); probe.onload = () => setBg(`url("${encodeURI(src)}")`); probe.src = src; }
      }
      for (const v of views) {
        const vf = v.scr.key === 'mobile' && fr.mobile ? { ...fr, ...fr.mobile } : fr;
        v.media.style.setProperty('--fx', `${vf.x}%`);
        v.media.style.setProperty('--fy', `${vf.y}%`);
        v.media.style.setProperty('--zoom', String(vf.zoom));
        const pos = L[v.scr.key];
        v.hero.style.setProperty('--px', String(pos.x / 100));
        v.hero.style.setProperty('--py', String(pos.y / 100));
        v.hero.style.setProperty('--name-size', String(L.nameSize));
        v.hero.style.setProperty('--voice-size', String(L.voiceSize));
        v.hero.style.setProperty('--tagline-size', String(L.taglineSize));
        v.text.className = `hp__text hp__text--${L.align}`;
        for (const [el, key] of [[v.name, 'heroName'], [v.voice, 'heroVoice'], [v.tagline, 'tagline']]) {
          el.textContent = obj[key] || '';
          el.hidden = !String(obj[key] || '').trim();
        }
      }
    }

    function setPos(v, x, y) {
      L[v.scr.key] = { x: clampPct(x), y: clampPct(y) };
      commit();
    }

    function enableDrag(v) {
      let start = null;
      v.box.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        v.box.focus();
        v.box.setPointerCapture(e.pointerId);
        const s = v.scale || 1;
        const content = v.content.getBoundingClientRect();
        const text = v.text.getBoundingClientRect();
        const heroR = v.hero.getBoundingClientRect();
        const cs = getComputedStyle(v.hero);
        const inner = heroR.height - (parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)) * s;
        const pos = L[v.scr.key];
        // Píxeles (en pantalla) que recorre el texto al pasar de 0 % a 100 %
        start = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y,
          spanX: content.width - text.width, spanY: inner - content.height };
        v.box.classList.add('is-dragging');
      });
      v.box.addEventListener('pointermove', (e) => {
        if (!start) return;
        const pos = L[v.scr.key];
        const x = start.spanX > 0.5 ? start.x + ((e.clientX - start.px) / start.spanX) * 100 : pos.x;
        const y = start.spanY > 0.5 ? start.y + ((e.clientY - start.py) / start.spanY) * 100 : pos.y;
        setPos(v, x, y);
      });
      const end = () => { start = null; v.box.classList.remove('is-dragging'); };
      v.box.addEventListener('pointerup', end);
      v.box.addEventListener('pointercancel', end);
      v.box.addEventListener('keydown', (e) => {
        const step = e.shiftKey ? 10 : 2;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (!d) return;
        e.preventDefault();
        const pos = L[v.scr.key];
        setPos(v, pos.x + d[0], pos.y + d[1]);
      });
    }

    // Posiciones rápidas
    const presets = [
      ['↙ Abajo izquierda', 0, 100], ['↓ Abajo centro', 50, 100], ['↘ Abajo derecha', 100, 100],
      ['● Centro', 50, 50], ['↖ Arriba izquierda', 0, 0],
    ];
    const presetBar = h('div', { class: 'hero-ed__presets' },
      h('span', { class: 'hero-ed__label' }, 'Colocar en'),
      h('select', { 'aria-label': 'Pantalla', class: 'hero-ed__which' },
        h('option', { value: 'both' }, 'ordenador y móvil'), h('option', { value: 'desktop' }, 'solo ordenador'), h('option', { value: 'mobile' }, 'solo móvil')),
      presets.map(([label, x, y]) => h('button', { type: 'button', class: 'btn btn--small', onclick: (e) => {
        const which = e.target.parentNode.querySelector('.hero-ed__which').value;
        for (const k of which === 'both' ? ['desktop', 'mobile'] : [which]) L[k] = { x, y };
        commit();
      } }, label)),
      h('button', { type: 'button', class: 'btn btn--small', onclick: () => {
        Object.assign(L, clone(HERO_LAYOUT_DEFAULT));
        commit();
      } }, 'Restablecer todo'));

    const box = h('fieldset', { class: 'group hero-ed' }, h('legend', {}, f.label),
      h('div', { class: 'row' },
        renderField({ key: 'heroName', label: 'Nombre', type: 'text', placeholder: 'Sara Sío' }, obj, notify),
        renderField({ key: 'heroVoice', label: 'Voz / subtítulo', type: 'text', placeholder: 'Soprano' }, obj, notify)),
      renderField({ key: 'tagline', label: 'Frase bajo el nombre', type: 'textarea', rows: 2 }, obj, notify),
      h('p', { class: 'field__help' }, 'Si dejas un texto vacío, no aparece en la web.'),
      h('div', { class: 'hero-ed__tools' },
        h('div', { class: 'hero-ed__align' }, h('span', { class: 'hero-ed__label' }, 'Alineación'),
          h('div', { class: 'seg', role: 'group', 'aria-label': 'Alineación' }, alignBtns)),
        h('div', { class: 'hero-ed__sizes' }, h('span', { class: 'hero-ed__label' }, 'Tamaño'), sizes.map((c) => c.el))),
      h('p', { class: 'field__help' }, 'Posición: arrastra los textos en cada vista para colocarlos (o selecciona una vista y usa las flechas del teclado; con Mayús va más rápido). Ordenador y móvil se colocan por separado.'),
      viewsEl,
      presetBar);

    paint();
    watch(obj, box, paint);
    return box;
  }

  /**
   * Encabezado de una sección: texto pequeño, título y sus tamaños, con vista
   * previa. Se guarda en profile.sections[f.key]; si hay f.titleKey, el título
   * está en ese campo del perfil (bioTitle). Un texto vacío no sale en la web.
   */
  function headingField(f, profile, notify) {
    const sections = (profile.sections = profile.sections || {});
    const defaults = { ...f.default, eyebrowSize: 1, titleSize: 1 };
    const S = (sections[f.key] = { ...defaults, ...(sections[f.key] || {}) });
    const [titleObj, titleKey] = f.titleKey ? [profile, f.titleKey] : [S, 'title'];

    const eyebrow = h('p', { class: 'head-ed__eyebrow' });
    const title = h('p', { class: 'head-ed__title' });
    const none = h('p', { class: 'field__help' }, 'Esta sección saldrá sin título.');

    const sizeCtl = (key, label) => {
      const out = h('span', { class: 'framer__value' });
      const input = h('input', { type: 'range', min: 0.5, max: 2.5, step: 0.05, 'aria-label': `Tamaño: ${label} (${f.label})`,
        oninput: (e) => { S[key] = Number(e.target.value); notify(); paint(); } });
      return { key, input, out, el: h('label', { class: 'hero-ed__size' }, h('span', {}, 'Tamaño'), input, out) };
    };
    const sizes = [sizeCtl('eyebrowSize', 'texto pequeño'), sizeCtl('titleSize', 'título')];

    function paint() {
      for (const c of sizes) { c.input.value = String(S[c.key]); c.out.textContent = `${Math.round(S[c.key] * 100)} %`; }
      for (const [el, text, size] of [[eyebrow, S.eyebrow, S.eyebrowSize], [title, titleObj[titleKey], S.titleSize]]) {
        el.textContent = text || '';
        el.hidden = !String(text || '').trim();
        el.style.setProperty('--size', String(size));
      }
      none.hidden = !(eyebrow.hidden && title.hidden);
    }

    const box = h('fieldset', { class: 'group hero-ed' }, h('legend', {}, f.label));
    // Los campos se vuelven a crear al restablecer, para que muestren el texto original
    function build() {
      box.replaceChildren(box.firstElementChild,
        h('div', { class: 'row' },
          h('div', {}, renderField({ key: 'eyebrow', label: 'Texto pequeño (encima)', type: 'text', placeholder: '(no aparece)' }, S, notify), sizes[0].el),
          h('div', {}, renderField({ key: titleKey, label: 'Título', type: 'text', placeholder: '(no aparece)' }, titleObj, notify), sizes[1].el)),
        h('div', { class: 'head-ed__preview' }, eyebrow, title, none),
        h('p', { class: 'field__help' }, 'Vista previa al tamaño de un ordenador; en el móvil los títulos se reducen para que quepan.'),
        h('div', {}, h('button', { type: 'button', class: 'btn btn--small', onclick: () => {
          Object.assign(S, defaults); notify(); build();
        } }, f.titleKey ? 'Restablecer texto pequeño y tamaños' : 'Restablecer')));
      paint();
    }
    build();
    watch(S, box, paint);
    if (titleObj !== S) watch(titleObj, box, paint);
    return box;
  }

  function youtubeField(f, obj, notify, id) {
    const thumb = h('div', { class: 'media__preview media__preview--wide' });
    const err = h('p', { class: 'form-error' });
    const input = h('input', {
      id, type: 'text', value: obj[f.key] ? `https://youtu.be/${obj[f.key]}` : '', placeholder: 'https://www.youtube.com/watch?v=…',
      oninput: (e) => {
        const v = e.target.value.trim();
        const yid = v ? ytId(v) : '';
        err.textContent = yid === null ? 'No reconozco ese enlace de YouTube.' : '';
        if (yid !== null) { obj[f.key] = yid; notify(); paint(); }
      },
    });
    function paint() {
      thumb.replaceChildren(obj[f.key] ? h('img', { src: `https://i.ytimg.com/vi/${obj[f.key]}/mqdefault.jpg`, alt: '' }) : 'Sin vídeo');
    }
    paint();
    return wrap(f, id, [input, err, thumb]);
  }

  function paragraphsField(f, obj, notify) {
    obj[f.key] = obj[f.key] || [];
    const arr = obj[f.key];
    const box = h('div', { class: 'list' });
    function paint() {
      box.replaceChildren(...arr.map((text, i) => h('div', { class: 'para' },
        h('textarea', { rows: 4, value: text, 'aria-label': `Párrafo ${i + 1}`, oninput: (e) => { arr[i] = e.target.value; notify(); } }),
        h('div', { class: 'para__tools' },
          h('button', { type: 'button', class: 'icon-btn', title: 'Subir', disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
          h('button', { type: 'button', class: 'icon-btn', title: 'Bajar', disabled: i === arr.length - 1, onclick: () => move(i, 1) }, '↓'),
          h('button', { type: 'button', class: 'icon-btn icon-btn--danger', title: 'Borrar', onclick: () => {
            if (arr[i].trim() && !confirm('¿Borrar este párrafo?')) return;
            arr.splice(i, 1); notify(); paint();
          } }, '×')))));
    }
    function move(i, d) { [arr[i], arr[i + d]] = [arr[i + d], arr[i]]; notify(); paint(); }
    paint();
    return h('div', { class: 'field' }, h('span', { class: 'field__label' }, f.label),
      f.help && h('p', { class: 'field__help' }, f.help), box,
      h('div', {}, h('button', { type: 'button', class: 'btn btn--small', onclick: () => { arr.push(''); notify(); paint(); box.lastElementChild?.querySelector('textarea')?.focus(); } }, '+ Añadir párrafo')));
  }

  /** Lista de elementos editables (conciertos, fotos, vídeos, redes...). */
  function listField(def, arr, notify) {
    const open = new WeakSet();
    const listEl = h('div', { class: 'list' });
    const count = h('span', { class: 'list__count' });

    const add = () => {
      const item = def.newItem();
      def.addAt === 'start' ? arr.unshift(item) : arr.push(item);
      open.add(item);
      notify(); paint();
    };

    const bulkInput = def.bulkUpload && h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: bulkUpload });
    const toolbar = h('div', { class: 'list__toolbar' },
      def.bulkUpload && h('button', { type: 'button', class: 'btn btn--primary btn--small', onclick: () => bulkInput.click() }, '⇪ Subir fotos'),
      h('button', { type: 'button', class: 'btn btn--small', onclick: add }, `+ ${def.addLabel || 'Añadir'}`),
      count, bulkInput);

    async function bulkUpload() {
      const files = [...bulkInput.files];
      bulkInput.value = '';
      if (!files.length) return;
      toolbar.classList.add('is-busy');
      let ok = 0;
      for (const [i, file] of files.entries()) {
        toast(`Subiendo ${i + 1} de ${files.length}…`);
        try {
          const res = await upload(file);
          if (res.kind !== 'image') throw new Error(`${file.name} no es una imagen.`);
          const item = { ...def.newItem(), src: res.path, orientation: res.width > res.height ? 'landscape' : 'portrait' };
          arr.unshift(item);
          ok++;
        } catch (e) { toast(`${file.name}: ${e.message}`, true); await new Promise((r) => setTimeout(r, 1500)); }
      }
      toolbar.classList.remove('is-busy');
      if (ok) { notify(); paint(); toast(`${ok} foto(s) añadida(s). Añade pie y crédito y guarda los cambios.`); }
    }

    function paint() {
      count.textContent = `${arr.length} elemento${arr.length === 1 ? '' : 's'}`;
      if (!arr.length) { listEl.replaceChildren(h('div', { class: 'empty' }, 'Todavía no hay nada aquí.')); return; }
      listEl.replaceChildren(...arr.map((item, i) => {
        const title = h('strong');
        const sub = h('small');
        const thumb = def.thumb ? h('span', { class: 'item__thumb' }) : null;
        const badge = def.badge ? h('span') : null;
        const refresh = () => {
          const [t, s] = def.summary(item);
          title.textContent = t;
          sub.textContent = s || '';
          if (thumb) {
            const src = def.thumb(item);
            thumb.style.backgroundImage = src ? `url("${mediaUrl(src).replace(/"/g, '%22')}")` : '';
            thumb.style.backgroundPosition = item.frame ? `${item.frame.x}% ${item.frame.y}%` : '';
          }
          if (badge) { const [text, cls] = def.badge(item); badge.textContent = text; badge.className = cls; }
        };
        const itemNotify = () => { notify(); refresh(); };
        const tool = (label, title, fn, disabled, danger) => h('button', {
          type: 'button', class: `icon-btn${danger ? ' icon-btn--danger' : ''}`, title, 'aria-label': title, disabled,
          onclick: (e) => { e.preventDefault(); e.stopPropagation(); fn(); },
        }, label);
        const details = h('details', { class: 'item', open: open.has(item),
          ontoggle: () => (details.open ? open.add(item) : open.delete(item)) },
          h('summary', {}, thumb, h('span', { class: 'item__title' }, title, sub), badge,
            h('span', { class: 'item__tools' },
              tool('↑', 'Mover arriba', () => move(i, -1), i === 0),
              tool('↓', 'Mover abajo', () => move(i, 1), i === arr.length - 1),
              tool('×', 'Borrar', () => remove(i), false, true))),
          h('div', { class: 'item__body' }, def.fields.map((f) => renderField(f, item, itemNotify))));
        refresh();
        return details;
      }));
    }
    function move(i, d) { [arr[i], arr[i + d]] = [arr[i + d], arr[i]]; notify(); paint(); }
    function remove(i) {
      const [t] = def.summary(arr[i]);
      if (!confirm(`¿Borrar «${t}»?`)) return;
      arr.splice(i, 1); notify(); paint();
    }

    paint();
    return h('div', {}, toolbar, listEl);
  }

  /* ------------------------------------------------------------ */
  /* Pestañas                                                      */
  /* ------------------------------------------------------------ */
  function renderTabs() {
    $('#tabs').replaceChildren(...TABS.map((t) => h('button', {
      type: 'button', class: 'tab', 'data-tab': t.id, 'aria-current': t.id === state.tab ? 'page' : null,
      onclick: () => { state.tab = t.id; history.replaceState(null, '', `#${t.id}`); renderTabs(); renderTab(); },
    }, t.label, h('span', { class: 'tab__dot', hidden: true }))));
    updateDirtyUi();
  }

  function renderTab() {
    const tab = TABS.find((t) => t.id === state.tab) || TABS[0];
    $('#tab-title').textContent = tab.label;
    $('#tab-intro').textContent = tab.intro || '';
    const body = $('#tab-body');
    if (tab.custom) { body.replaceChildren(tab.custom()); return; }
    const notify = () => markDirty(tab.file);
    const data = state.data[tab.file];
    body.replaceChildren(tab.root
      ? h('div', {},
        tab.settings && tab.settings.fields.map((f) => renderField(f, state.data[tab.settings.file], () => markDirty(tab.settings.file))),
        listField(tab.list, data, notify))
      : h('div', {}, tab.fields.map((f) => renderField(f, data, notify))));
    window.scrollTo(0, 0);
  }

  function renderAccount() {
    const err = h('p', { class: 'form-error', role: 'alert' });
    const form = h('form', { class: 'card', onsubmit: async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      err.textContent = '';
      if (fd.get('next') !== fd.get('repeat')) { err.textContent = 'Las contraseñas nuevas no coinciden.'; return; }
      try {
        await api.call('POST', '/api/password', { json: { current: fd.get('current'), next: fd.get('next') } });
        form.reset();
        toast('Contraseña cambiada.');
      } catch (ex) { err.textContent = ex.message; }
    } },
    h('h2', {}, 'Cambiar contraseña'),
    ...[['current', 'Contraseña actual', 'current-password'], ['next', 'Nueva contraseña (mín. 8 caracteres)', 'new-password'], ['repeat', 'Repite la nueva contraseña', 'new-password']]
      .map(([name, label, ac]) => { const id = nextId(); return h('div', { class: 'field' }, h('label', { for: id }, label), h('input', { id, name, type: 'password', autocomplete: ac, required: true, minlength: name === 'current' ? null : 8 })); }),
    err,
    h('button', { class: 'btn btn--primary', type: 'submit' }, 'Guardar contraseña'));
    return form;
  }

  /* ------------------------------------------------------------ */
  /* Guardar / descartar                                           */
  /* ------------------------------------------------------------ */
  const FILE_NAMES = { profile: 'Perfil', concerts: 'Agenda', videos: 'Vídeos', gallery: 'Galería' };
  const FIELD_NAMES = { date: 'fecha', time: 'hora', free: 'concierto gratuito', unlimited: 'sin límite de aforo', tickets: 'enlace de entradas', url: 'enlace', email: 'email', src: 'foto', youtubeId: 'vídeo', hero: 'foto de portada', portrait: 'retrato', pressKit: 'dossier', heroFrame: 'encuadre de portada', heroName: 'nombre de portada', heroVoice: 'voz de portada', heroLayout: 'textos de portada', tagline: 'frase de portada', portraitFrame: 'encuadre del retrato', bioTitle: 'título de la biografía', title: 'título', eyebrow: 'texto pequeño', galleryLimit: 'fotos visibles', frame: 'encuadre', zoom: 'zoom' };

  /** Convierte "concerts[2].date: fecha no válida" en algo legible. */
  function friendlyError(msg) {
    const m = msg.match(/^([a-z]+)(?:\[(\d+)\])?(?:\.[\w.[\]]*?\.?(\w+))?: (.*)$/);
    if (!m) return msg;
    const [, file, idx, field, text] = m;
    return [FILE_NAMES[file] || file, idx != null ? `elemento ${Number(idx) + 1}` : null, field && (FIELD_NAMES[field] || field)]
      .filter(Boolean).join(' › ') + `: ${text}`;
  }

  async function save() {
    const btn = $('#save');
    btn.disabled = true;
    btn.textContent = 'Guardando…';
    try {
      for (const file of [...state.dirty]) {
        const res = await api.call('PUT', `/api/content/${file}`, { json: state.data[file] });
        state.data[file] = res.data;
        state.saved[file] = clone(res.data);
        state.dirty.delete(file);
      }
      toast('Guardado. Los cambios ya están publicados en la web.');
      renderTab();
    } catch (e) {
      toast(friendlyError(e.message), true);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Guardar cambios';
      updateDirtyUi();
    }
  }

  function discard() {
    if (!confirm('¿Descartar todos los cambios sin guardar?')) return;
    for (const f of state.dirty) state.data[f] = clone(state.saved[f]);
    state.dirty.clear();
    updateDirtyUi();
    renderTab();
  }

  /* ------------------------------------------------------------ */
  /* Sesión                                                        */
  /* ------------------------------------------------------------ */
  function showLogin(note) {
    $('#app').hidden = true;
    $('#login').hidden = false;
    const n = $('#login-note');
    n.hidden = !note;
    n.textContent = note || '';
    $('#login-form [name=username]').focus();
  }
  async function showApp() {
    $('#login').hidden = true;
    if (!state.loaded) await loadAll();
    $('#app').hidden = false;
    const fromHash = location.hash.slice(1);
    if (TABS.some((t) => t.id === fromHash)) state.tab = fromHash;
    renderTabs();
    renderTab();
  }
  function sessionLost() {
    api.csrf = null;
    showLogin(state.dirty.size
      ? 'Tu sesión ha caducado. Vuelve a entrar: tus cambios sin guardar se conservan.'
      : 'Tu sesión ha caducado. Vuelve a entrar.');
  }

  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const err = $('#login-error');
    const btn = e.target.querySelector('button[type=submit]');
    err.textContent = '';
    btn.disabled = true;
    try {
      const res = await api.call('POST', '/api/login', { json: { username: fd.get('username'), password: fd.get('password') } });
      api.csrf = res.csrf;
      e.target.reset();
      await showApp();
    } catch (ex) { err.textContent = ex.message; }
    finally { btn.disabled = false; }
  });

  $('#logout').addEventListener('click', async () => {
    if (state.dirty.size && !confirm('Tienes cambios sin guardar. ¿Salir igualmente?')) return;
    try { await api.call('POST', '/api/logout'); } catch { /* da igual */ }
    location.reload();
  });
  $('#save').addEventListener('click', save);
  $('#discard').addEventListener('click', discard);
  window.addEventListener('beforeunload', (e) => { if (state.dirty.size) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && state.dirty.size && api.csrf) { e.preventDefault(); save(); }
  });

  (async function start() {
    try {
      const s = await api.call('GET', '/api/session');
      if (s.authenticated) { api.csrf = s.csrf; await showApp(); }
      else showLogin(s.configured ? '' : 'El panel aún no tiene usuario. Define ADMIN_PASSWORD en la configuración del contenedor (ver README).');
    } catch (e) {
      showLogin(e.message);
    }
  })();
})();
