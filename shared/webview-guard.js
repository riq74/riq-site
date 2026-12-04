(() => {
  if (window.RiqWebViewGuard) return;

  const PREVIEW_KEY = "riq_preview_iab";
  const DISMISS_KEY = "riq_iab_banner_dismissed";

  function getQueryParam(name) {
    try {
      return new URLSearchParams(window.location.search).get(name) || "";
    } catch {
      return "";
    }
  }

  function detectEnvironment() {
    const ua = navigator.userAgent || "";
    const queryPreview = getQueryParam("preview_iab") || getQueryParam("iab");
    let storedPreview = "";
    try {
      storedPreview = sessionStorage.getItem(PREVIEW_KEY) || "";
    } catch {
      storedPreview = "";
    }

    const previewRaw = (queryPreview || storedPreview).toLowerCase();
    const isPreview = Boolean(previewRaw && previewRaw !== "0" && previewRaw !== "off" && previewRaw !== "false");

    let app = null;
    if (/Instagram/i.test(ua)) app = "Instagram";
    else if (/BytedanceWebview|TikTok|musical_ly/i.test(ua)) app = "TikTok";
    else if (/FBAN|FBAV|FB_IAB/i.test(ua)) app = "Facebook";
    else if (/LinkedInApp/i.test(ua)) app = "LinkedIn";
    else if (/WhatsApp/i.test(ua)) app = "WhatsApp";
    else if (isPreview) {
      if (previewRaw.includes("tiktok")) app = "TikTok";
      else if (previewRaw.includes("facebook")) app = "Facebook";
      else app = "Instagram";
    }

    let os = "other";
    if (previewRaw.includes("android")) os = "android";
    else if (previewRaw.includes("ios")) os = "ios";
    else if (/Android/i.test(ua)) os = "android";
    else if (/iPhone|iPad|iPod/i.test(ua)) os = "ios";

    const isInApp = Boolean(app);
    return { isInApp, app, os, isPreview };
  }

  function buildAndroidIntentUrl(targetUrl) {
    try {
      const parsed = new URL(targetUrl || window.location.href);
      const scheme = parsed.protocol.replace(":", "") || "https";
      const pathAndQuery = `${parsed.host}${parsed.pathname}${parsed.search}${parsed.hash}`;
      const fallback = encodeURIComponent(parsed.href);
      return `intent://${pathAndQuery}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
    } catch {
      return "";
    }
  }

  function copyText(text) {
    if (navigator.clipboard?.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      const input = document.createElement("textarea");
      input.value = text;
      input.setAttribute("readonly", "");
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      const ok = document.execCommand("copy");
      input.remove();
      return ok;
    } catch {
      return false;
    }
  }

  function formatSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function inferMimeFromName(name) {
    const lower = (name || "").toLowerCase();
    if (lower.endsWith(".png")) return "image/png";
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    if (lower.endsWith(".webp")) return "image/webp";
    if (lower.endsWith(".svg")) return "image/svg+xml";
    if (lower.endsWith(".mp4")) return "video/mp4";
    if (lower.endsWith(".webm")) return "video/webm";
    if (lower.endsWith(".pdf")) return "application/pdf";
    if (lower.endsWith(".zip")) return "application/zip";
    if (lower.endsWith(".gpx")) return "application/gpx+xml";
    return "application/octet-stream";
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("readAsDataURL failed"));
      reader.readAsDataURL(blob);
    });
  }

  async function resolveBlobFromHref(href, filename) {
    const response = await fetch(href);
    const rawBlob = await response.blob();
    const mime = rawBlob.type || inferMimeFromName(filename);
    const blob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: mime });
    return { blob, mime };
  }

  function canShareFile(file) {
    try {
      return Boolean(file && navigator.canShare && navigator.canShare({ files: [file] }));
    } catch {
      return false;
    }
  }

  let dialogEl = null;
  let activeObjectUrls = [];
  let bypassNativeDownload = false;

  function clearActiveUrls() {
    while (activeObjectUrls.length) {
      const url = activeObjectUrls.pop();
      if (url && url.startsWith("blob:")) {
        try { URL.revokeObjectURL(url); } catch {}
      }
    }
  }

  function ensureDialog() {
    if (dialogEl) return dialogEl;
    const dialog = document.createElement("dialog");
    dialog.className = "riq-iab-dialog";
    dialog.setAttribute("aria-labelledby", "riq-iab-dialog-title");
    dialog.innerHTML = `
      <div class="riq-iab-dialog__inner">
        <div class="riq-iab-dialog__head">
          <div>
            <h2 class="riq-iab-dialog__title" id="riq-iab-dialog-title">Salvar arquivo no celular</h2>
            <p class="riq-iab-dialog__meta" data-iab-meta></p>
          </div>
          <button type="button" class="riq-iab-banner__close" data-iab-close aria-label="Fechar janela">×</button>
        </div>
        <p class="riq-iab-dialog__lead" data-iab-lead></p>
        <div class="riq-iab-dialog__preview" data-iab-preview-box hidden>
          <img alt="Prévia do arquivo gerado para salvar" data-iab-preview-img>
          <p class="riq-iab-dialog__tip">Dica: segure o dedo na imagem acima e toque em "Salvar na Fototeca" ou "Fazer download".</p>
        </div>
        <p class="riq-iab-status" data-iab-modal-status role="status" hidden></p>
        <div class="riq-iab-dialog__actions">
          <button type="button" class="riq-iab-btn riq-iab-btn--primary" data-iab-share hidden>Salvar / Compartilhar na galeria</button>
          <a class="riq-iab-btn riq-iab-btn--primary" data-iab-external hidden>Abrir no Chrome (para baixar)</a>
          <div class="riq-iab-dialog__subactions">
            <a class="riq-iab-btn" data-iab-open-tab target="_blank" rel="noopener">Abrir arquivo</a>
            <button type="button" class="riq-iab-btn" data-iab-copy>Copiar link da página</button>
            <button type="button" class="riq-iab-btn" data-iab-raw-download>Tentar baixar direto</button>
          </div>
        </div>
      </div>
    `;

    dialog.querySelector("[data-iab-close]").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener("close", clearActiveUrls);

    document.body.appendChild(dialog);
    dialogEl = dialog;
    return dialog;
  }

  async function showFallbackModal({ href, blob, blobPromise, filename }) {
    const env = detectEnvironment();
    clearActiveUrls();
    const dialog = ensureDialog();
    const metaEl = dialog.querySelector("[data-iab-meta]");
    const leadEl = dialog.querySelector("[data-iab-lead]");
    const previewBox = dialog.querySelector("[data-iab-preview-box]");
    const previewImg = dialog.querySelector("[data-iab-preview-img]");
    const statusEl = dialog.querySelector("[data-iab-modal-status]");
    const shareBtn = dialog.querySelector("[data-iab-share]");
    const externalBtn = dialog.querySelector("[data-iab-external]");
    const openTabBtn = dialog.querySelector("[data-iab-open-tab]");
    const copyBtn = dialog.querySelector("[data-iab-copy]");
    const rawBtn = dialog.querySelector("[data-iab-raw-download]");

    statusEl.hidden = true;
    statusEl.textContent = "";
    previewBox.hidden = true;
    previewImg.removeAttribute("src");

    const name = filename || "arquivo-riq";
    let resolvedBlob = blob || null;
    let resolvedHref = href || "";

    try {
      if (!resolvedBlob && blobPromise) {
        const res = await blobPromise;
        resolvedBlob = res.blob;
      } else if (!resolvedBlob && resolvedHref) {
        const res = await resolveBlobFromHref(resolvedHref, name);
        resolvedBlob = res.blob;
      }
      if (resolvedBlob) {
        const freshUrl = URL.createObjectURL(resolvedBlob);
        activeObjectUrls.push(freshUrl);
        resolvedHref = freshUrl;
      }
    } catch {
      // Continua mesmo se fetch falhar em algum WebView restrito
    }

    const mime = resolvedBlob?.type || inferMimeFromName(name);
    const sizeText = formatSize(resolvedBlob?.size);
    metaEl.textContent = [name, sizeText].filter(Boolean).join(" · ");

    const appLabel = env.app || "Instagram";
    leadEl.textContent = env.os === "ios"
      ? `O navegador interno do ${appLabel} costuma bloquear downloads comuns. Use o botão de salvar/compartilhar abaixo ou toque em ··· no topo para abrir no Safari.`
      : `O navegador interno do ${appLabel} costuma bloquear downloads comuns. Use o botão de salvar/compartilhar abaixo ou abra esta página no Chrome.`;

    const fileObj = resolvedBlob ? new File([resolvedBlob], name, { type: mime }) : null;
    const shareSupported = canShareFile(fileObj);
    shareBtn.hidden = !shareSupported;

    shareBtn.onclick = async () => {
      if (!fileObj) return;
      try {
        await navigator.share({ files: [fileObj], title: name });
        statusEl.textContent = "Pronto! Escolha Salvar Imagem, Salvar Vídeo ou Salvar em Arquivos.";
        statusEl.hidden = false;
      } catch (err) {
        if (err && err.name === "AbortError") return;
        statusEl.textContent = "Este navegador bloqueou o compartilhamento de arquivo. Abra no Safari/Chrome pelos 3 pontinhos.";
        statusEl.hidden = false;
      }
    };

    const isRasterImage = /^image\/(png|jpeg|webp|gif)$/i.test(mime);
    if (isRasterImage && (resolvedBlob || resolvedHref)) {
      try {
        const imgSrc = resolvedHref.startsWith("data:")
          ? resolvedHref
          : resolvedBlob
            ? await blobToDataUrl(resolvedBlob)
            : resolvedHref;
        previewImg.src = imgSrc;
        previewBox.hidden = false;
      } catch {
        if (resolvedHref) {
          previewImg.src = resolvedHref;
          previewBox.hidden = false;
        }
      }
    }

    if (env.os === "android") {
      const intentUrl = buildAndroidIntentUrl(window.location.href);
      if (intentUrl) {
        externalBtn.href = intentUrl;
        externalBtn.hidden = false;
      } else {
        externalBtn.hidden = true;
      }
    } else {
      externalBtn.hidden = true;
    }

    if (resolvedHref) {
      openTabBtn.href = resolvedHref;
      openTabBtn.hidden = mime === "application/zip";
    } else {
      openTabBtn.hidden = true;
    }

    copyBtn.onclick = async () => {
      const ok = await copyText(window.location.href);
      statusEl.textContent = ok
        ? "Link copiado! Cole no Safari ou Chrome para baixar normalmente."
        : "Copie o endereço na barra acima e cole no Safari ou Chrome.";
      statusEl.hidden = false;
    };

    rawBtn.onclick = () => {
      if (!resolvedHref) return;
      bypassNativeDownload = true;
      try {
        const a = document.createElement("a");
        a.href = resolvedHref;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } finally {
        bypassNativeDownload = false;
      }
      statusEl.textContent = "Tentativa enviada. Se nada aparecer, use Abrir no navegador pelos ···.";
      statusEl.hidden = false;
    };

    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function renderBanner(env) {
    if (!env.isInApp) return;
    let dismissed = false;
    try {
      dismissed = !env.isPreview && sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      dismissed = false;
    }
    if (dismissed) return;

    const inlineHost = document.querySelector("[data-webview-banner]");
    if (!inlineHost && document.querySelector(".riq-iab-banner")) return;

    const banner = document.createElement("aside");
    banner.className = "riq-iab-banner";
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Aviso do navegador do aplicativo");
    if (inlineHost) banner.dataset.inline = "true";

    const appName = env.app || "Instagram";
    const tipText = env.os === "android"
      ? `No navegador do ${appName} o download pode falhar — toque em <strong>⋮</strong> e escolha <strong>Abrir no Chrome</strong>.`
      : `No navegador do ${appName} o download pode falhar — toque em <strong>···</strong> e abra no <strong>Safari/Chrome</strong>.`;

    const intentUrl = env.os === "android" ? buildAndroidIntentUrl(window.location.href) : "";

    banner.innerHTML = `
      <div class="riq-iab-banner__top">
        <div>
          <div class="riq-iab-banner__badge">Navegador do ${appName}</div>
          <p class="riq-iab-banner__msg">${tipText}</p>
        </div>
        <button type="button" class="riq-iab-banner__close" aria-label="Fechar aviso">×</button>
      </div>
      <div class="riq-iab-banner__actions">
        ${intentUrl ? `<a class="riq-iab-btn riq-iab-btn--primary" href="${intentUrl}">Abrir no Chrome</a>` : ""}
        <button type="button" class="riq-iab-btn ${intentUrl ? "" : "riq-iab-btn--primary"}" data-banner-copy>Copiar link</button>
      </div>
      <p class="riq-iab-status" data-banner-status role="status" hidden></p>
    `;

    banner.querySelector(".riq-iab-banner__close").addEventListener("click", () => {
      banner.hidden = true;
      try {
        sessionStorage.setItem(DISMISS_KEY, "1");
      } catch {
        // ignore
      }
    });

    const statusEl = banner.querySelector("[data-banner-status]");
    banner.querySelector("[data-banner-copy]").addEventListener("click", async () => {
      const ok = await copyText(window.location.href);
      statusEl.textContent = ok
        ? "Link copiado! Abra no Safari ou Chrome para baixar sem bloqueios."
        : "Não consegui copiar automaticamente — copie pela barra de endereço.";
      statusEl.hidden = false;
    });

    if (inlineHost) {
      inlineHost.replaceChildren(banner);
      inlineHost.hidden = false;
    } else {
      document.body.appendChild(banner);
    }
  }

  function installDownloadInterceptor() {
    const originalClick = HTMLAnchorElement.prototype.click;

    HTMLAnchorElement.prototype.click = function patchedAnchorClick(...args) {
      const env = detectEnvironment();
      const href = this.getAttribute("href") || "";
      const hasDownload = this.hasAttribute("download");
      const isGeneratedUrl = href.startsWith("blob:") || href.startsWith("data:");

      if (!bypassNativeDownload && env.isInApp && hasDownload && isGeneratedUrl) {
        const filename = this.getAttribute("download") || "arquivo-riq";
        const blobPromise = resolveBlobFromHref(this.href, filename);
        showFallbackModal({ href: this.href, blobPromise, filename });
        return;
      }

      return originalClick.apply(this, args);
    };

    document.addEventListener("click", (event) => {
      const anchor = event.target instanceof Element ? event.target.closest("a[download]") : null;
      if (!anchor || bypassNativeDownload) return;
      if (anchor.closest(".riq-iab-dialog")) return;
      const env = detectEnvironment();
      const href = anchor.getAttribute("href") || "";
      const isGeneratedUrl = href.startsWith("blob:") || href.startsWith("data:");
      if (!env.isInApp || !isGeneratedUrl) return;

      event.preventDefault();
      event.stopPropagation();
      const filename = anchor.getAttribute("download") || "arquivo-riq";
      const blobPromise = resolveBlobFromHref(anchor.href, filename);
      showFallbackModal({ href: anchor.href, blobPromise, filename });
    }, true);
  }

  function setPreview(mode) {
    try {
      if (mode) sessionStorage.setItem(PREVIEW_KEY, String(mode));
      else sessionStorage.removeItem(PREVIEW_KEY);
    } catch {
      // ignore
    }
    const existing = document.querySelector(".riq-iab-banner");
    if (existing) existing.remove();
    const inlineHost = document.querySelector("[data-webview-banner]");
    if (inlineHost) {
      inlineHost.replaceChildren();
      inlineHost.hidden = true;
    }
    const env = detectEnvironment();
    if (env.isInApp) renderBanner(env);
    return env;
  }

  function boot() {
    const env = detectEnvironment();
    installDownloadInterceptor();
    renderBanner(env);
  }

  window.RiqWebViewGuard = {
    detect: detectEnvironment,
    saveBlob(blob, filename) {
      return showFallbackModal({ blob, filename });
    },
    showFallbackModal,
    buildAndroidIntentUrl,
    copyText,
    setPreview,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
