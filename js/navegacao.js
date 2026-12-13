(() => {
  const header = document.querySelector('.mast');
  const button = document.querySelector('.menu-btn');
  const menu = document.getElementById('mobile-nav');
  function toggleMenu(open) {
    menu.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    button.querySelector('path').setAttribute('d', open ? 'M5 5l14 14M5 19 19 5' : 'M3 8h18M3 16h18');
  }
  document.documentElement.classList.add('enhanced');
  button.hidden = false;
  button.addEventListener('click', () => toggleMenu(!menu.classList.contains('open')));
  document.addEventListener('click', (event) => {
    if (menu.classList.contains('open') && !button.contains(event.target)) toggleMenu(false);
  });
  document.addEventListener('focusin', (event) => {
    if (menu.classList.contains('open') && !menu.contains(event.target) && !button.contains(event.target))
      toggleMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.classList.contains('open')) {
      toggleMenu(false);
      button.focus();
    }
  });
  matchMedia('(max-width:939px)').addEventListener('change', () => toggleMenu(false));
})();
