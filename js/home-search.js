
(() => {
  const dialog = document.querySelector('#busca');
  const opener = document.querySelector('[data-open-search]');
  const field = dialog.querySelector('input[type="search"]');
  const list = dialog.querySelector('[data-search-results]');
  const status = dialog.querySelector('[data-search-status]');

  const sectionLinks = [...document.querySelectorAll('.site-nav a[href^="#"], .site-menu a[href^="#"]')];
  const suggestions = [
    { title: 'Mesa de recortes', href: '#mesa', kind: 'Seção', detail: 'Tipografia de rua e colagem' },
    { title: 'Projetos', href: '#oficina', kind: 'Seção', detail: 'Índice da oficina' },
    { title: 'Bancada de teste', href: '#bancada', kind: 'Seção', detail: 'Demonstrações interativas' },
    { title: 'Trabalho', href: '/trabalho/', kind: 'Página', detail: 'Experiência e casos de trabalho' },
    { title: 'Dossiê técnico', href: '/dossie/', kind: 'Página', detail: 'Para recrutadores e devs: decisões de engenharia, métricas e bancada técnica' },
    { title: 'Ferramentas', href: '#ferramentas', kind: 'Seção', detail: 'Ferramentas que uso' },
    { title: 'Sobre', href: '/sobre/', kind: 'Página', detail: 'Sobre Henrique Coelho' },
    { title: 'Currículo', href: '/curriculo/', kind: 'Página', detail: 'Experiência e formação profissional' },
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
    cases.push({ title: 'Fila de triagem para checkouts', href: '/trabalho/#triagem', kind: 'Caso de trabalho' });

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

    const dossier = [
      { title: 'Visão rápida do dossiê', href: '/dossie/#visao-rapida', detail: 'recrutadores resumo problema contribuição decisão efeito' },
      { title: 'O cadastro foi enviado?', href: '/dossie/#caso-cadastro', detail: 'extensão de cadastro resultado incerto métricas tempo' },
      { title: 'A notificação saiu completa?', href: '/dossie/#caso-notificacao', detail: 'notificação de abuso conferência anexos cibersegurança' },
      { title: 'Quem decide o que entra na simulação?', href: '/dossie/#caso-cidade-viva', detail: 'Cidade Viva IA guardrails contrato modelo' },
      { title: 'Domínios, typosquatting e IDN', href: '/dossie/#lab-dominios', detail: 'bancada técnica punycode hostname brand protection' },
      { title: 'Guardrails de IA', href: '/dossie/#lab-guardrails', detail: 'bancada técnica JSON validação motor de regras' },
      { title: 'dHash em Canvas', href: '/dossie/#lab-dhash', detail: 'bancada técnica imagem hash Hamming' },
      { title: 'Resiliência HTTP', href: '/dossie/#lab-http', detail: 'bancada técnica repetição espera limite' },
    ].map(entry => ({ ...entry, kind: 'Dossiê técnico' }));

    return [...suggestions, ...projects, ...cases, ...dossier, ...demos, ...tools].map(entry => ({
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
    document.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!dialog.open) opener.click();
      }
    });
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

      if ((hash === '#bancada' || hash.startsWith('#demo-')) && document.querySelector('.bench-sheet')) {
        document.dispatchEvent(new CustomEvent('riq:demo',{detail:hash}));
        return;
      }
      const target = document.getElementById(hash.slice(1));
      const tab = target?.classList.contains('workbench__demo') && document.getElementById(target.getAttribute('aria-labelledby'));
      if (tab) tab.click();
      if (location.hash !== hash) location.hash = hash;
      requestAnimationFrame(() => {
        const destination = tab || target?.hidden ? document.querySelector('#bancada') : target;
        if (!destination) return;
        destination.setAttribute('tabindex', '-1');
        destination.focus({ preventScroll: true });
        destination.scrollIntoView({ block: 'start' });
      });
    });
  }

  const sections = ['inicio','mesa','oficina','no-trabalho','ferramentas','contato'].map(id => document.getElementById(id));
  function syncNav() {
    const current = sections.filter(section => section.getBoundingClientRect().top <= window.innerHeight * .42).pop();
    const active = '#' + (current?.id || 'inicio');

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

})();
