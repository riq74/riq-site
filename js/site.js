const filters = document.querySelector('.filters');
if (filters) {
  const buttons = [...filters.querySelectorAll('[data-filter]')];
  const grid = document.querySelector('.project-grid');
  const projects = [...grid.querySelectorAll('[data-category]')];
  const highlights = projects.filter(project => project.hasAttribute('data-highlight'))
    .sort((first, second) => Number(first.dataset.highlight) - Number(second.dataset.highlight));
  let showingHighlights = false;
  const status = document.querySelector('#project-status');

  filters.hidden = false;
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const filter = button.dataset.filter;
      const showHighlights = filter === 'highlights';
      for (const item of buttons) item.setAttribute('aria-pressed', String(item === button));
      for (const project of projects) {
        project.hidden = showHighlights
          ? !project.hasAttribute('data-highlight')
          : filter !== 'all' && project.dataset.category !== filter;
      }
      if (showHighlights !== showingHighlights) {
        if (showHighlights) grid.prepend(...highlights);
        else grid.append(...projects);
        showingHighlights = showHighlights;
      }
      const count = projects.filter(project => !project.hidden).length;
      status.textContent = count === 1 ? '1 projeto exibido.' : count + ' projetos exibidos.';
    });
  }
}

const printButton = document.querySelector('[data-print]');
if (printButton) {
  printButton.hidden = false;
  printButton.addEventListener('click', () => window.print());
}
