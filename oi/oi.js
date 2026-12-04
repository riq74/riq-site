(() => {
  const sharePageBtn = document.querySelector("[data-share-page]");
  const shareStatusEl = document.querySelector("[data-share-status]");

  if (!sharePageBtn) return;

  sharePageBtn.addEventListener("click", async () => {
    const shareData = {
      title: "Ferramentas do RIQ (@riq74_)",
      text: "Olha essas ferramentas grátis para testar direto no celular:",
      url: window.location.href,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return;
      }
    }

    if (window.RiqWebViewGuard?.copyText) {
      const ok = await window.RiqWebViewGuard.copyText(window.location.href);
      if (shareStatusEl && ok) {
        shareStatusEl.textContent = "Link da página copiado!";
        shareStatusEl.hidden = false;
      }
    }
  });
})();
