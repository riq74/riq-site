
(() => {
  const dialog = document.querySelector('#busca');
  const opener = document.querySelector('[data-open-search]');
  const field = dialog.querySelector('input[type="search"]');
  const list = dialog.querySelector('[data-search-results]');
  const status = dialog.querySelector('[data-search-status]');
  const mobileDock = document.querySelector('.mobile-dock');
  const sectionLinks = [...document.querySelectorAll('.dock__nav a[href^="#"], .mobile-dock a[href^="#"]')];
  const suggestions = [
    { title: 'Projetos', href: '#oficina', kind: 'Seção', detail: 'Índice da oficina' },
    { title: 'Bancada de teste', href: '#bancada', kind: 'Seção', detail: 'Demonstrações interativas' },
    { title: 'Trabalho', href: 'trabalho.html', kind: 'Página', detail: 'Experiência e casos de trabalho' },
    { title: 'Ferramentas', href: '#ferramentas', kind: 'Seção', detail: 'Ferramentas que uso' },
    { title: 'Sobre', href: 'sobre.html', kind: 'Página', detail: 'Sobre Henrique Coelho' },
    { title: 'Currículo', href: 'curriculo.html', kind: 'Página', detail: 'Experiência e formação profissional' },
  ];

  function normalize(text) {
    return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  function namedLink(link, kind) {
    return { title: link.textContent.trim(), href: link.getAttribute('href'), kind };
  }

  function buildIndex() {
    const cases = [...document.querySelectorAll('.work-links a')].map(link => namedLink(link, 'Caso de trabalho'));
    cases.push({ title: 'Fila de triagem para checkouts', href: 'trabalho.html#triagem', kind: 'Caso de trabalho' });

    const projects = [...document.querySelectorAll('.project-card')].map(card => {
      const name = card.querySelector('.project-name');
      const title = name.firstChild.textContent.trim();
      const category = name.querySelector('small').textContent.trim();
      const description = card.querySelector('.project-summary').textContent.trim();
      return { title, href: card.querySelector('a').getAttribute('href'), kind: 'Projeto', detail: category + ' ' + description };
    });

    const demos = [...document.querySelectorAll('.workbench__tabs button')].map(tab => ({
      title: tab.textContent.trim(),
      href: '#' + tab.getAttribute('aria-controls'),
      kind: 'Demonstração',
    }));

    const tools = [...document.querySelectorAll('.tool-list li[id]')].map(item => ({
      title: item.lastElementChild.textContent.trim(),
      href: '#' + item.id,
      kind: 'Ferramenta que uso',
      detail: item.closest('.tool-group').querySelector('h3').textContent,
    }));

    return [...suggestions, ...projects, ...cases, ...demos, ...tools].map(entry => ({
      ...entry,
      name: normalize(entry.title),
      text: normalize([entry.title, entry.kind, entry.detail].join(' ')),
    }));
  }

  let index;
  function render() {
    const query = normalize(field.value);
    let results = suggestions;
    if (query) {
      const words = query.split(' ');
      results = index
        .filter(entry => words.every(word => entry.text.includes(word)))
        .map(entry => ({
          entry,
          score: entry.name === query ? 3 : entry.name.startsWith(query) ? 2 :
            words.every(word => entry.name.includes(word)) ? 1 : 0,
        }))
        .sort((a, b) => b.score - a.score)
        .map(match => match.entry);
    }

    list.replaceChildren(...results.map(entry => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      const kind = document.createElement('span');
      link.className = 'home-search__result';
      link.href = entry.href;
      link.textContent = entry.title;
      kind.className = 'home-search__kind';
      kind.textContent = entry.kind;
      link.append(kind);
      item.append(link);
      return item;
    }));
    list.scrollTop = 0;

    status.textContent = !query ? 'Acessos rápidos' :
      results.length === 0 ? 'Nenhum resultado. Tente outro termo.' :
      results.length === 1 ? '1 resultado' : results.length + ' resultados';
  }

  if (typeof dialog.showModal === 'function') {
    opener.hidden = false;
    opener.addEventListener('click', () => {
      index ??= buildIndex();
      field.value = '';
      render();
      dialog.showModal();
      field.focus();
    });

    field.addEventListener('input', render);
    field.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      dialog.close();
    });
    dialog.querySelector('[role="search"]').addEventListener('submit', event => {
      event.preventDefault();
      list.querySelector('a')?.click();
    });

    list.addEventListener('click', event => {
      const link = event.target.closest('a');
      if (!link || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const hash = link.getAttribute('href');
      dialog.close();
      if (!hash.startsWith('#')) return;
      event.preventDefault();

      const target = document.getElementById(hash.slice(1));
      if (location.hash !== hash) location.hash = hash;
      requestAnimationFrame(() => {
        const destination = target?.hidden ? document.querySelector('#bancada') : target;
        if (!destination) return;
        destination.setAttribute('tabindex', '-1');
        destination.focus({ preventScroll: true });
        destination.scrollIntoView({ block: 'start' });
      });
    });
  }

  const toolsSection = document.querySelector('#ferramentas');
  function syncNav() {
    const active = toolsSection.getBoundingClientRect().top <= window.innerHeight * 0.48 ?
      '#ferramentas' : '#oficina';

    for (const link of sectionLinks) {
      const selected = link.getAttribute('href') === active;
      link.classList.toggle('is-active', selected);
      if (selected) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  }

  let navFrame = 0;
  function scheduleNavSync() {
    if (navFrame) return;
    navFrame = requestAnimationFrame(() => {
      navFrame = 0;
      syncNav();
    });
  }

  window.addEventListener('scroll', scheduleNavSync, { passive: true });
  window.addEventListener('resize', scheduleNavSync, { passive: true });
  syncNav();

  // Keyboard focus owns scrolling briefly, including any late browser scroll.
  // A pointer, touch or wheel interaction immediately returns control to the user.
  let focusTarget = null;
  let focusFrame = 0;
  let focusTimer = 0;
  let previousScrollBehavior = null;
  let previousScrollPriority = '';

  function endFocusReveal() {
    clearTimeout(focusTimer);
    focusTimer = 0;
    focusTarget = null;
    if (focusFrame) cancelAnimationFrame(focusFrame);
    focusFrame = 0;
    if (previousScrollBehavior !== null) {
      if (previousScrollBehavior) document.documentElement.style.setProperty('scroll-behavior', previousScrollBehavior, previousScrollPriority);
      else document.documentElement.style.removeProperty('scroll-behavior');
      previousScrollBehavior = null;
    }
  }

  function revealFocusedControl() {
    focusFrame = 0;
    const target = focusTarget;
    if (!target || document.activeElement !== target) return;
    const dock = mobileDock.getBoundingClientRect();
    const bounds = target.getBoundingClientRect();
    if (dock.height && bounds.bottom > dock.top - 8) {
      window.scrollBy({ top: bounds.bottom - dock.top + 8, behavior: 'instant' });
    }
  }

  function scheduleFocusReveal() {
    if (focusTarget && !focusFrame) focusFrame = requestAnimationFrame(revealFocusedControl);
  }

  document.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || event.defaultPrevented || !mobileDock.getBoundingClientRect().height) return;
    endFocusReveal();
    const style = document.documentElement.style;
    previousScrollBehavior = style.getPropertyValue('scroll-behavior');
    previousScrollPriority = style.getPropertyPriority('scroll-behavior');
    style.setProperty('scroll-behavior', 'auto', 'important');
    window.scrollTo({ top: window.scrollY, left: window.scrollX, behavior: 'instant' });
    focusTimer = setTimeout(endFocusReveal, 1000);
  });

  document.addEventListener('focusin', event => {
    const target = event.target;
    if (previousScrollBehavior === null || target.tabIndex < 0 || target.closest('.mobile-dock, .dock, dialog')) return;
    focusTarget = target;
    scheduleFocusReveal();
  });
  window.addEventListener('scroll', scheduleFocusReveal, { passive: true });
  for (const type of ['pointerdown', 'touchstart', 'wheel']) {
    window.addEventListener(type, endFocusReveal, { passive: true });
  }
})();