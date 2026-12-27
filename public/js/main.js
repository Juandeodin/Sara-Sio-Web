/* Página de inicio */
(() => {
  const { $, $$, esc, img, safeUrl, eventItem, emptyState, errorState } = UI;

  UI.initHeader();
  UI.initReveal();

  // Fondo del hero (con degradado de respaldo si no hay foto)
  function setHero(src, frame) {
    const heroMedia = $('.hero__media');
    if (!heroMedia || !src) return;
    for (const [k, v] of Object.entries(UI.frameVars(frame))) heroMedia.style.setProperty(k, v);
    const probe = new Image();
    probe.onload = () => (heroMedia.style.backgroundImage = `url("${encodeURI(src)}")`);
    probe.src = src;
  }

  // Textos del hero: contenido, posición (ordenador / móvil), alineación y tamaños
  function setHeroText(p) {
    const hero = $('.hero');
    const text = $('.hero__text');
    if (!hero || !text) return;
    for (const key of ['heroName', 'heroVoice', 'tagline']) {
      const el = $(`[data-field="${key}"]`);
      if (typeof p[key] === 'string') el.textContent = p[key];
      el.hidden = !el.textContent.trim();
    }
    const L = p.heroLayout;
    if (!L || typeof L !== 'object') return;
    const n = (v, min, max) => (Number.isFinite(+v) ? Math.min(max, Math.max(min, +v)) : null);
    const pos = [['--hx', L.desktop?.x], ['--hy', L.desktop?.y], ['--hxm', L.mobile?.x], ['--hym', L.mobile?.y]];
    for (const [k, raw] of pos) {
      const v = raw == null || raw === '' ? null : n(raw, 0, 100);
      if (v != null) hero.style.setProperty(k, String(v / 100));
    }
    for (const [k, prop] of [['nameSize', '--name-size'], ['voiceSize', '--voice-size'], ['taglineSize', '--tagline-size']]) {
      const v = n(L[k], 0.5, 2);
      if (v != null) hero.style.setProperty(prop, String(v));
    }
    if (L.align === 'center' || L.align === 'right') text.classList.add(`hero__text--${L.align}`);
  }

  /* ---------- Perfil / biografía / contacto ---------- */
  DataStore.get('profile').then(p => {
    setHero(p.hero || 'assets/img/hero.jpg', p.heroFrame);
    setHeroText(p);
    UI.applySectionTitles(p);
    UI.applySpacing(p);
    $('[data-field="portrait"]').innerHTML = img(p.portrait, 'Portrait of Sara Sío', '', p.portraitFrame);

    const body = $('[data-field="bio"]');
    const paragraphs = p.bio || [];
    const short = paragraphs.slice(0, 2);
    const rest = paragraphs.slice(2);
    body.innerHTML = short.map(t => `<p>${esc(t)}</p>`).join('') +
      (rest.length ? `<div class="bio__rest" hidden>${rest.map(t => `<p>${esc(t)}</p>`).join('')}</div>` : '');

    const more = $('.bio__more');
    const repertoire = $('.repertoire');
    if (p.repertoire?.length) {
      $('.repertoire__list').innerHTML = p.repertoire
        .map(r => `<li><span>${esc(r.role)}</span><em>${esc(r.work)}</em><small>${esc(r.composer)}</small></li>`).join('');
    }
    if (rest.length || p.repertoire?.length) {
      more.hidden = false;
      more.addEventListener('click', () => {
        const restEl = $('.bio__rest');
        const open = more.dataset.open === '1';
        if (restEl) restEl.hidden = open;
        if (p.repertoire?.length) repertoire.hidden = open;
        more.dataset.open = open ? '0' : '1';
        more.textContent = open ? 'Read more' : 'Read less';
      });
    }

    // Contacto
    const c = p.contact || {};
    const blocks = [];
    const m = c.management || {};
    if ([m.name, m.agent, m.email, m.phone].some(v => v?.trim())) blocks.push(`
      <div class="contact__block">
        <h3 class="subtitle">Management</h3>
        ${m.name ? `<p>${esc(m.name)}</p>` : ''}
        ${m.agent ? `<p>${esc(m.agent)}</p>` : ''}
        ${m.email ? `<p><a href="mailto:${esc(m.email)}">${esc(m.email)}</a></p>` : ''}
        ${m.phone ? `<p><a href="tel:${esc(m.phone.replace(/\s/g, ''))}">${esc(m.phone)}</a></p>` : ''}
      </div>`);
    if (c.email) blocks.push(`
      <div class="contact__block">
        <h3 class="subtitle">Direct contact</h3>
        <p><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></p>
        ${c.location ? `<p>${esc(c.location)}</p>` : ''}
      </div>`);
    if (c.pressKit) blocks.push(`
      <div class="contact__block">
        <h3 class="subtitle">Press kit</h3>
        <p>Biography, high-resolution photos and repertoire.</p>
        <p><a class="btn btn--small" href="${esc(safeUrl(c.pressKit))}" download>Download</a></p>
      </div>`);
    $('[data-list="contact"]').innerHTML = blocks.join('');

    $('[data-list="socials"]').innerHTML = (p.socials || [])
      .map(s => `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join('');
  }).catch(err => errorState($('#biography .bio__text'), err));

  /* ---------- Agenda (próximos 4) ---------- */
  const upcomingEl = $('[data-list="upcoming"]');
  DataStore.concerts().then(({ upcoming }) => {
    upcomingEl.innerHTML = upcoming.length
      ? upcoming.slice(0, 4).map(eventItem).join('')
      : emptyState('New dates will be announced soon.');
  }).catch(err => errorState(upcomingEl, err));

  /* ---------- Vídeos (carga diferida de YouTube) ---------- */
  const videosEl = $('[data-list="videos"]');
  DataStore.get('videos').then(list => {
    videosEl.innerHTML = list.map(v => `
      <figure class="video">
        ${v.youtubeId ? `
        <button class="video__thumb" data-yt="${esc(v.youtubeId)}" aria-label="Play: ${esc(v.title)}">
          <img src="https://i.ytimg.com/vi/${esc(v.youtubeId)}/hqdefault.jpg" alt="" loading="lazy">
          <span class="video__play" aria-hidden="true"></span>
        </button>` : `<div class="video__thumb is-ph is-ph--video"></div>`}
        <figcaption>
          <strong>${esc(v.title)}</strong>
          ${v.subtitle ? `<span>${esc(v.subtitle)}</span>` : ''}
        </figcaption>
      </figure>`).join('');
    $$('.video__thumb', videosEl).forEach(btn => btn.addEventListener('click', () => {
      const id = encodeURIComponent(btn.dataset.yt);
      btn.outerHTML = `<div class="video__frame"><iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0"
        title="Video" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`;
    }));
  }).catch(err => errorState(videosEl, err));

  /* ---------- Galería + lightbox ---------- */
  const galleryEl = $('[data-list="gallery"]');
  const GALLERY_LIMIT = 8; // si el perfil no indica otro número
  let photos = [];
  Promise.all([
    DataStore.get('gallery'),
    DataStore.get('profile').catch(() => ({})), // sin perfil, la galería se muestra igual
  ]).then(([list, profile]) => {
    photos = list;
    galleryEl.innerHTML = list.map((ph, i) => `
      <button class="gallery__item ${ph.orientation === 'landscape' ? 'is-wide' : ''}" data-index="${i}" aria-label="Enlarge photo: ${esc(ph.caption || '')}">
        ${img(ph.src, ph.caption, '', ph.frame)}
      </button>`).join('');
    $$('.gallery__item', galleryEl).forEach(b => b.addEventListener('click', () => openLightbox(+b.dataset.index)));
    setupViewMore(profile.galleryLimit ?? GALLERY_LIMIT);
  }).catch(err => errorState(galleryEl, err));

  // «View more»: a partir de `limit` fotos, el resto queda oculto (0 = se ven todas)
  function setupViewMore(limit) {
    const extra = limit > 0 ? $$('.gallery__item', galleryEl).slice(limit) : [];
    if (!extra.length) return;
    const more = $('.gallery__more');
    const toggle = open => {
      extra.forEach(el => (el.hidden = !open));
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? 'View less' : 'View more';
    };
    toggle(false);
    $('.gallery__foot').hidden = false;
    more.addEventListener('click', () => {
      const open = more.getAttribute('aria-expanded') !== 'true';
      toggle(open);
      // Al plegar, la página se acorta: se mantiene el botón a la vista
      if (!open) more.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
  }

  const lb = $('.lightbox');
  let current = 0;
  function showPhoto(i) {
    current = (i + photos.length) % photos.length;
    const ph = photos[current];
    const image = $('img', lb);
    image.src = ph.src;
    image.alt = ph.caption || '';
    $('figcaption', lb).textContent = [ph.caption, ph.credit && `© ${ph.credit}`].filter(Boolean).join(' · ');
  }
  function openLightbox(i) { showPhoto(i); lb.showModal(); }
  $('.lightbox__close', lb).addEventListener('click', () => lb.close());
  $('.lightbox__prev', lb).addEventListener('click', () => showPhoto(current - 1));
  $('.lightbox__next', lb).addEventListener('click', () => showPhoto(current + 1));
  lb.addEventListener('click', e => { if (e.target === lb) lb.close(); });
  lb.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') showPhoto(current - 1);
    if (e.key === 'ArrowRight') showPhoto(current + 1);
  });

  /* ---------- Créditos (pie de página) ----------
     Solo los que se añaden a mano en el panel (lista credits de profile.json). */
  DataStore.get('profile')
    .then(p => {
      const groups = {};
      (p.credits || []).forEach(c => {
        if (!c.name) return;
        (groups[c.type] ||= new Set()).add(c.name);
      });
      const parts = Object.entries(groups)
        .filter(([, names]) => names.size)
        .map(([type, names]) => `${esc(type)}: ${[...names].map(esc).join(', ')}`);
      const el = $('[data-list="credits"]');
      if (parts.length) { el.innerHTML = parts.join(' · '); el.hidden = false; }
    }).catch(console.error);
})();
