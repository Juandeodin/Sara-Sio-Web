/* Utilidades compartidas entre páginas. */
const UI = (() => {
  const esc = (s = '') =>
    String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  /** Encuadre elegido en el panel → variables CSS: --fx, --fy, --zoom (ordenador)
   *  y, si la foto tiene encuadre propio de tablet o móvil, las mismas con
   *  sufijo -t / -m. El CSS elige cuáles usar según el ancho de pantalla. */
  const frameVars = (f) => {
    if (!f || typeof f !== 'object') return {};
    const n = (v, min, max) => (v != null && v !== '' && Number.isFinite(+v) ? Math.min(max, Math.max(min, +v)) : null);
    const out = {};
    for (const [fr, sfx] of [[f, ''], [f.tablet, '-t'], [f.mobile, '-m']]) {
      if (!fr || typeof fr !== 'object') continue;
      const x = n(fr.x, 0, 100), y = n(fr.y, 0, 100), z = n(fr.zoom, 1, 3);
      if (x != null) out[`--fx${sfx}`] = `${x}%`;
      if (y != null) out[`--fy${sfx}`] = `${y}%`;
      if (z != null) out[`--zoom${sfx}`] = String(z);
    }
    return out;
  };
  const frameStyle = (f) => Object.entries(frameVars(f)).map(([k, v]) => `${k}:${v}`).join(';');

  /** Imagen con marcador de posición si el archivo aún no existe. */
  const img = (src, alt = '', cls = '', frame = null) =>
    `<img class="${cls}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" style="${esc(frameStyle(frame))}"
      onerror="this.parentNode.classList.add('is-ph');this.remove()">`;

  /** Solo deja pasar enlaces http(s), mailto o rutas propias. */
  const safeUrl = (u = '') => (/^(https?:|mailto:|\/media\/|assets\/)/i.test(String(u).trim()) ? String(u).trim() : '#');

  const parseDate = iso => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  const fmt = (iso, opts) => parseDate(iso).toLocaleDateString('en-GB', opts);

  /** Fila de la agenda. */
  function eventItem(c) {
    const d = parseDate(c.date);
    const day = d.getDate();
    const month = fmt(c.date, { month: 'short' }).replace('.', '');
    const year = d.getFullYear();
    const weekday = fmt(c.date, { weekday: 'long' });
    const free = c.free === true ? '<span class="event__free">Free</span>' : '';
    const unlimited = c.unlimited === true ? '<span class="event__capacity">Unlimited capacity</span>' : '';
    const tickets = c.tickets
      ? `<a class="btn btn--small" href="${esc(safeUrl(c.tickets))}" target="_blank" rel="noopener">Tickets</a>`
      : '';
    return `
      <li class="event">
        <time class="event__date" datetime="${esc(c.date)}">
          <span class="event__day">${day}</span>
          <span class="event__month">${esc(month)} ${year}</span>
        </time>
        <div class="event__info">
          <h3 class="event__title">${esc(c.title)}</h3>
          ${c.composer ? `<p class="event__composer">${esc(c.composer)}</p>` : ''}
          ${c.role ? `<p class="event__role">${esc(c.role)}</p>` : ''}
          ${c.details ? `<p class="event__details">${esc(c.details)}</p>` : ''}
        </div>
        <div class="event__place">
          <p class="event__venue">${esc(c.venue)}</p>
          <p class="event__city">${esc(c.city)}</p>
          <p class="event__time">${esc(weekday)}${c.time ? ' · ' + esc(c.time) : ''}</p>
        </div>
        <div class="event__cta">${free}${unlimited}${tickets}</div>
      </li>`;
  }

  /** Títulos de sección editados en el panel. Cada bloque [data-section] recibe
   *  su texto pequeño (.eyebrow), su título (.title) y sus tamaños; un texto
   *  vacío no se muestra. El título de la biografía se guarda en bioTitle. */
  function applySectionTitles(p) {
    $$('[data-section]').forEach(box => {
      const key = box.dataset.section;
      const s = p.sections?.[key] || {};
      const texts = { eyebrow: s.eyebrow, title: key === 'biography' ? p.bioTitle || '' : s.title };
      const shown = Object.entries(texts).map(([cls, text]) => {
        const el = $(`.${cls}`, box);
        if (typeof text === 'string') el.textContent = text;
        el.hidden = !el.textContent.trim();
        const size = Number(s[`${cls}Size`]);
        if (size) el.style.setProperty(`--${cls}-size`, String(Math.min(2.5, Math.max(0.5, size))));
        return !el.hidden;
      });
      if (box.classList.contains('section__head')) box.hidden = !shown.some(Boolean);
    });
  }

  /** Espacio entre secciones elegido en el panel (px en móvil y en ordenador). */
  function applySpacing(p) {
    for (const [key, prop] of [['mobile', '--section-m'], ['desktop', '--section-d']]) {
      const v = p.sectionSpacing?.[key];
      if (Number.isFinite(v)) document.documentElement.style.setProperty(prop, String(Math.min(240, Math.max(0, v))));
    }
  }

  function emptyState(text) {
    return `<li class="empty">${esc(text)}</li>`;
  }

  function errorState(el, err) {
    console.error(err);
    el.innerHTML = `<p class="empty">Content could not be loaded. If you opened the file directly,
      serve the folder with a local web server (see README).</p>`;
  }

  /* Cabecera: menú móvil y fondo al hacer scroll */
  function initHeader() {
    const header = $('.site-header');
    const toggle = $('.nav-toggle');
    const nav = $('#nav');
    toggle?.addEventListener('click', () => {
      const open = header.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open);
      document.body.classList.toggle('no-scroll', open);
    });
    $$('a', nav).forEach(a => a.addEventListener('click', () => {
      header.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('no-scroll');
    }));
    if (!header.classList.contains('is-solid')) {
      const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 40);
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
    }
    $$('[data-year]').forEach(el => (el.textContent = new Date().getFullYear()));
  }

  /* Aparición suave de secciones */
  function initReveal() {
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (e.isIntersecting) { e.target.classList.add('is-visible'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12 });
    $$('.section').forEach(s => { s.classList.add('reveal'); io.observe(s); });
  }

  return { esc, $, $$, img, frameVars, safeUrl, fmt, eventItem, applySectionTitles, applySpacing, emptyState, errorState, initHeader, initReveal };
})();
