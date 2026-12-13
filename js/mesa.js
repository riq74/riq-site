(() => {
  const desk = document.querySelector('.desk');
  const status = document.getElementById('desk-status');
  const letters = [...desk.querySelectorAll('.glyph')];
  const set = window.streetCollection?.letters || [];
  const restore = desk.querySelector('.restore');
  const more = desk.querySelector('.more-type');
  const turn = desk.querySelector('.turn');
  const draw = desk.querySelector('.draw');
  const undo = desk.querySelector('.undo');
  const layer = desk.querySelector('.ink-layer');
  const ctx = layer.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  let strokes = [],
    pointer = null;
  function updateTools() {
    const changed = letters.some((l) => l.lastElementChild.tagName === 'IMG');
    more.hidden = !changed;
    undo.hidden = strokes.length === 0;
    restore.hidden = !changed && !strokes.length;
  }
  function animate(node, frames, ms) {
    if (!reduced.matches) node.animate?.(frames, { duration: ms, easing: 'cubic-bezier(.2,.7,.25,1)' });
  }
  for (const glyph of letters) {
    const options = set.filter((item) => item.char === glyph.dataset.letter && item.width > 48);
    glyph.disabled = !options.length;
    glyph.onclick = () => {
      const prev = glyph.querySelector('img');
      const available = options.filter((opt) => !prev?.src.endsWith(opt.dataUrl));
      const cut = available[Math.floor(Math.random() * available.length)] || options[0];
      const img = new Image();
      img.alt = '';
      img.src = 'tipografia-de-rua/' + cut.dataUrl;
      img.onload = () => {
        glyph.querySelector('img')?.remove();
        glyph.firstElementChild.style.visibility = 'hidden';
        glyph.append(img);
        animate(img, [{ transform: 'scale(1.35) rotate(-9deg)' }, { transform: 'none' }], 330);
        status.textContent = 'Letra ' + cut.char + ' trocada por um recorte de fachada.';
        updateTools();
      };
    };
  }
  more.addEventListener('click', () => {
    const input = document.getElementById('tipografia-texto');
    input.value = 'HENRIQUE COELHO';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const preview = document.querySelector('[data-type-preview]');
    [...preview.querySelectorAll('img')].forEach((img, i) => {
      const selected = letters[i]?.querySelector('img');
      if (selected) img.src = selected.src;
    });
  });
  function paint() {
    const { width: w, height: h } = layer;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#143dd4';
    ctx.lineWidth = Math.max(4, w * 0.0027);
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const points of strokes) {
      ctx.beginPath();
      ctx.moveTo(points[0][0] * w, points[0][1] * h);
      if (points.length === 1) ctx.lineTo(points[0][0] * w + 1, points[0][1] * h);
      for (const [x, y] of points) ctx.lineTo(x * w, y * h);
      ctx.stroke();
    }
  }
  function resize() {
    const sheet = layer.parentElement;
    layer.width = sheet.clientWidth * 1.6;
    layer.height = sheet.clientHeight * 1.6;
    paint();
  }
  function drawing(on) {
    desk.classList.toggle('drawing', on);
    layer.hidden = !on && !strokes.length;
    draw.setAttribute('aria-pressed', String(on));
    draw.querySelector('span').textContent = on ? 'Terminar' : 'Rabiscar';
    draw.title = on ? 'Terminar desenho' : 'Rabiscar sobre a folha';
    if (on) resize();
  }
  draw.onclick = () => drawing(!desk.classList.contains('drawing'));
  function add(e) {
    const rect = layer.getBoundingClientRect();
    strokes.at(-1).push([(e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height]);
    paint();
  }
  layer.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    pointer = e.pointerId;
    layer.setPointerCapture(pointer);
    strokes.push([]);
    add(e);
    updateTools();
  };
  layer.onpointermove = (e) => {
    if (e.pointerId === pointer) add(e);
  };
  layer.onlostpointercapture = () => {
    pointer = null;
  };
  undo.onclick = () => {
    strokes.pop();
    paint();
    updateTools();
  };
  window.addEventListener('resize', () => {
    if (!layer.hidden) resize();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') drawing(false);
  });
  restore.onclick = () => {
    strokes = [];
    drawing(false);
    paint();
    for (const l of letters) {
      l.querySelector('img')?.remove();
      l.firstElementChild.style.visibility = '';
    }
    updateTools();
    status.textContent = 'Mesa restaurada.';
  };
  const sheets = [...desk.querySelectorAll('.leaf')];
  const pages = [[], []];
  turn.onclick = () => {
    const page = Number(sheets[0].hidden);
    pages[page] = strokes;
    strokes = pages[1 - page];
    drawing(false);
    resize();
    sheets[page].hidden = true;
    sheets[1 - page].hidden = false;
    animate(
      sheets[1 - page],
      [
        { transform: 'perspective(1000px) rotateY(70deg)', opacity: 0.1 },
        { transform: 'none', opacity: 1 },
      ],
      570,
    );
    turn.querySelector('span').textContent = page ? 'Virar a folha' : 'Voltar à frente';
    updateTools();
    status.textContent = page ? 'Frente da mesa' : 'Verso da mesa';
  };
  desk.querySelector('.turn-tools').hidden = desk.querySelector('.draw-tools').hidden = false;
  drawing(false);

  const grid = document.querySelector('.project-grid');
  const layout = document.createElement('button');
  layout.className = 'layout-switch';
  layout.textContent = 'Lista curta';
  layout.setAttribute('aria-pressed', 'false');
  layout.onclick = () => {
    const short = grid.classList.toggle('rows');
    layout.setAttribute('aria-pressed', String(short));
    grid.closest('section').classList.toggle('compact',short);
    layout.textContent = short ? 'Ver monitor' : 'Lista curta';
  };
  document.querySelector('#oficina .section-head__meta').append(layout);
  document.querySelector('.filters').addEventListener('click', () => {
    [...grid.querySelectorAll('li:not([hidden])')].slice(0, 6).forEach((card, i) =>
      animate(
        card,
        [
          { opacity: 0.25, transform: 'translateX(-12px)' },
          { opacity: 1, transform: 'none' },
        ],
        240 + i * 36,
      ),
    );
  });

  const bench = document.getElementById('bancada');
  const sheet = document.createElement('dialog');
  if (typeof sheet.showModal !== 'function') return;
  sheet.className = 'bench-sheet';
  sheet.setAttribute('aria-labelledby', 'bancada-titulo');
  const close = document.createElement('button');
  close.className = 'close-sheet';
  close.textContent = 'Fechar ×';
  close.autofocus = true;
  sheet.append(close, bench);
  document.body.append(sheet);
  let lastFocus;
  function openBench(hash) {
    const id = hash === '#demo-ascii' ? 'demo-tipografia' : hash.slice(1);
    const tab = bench.querySelector('button[aria-controls="' + CSS.escape(id) + '"]');
    if (!tab && id !== 'bancada') return;
    tab?.click();
    if (!sheet.open) {
      lastFocus = document.activeElement;
      sheet.showModal();
    }
    sheet.scrollTop = 0;
  }
  close.onclick = () => sheet.close();
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) sheet.close();
  });
  sheet.addEventListener('close', () => {
    const play = bench.querySelector('[data-route-play]');
    if (play.textContent === 'Pausar') play.click();
    if (isBench(location.hash)) history.replaceState(null, '', location.pathname + location.search);
    lastFocus?.focus({ preventScroll: true });
  });
  const isBench = (hash) => hash === '#bancada' || hash.startsWith('#demo-');
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (
      !link ||
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      !isBench(link.hash)
    )
      return;
    event.preventDefault();
    openBench(link.hash);
  });
  window.addEventListener('hashchange', () => {
    if (isBench(location.hash)) openBench(location.hash);
    else if (sheet.open) sheet.close();
  });
  document.addEventListener('riq:demo', (e) => openBench(e.detail));
  if (isBench(location.hash)) openBench(location.hash);
  for (const panel of bench.querySelectorAll('.workbench__demo')) {
    const dest = panel.querySelector('a.pill-btn');
    const project = [...grid.querySelectorAll('li > a')].find((link) => link.href === dest.href);
    if (!project) continue;
    const preview = document.createElement('button');
    preview.className = 'preview-link';
    preview.textContent = 'Testar';
    preview.setAttribute('aria-label', 'Testar ' + panel.querySelector('h3').textContent);
    preview.onclick = () => openBench('#' + panel.id);
    project.after(preview);
  }
})();
