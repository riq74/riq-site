(() => {
  const system = window.matchMedia('(prefers-reduced-transparency: reduce)');
  function sync() {
    document.documentElement.toggleAttribute('data-reduce-transparency', system.matches);
  }
  sync();
  system.addEventListener('change', sync);
})();
