(() => {
  document.documentElement.setAttribute("data-theme", "dark");
  const meta = document.querySelector('meta[name="theme-color"][data-dark]');
  if (meta) meta.content = meta.dataset.dark;

  function mountHomeLink() {
    const href = document.body.getAttribute("data-home-href") ||
      document.documentElement.getAttribute("data-home-href");
    if (!href || document.querySelector("[data-theme-home]")) return;
    const link = document.createElement("a");
    link.className = "theme-home-link";
    link.href = href;
    link.setAttribute("data-theme-home", "");
    link.setAttribute("aria-label", "Ir para o início");
    link.setAttribute("title", "Início");
    link.textContent = "⌂";
    const slot = document.querySelector("[data-theme-slot]");
    if (slot) slot.appendChild(link);
    else {
      link.classList.add("theme-home-link--floating");
      document.body.appendChild(link);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountHomeLink);
  else mountHomeLink();
})();
