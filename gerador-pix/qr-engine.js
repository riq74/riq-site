(function (global) {
  "use strict";

  const SCHEMA_VERSION = 2;
  const ERROR_CORRECTION_LEVEL = "H"; // Fixado em 30% conforme exigido
  const QUIET_ZONE_MODULES = 4;

  function quietZoneModules(state) {
    return QUIET_ZONE_MODULES + state.margin / 20;
  }

  function clamp(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function svgToDataUrl(svg) {
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg.trim());
  }

  function solidColor(hex) {
    return { type: "Solid", angle: "Horizontal", color1: hex, color2: "#35BDBF" };
  }

  function normalizeColor(input, fallback1 = "#111111", fallback2 = "#35BDBF") {
    if (typeof input === "string") {
      return solidColor(input.startsWith("#") ? input : `#${input}`);
    }
    const src = input && typeof input === "object" ? input : {};
    const type = ["Solid", "Linear", "Radial"].includes(src.type) ? src.type : "Solid";
    const angle = ["Horizontal", "Vertical", "Diagonal"].includes(src.angle) ? src.angle : "Horizontal";
    const pick1 = src.color1 || src.pickers?.[0]?.color || fallback1;
    const pick2 = src.color2 || src.pickers?.[1]?.color || fallback2;
    return {
      type,
      angle,
      color1: String(pick1).startsWith("#") ? String(pick1) : `#${pick1}`,
      color2: String(pick2).startsWith("#") ? String(pick2) : `#${pick2}`,
    };
  }

  function defaultEye() {
    return {
      shape: "square",
      shapeBorder: "square",
      color: solidColor("#111111"),
      colorBorder: solidColor("#111111"),
    };
  }

  function createDefaultState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      modelName: "",
      errorCorrectionLevel: ERROR_CORRECTION_LEVEL,
      margin: 16,
      rounded: 16,
      frameShape: "",
      frameText: "PAGUE COM PIX",
      frameTextSize: 28,
      frameStrokeWidth: 4,
      frameColor: solidColor("#111111"),
      dotsShape: "square",
      dotsColor: solidColor("#111111"),
      backgroundTransparent: false,
      backgroundColor: solidColor("#FFFFFF"),
      backgroundImage: { name: "", data: "" },
      backgroundFillColor: solidColor("#FFFFFF"),
      backgroundFillOpacity: 0.2,
      drawBackgroundDots: true,
      backgroundDotsOpacity: 0.85,
      drawEyeBackgrounds: true,
      sameColorsForEyes: true,
      customEyes: false,
      eye1: defaultEye(),
      eye2: defaultEye(),
      eye3: defaultEye(),
      image: {
        name: "",
        data: "",
        placement: "Foreground",
        hideBackgroundDots: true,
        sizePercent: 22,
        positionXPercent: 50,
        positionYPercent: 50,
      },
      outputSize: 1024,
      exportFormat: "png",
    };
  }

  function normalizeEye(eye) {
    const src = eye && typeof eye === "object" ? eye : {};
    return {
      shape: String(src.shape || "square"),
      shapeBorder: String(src.shapeBorder || "square"),
      color: normalizeColor(src.color, "#111111", "#35BDBF"),
      colorBorder: normalizeColor(src.colorBorder, "#111111", "#35BDBF"),
    };
  }

  function normalizeState(input) {
    const base = createDefaultState();
    const src = input && typeof input === "object" ? input : {};
    const customEyes = false;
    const eye1 = normalizeEye(src.eye1);
    const eye2 = normalizeEye(eye1);
    const eye3 = normalizeEye(eye1);

    const imgSrc = src.image && typeof src.image === "object" ? src.image : {};
    const placement = imgSrc.placement === "Background" ? "Background" : "Foreground";
    const bgImgSrc = src.backgroundImage && typeof src.backgroundImage === "object" ? src.backgroundImage : {};

    return {
      schemaVersion: SCHEMA_VERSION,
      modelName: String(src.modelName || ""),
      errorCorrectionLevel: ERROR_CORRECTION_LEVEL,
      margin: clamp(src.margin, 0, 64, base.margin),
      rounded: clamp(src.rounded, 0, 50, base.rounded),
      frameShape: String(src.frameShape || ""),
      frameText: String(src.frameText ?? base.frameText).slice(0, 60),
      frameTextSize: clamp(src.frameTextSize, 10, 54, base.frameTextSize),
      frameStrokeWidth: clamp(src.frameStrokeWidth, 1, 10, base.frameStrokeWidth),
      frameColor: normalizeColor(src.frameColor, "#111111", "#2563EB"),
      dotsShape: String(src.dotsShape || "square"),
      dotsColor: normalizeColor(src.dotsColor, "#111111", "#2563EB"),
      backgroundTransparent: false,
      backgroundColor: normalizeColor(src.backgroundColor, "#FFFFFF", "#EEF4F8"),
      backgroundImage: {
        name: String(bgImgSrc.name || ""),
        data: "",
      },
      backgroundFillColor: normalizeColor(src.backgroundFillColor, "#FFFFFF", "#0F172A"),
      backgroundFillOpacity: clamp(src.backgroundFillOpacity, 0, 0.95, base.backgroundFillOpacity),
      drawBackgroundDots: src.drawBackgroundDots !== false,
      backgroundDotsOpacity: clamp(src.backgroundDotsOpacity, 0, 1, base.backgroundDotsOpacity),
      drawEyeBackgrounds: src.drawEyeBackgrounds !== false,
      sameColorsForEyes: src.sameColorsForEyes !== false,
      customEyes,
      eye1,
      eye2,
      eye3,
      image: {
        name: String(imgSrc.name || ""),
        data: String(imgSrc.data || ""),
        placement,
        hideBackgroundDots: imgSrc.hideBackgroundDots !== false,
        sizePercent: clamp(imgSrc.sizePercent, 6, 100, placement === "Background" ? 60 : base.image.sizePercent),
        positionXPercent: clamp(imgSrc.positionXPercent, 0, 100, 50),
        positionYPercent: clamp(imgSrc.positionYPercent, 0, 100, 50),
      },
      outputSize: clamp(src.outputSize, 400, 2048, base.outputSize),
      exportFormat: ["png", "svg", "jpg"].includes(src.exportFormat) ? src.exportFormat : "png",
    };
  }

  /* ------------------------------------------------------------------ *
   * Catálogos 100% locais e desbloqueados (Canvas + SVG sem CORS)
   * ------------------------------------------------------------------ */

  const FRAMES = [
    { id: "", label: "Sem moldura", hasText: false },
    { id: "frame-simple", label: "Simples", hasText: false },
    { id: "frame-rounded", label: "Arredondada", hasText: false },
    { id: "frame-double", label: "Dupla", hasText: false },
    { id: "frame-corners", label: "Cantoneiras", hasText: false },
    { id: "frame-noise", label: "Pontilhada", hasText: false },
    { id: "frame-badge-bottom", label: "Etiqueta abaixo", hasText: true },
    { id: "frame-badge-top", label: "Etiqueta acima", hasText: true },
    { id: "frame-pill-bottom", label: "Pílula abaixo", hasText: true },
    { id: "frame-pill-top", label: "Pílula acima", hasText: true },
    { id: "frame-bubble", label: "Balão", hasText: true },
    { id: "frame-card", label: "Cartão Pix", hasText: true },
    { id: "frame-ticket", label: "Cupom", hasText: true },
  ];

  const DOT_SHAPES = [
    { id: "square", label: "Quadrado" },
    { id: "rounded", label: "Arredondado" },
    { id: "extra-rounded", label: "Fluido" },
    { id: "dots", label: "Círculo" },
    { id: "classy", label: "Elegante" },
    { id: "classy-rounded", label: "Elegante suave" },
    { id: "cross", label: "Cruz" },
    { id: "drop", label: "Gota" },
    { id: "hexagon", label: "Hexágono" },
    { id: "bars-vertical", label: "Barras V" },
    { id: "bars-horizontal", label: "Barras H" },
  ];

  const EYE_CENTER_SHAPES = [
    { id: "square", label: "Quadrado" },
    { id: "rounded", label: "Arredondado" },
    { id: "circle", label: "Círculo" },
    { id: "drop", label: "Gota" },
    { id: "drop-90", label: "Gota 90°" },
    { id: "drop-180", label: "Gota 180°" },
    { id: "drop-270", label: "Gota 270°" },
    { id: "leaf", label: "Folha" },
  ];

  const EYE_BORDER_SHAPES = [
    { id: "square", label: "Quadrado" },
    { id: "rounded", label: "Arredondado" },
    { id: "extra-rounded", label: "Suave" },
    { id: "circle", label: "Circular" },
    { id: "drop", label: "Gota" },
    { id: "drop-90", label: "Gota 90°" },
    { id: "drop-180", label: "Gota 180°" },
    { id: "drop-270", label: "Gota 270°" },
    { id: "leaf", label: "Folha" },
  ];

  const BACKGROUNDS = [
    { id: "", label: "Sem textura" },
    { id: "aqua-soft", label: "Aqua Suave", c1: "#dff7fb", c2: "#8be0f0", accent: "#22a6c7" },
    { id: "iridescent-silk", label: "Seda Pastel", c1: "#f5e6ff", c2: "#cde8ff", accent: "#a855f7" },
    { id: "topographic", label: "Topográfico", c1: "#ecfdf5", c2: "#a7f3d0", accent: "#059669" },
    { id: "aurora-night", label: "Aurora Noturna", c1: "#091224", c2: "#16344d", accent: "#4ade80" },
    { id: "pastel-minimal", label: "Minimal Areia", c1: "#fff8eb", c2: "#fde6bd", accent: "#d97706" },
    { id: "paper-grain", label: "Papel Neutro", c1: "#f8fafc", c2: "#e2e8f0", accent: "#94a3b8" },
    { id: "tech-circuit", label: "Circuito Tech", c1: "#0b1326", c2: "#162447", accent: "#38bdf8" },
    { id: "geometric-cut", label: "Geométrico", c1: "#eef2ff", c2: "#c7d2fe", accent: "#4f46e5" },
    { id: "botanical-glow", label: "Botânico", c1: "#f0fdf4", c2: "#bbf7d0", accent: "#16a34a" },
    { id: "warm-sunset", label: "Pôr do Sol", c1: "#fff1f2", c2: "#fecdd3", accent: "#e11d48" },
  ];

  function makePixSvg(strokeColor, fillAccent) {
    return svgToDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect width="128" height="128" rx="28" fill="#ffffff"/>
        <g transform="translate(18 18) scale(3.53)" fill="${fillAccent || strokeColor}">
          <path fill-rule="evenodd" clip-rule="evenodd" d="M14.808 2.749a2.55 2.55 0 0 0-3.615 0L2.749 11.193a2.55 2.55 0 0 0 0 3.614l8.444 8.445a2.55 2.55 0 0 0 3.614 0l8.444-8.444a2.55 2.55 0 0 0 0-3.615L14.808 2.75ZM9.779 1.335a4.55 4.55 0 0 1 6.443 0l8.444 8.444a4.55 4.55 0 0 1 0 6.443l-8.444 8.444a4.55 4.55 0 0 1-6.443 0L1.335 16.222a4.55 4.55 0 0 1 0-6.444l8.444-8.443Z"/>
          <path d="M4.987 6.491h1.968c.929 0 1.82.369 2.477 1.026l3.389 3.39c.099.099.259.098.357 0l3.39-3.39a3.5 3.5 0 0 1 2.478-1.026h1.967v2h-1.967c-.399 0-.781.158-1.064.44l-3.39 3.39a2.25 2.25 0 0 1-3.185 0L8.017 8.93a1.5 1.5 0 0 0-1.063-.44H4.987v-2Z"/>
          <path d="M11.407 13.679a2.25 2.25 0 0 1 3.185 0l3.39 3.39c.282.281.664.44 1.063.44h1.968v2h-1.967a3.5 3.5 0 0 1-2.478-1.026l-3.39-3.39a.252.252 0 0 0-.357 0l-3.39 3.39a3.5 3.5 0 0 1-2.477 1.026H4.987v-2h1.968c.398 0 .781-.159 1.062-.44l3.39-3.39Z"/>
        </g>
      </svg>
    `);
  }

  function makeBadgeLogo(bg, fg, innerSvg) {
    return svgToDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <rect x="4" y="4" width="120" height="120" rx="28" fill="${bg}"/>
        <g transform="translate(24 24) scale(5)" fill="${fg}" stroke="${fg}" stroke-width="0">${innerSvg}</g>
      </svg>
    `);
  }

  const LOGOS = [
    {
      id: "pix-turquesa",
      label: "Pix Oficial",
      category: "pagamento",
      data: makePixSvg("#32BCAD", "#32BCAD"),
    },
    {
      id: "pix-escuro",
      label: "Pix Escuro",
      category: "pagamento",
      data: makePixSvg("#0F172A", "#0F172A"),
    },
    {
      id: "pix-lima",
      label: "Pix RIQ Lima",
      category: "pagamento",
      data: svgToDataUrl(`
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
          <rect width="128" height="128" rx="28" fill="#0B1320"/>
          <g transform="translate(18 18) scale(3.53)" fill="#D8F057">
            <path fill-rule="evenodd" clip-rule="evenodd" d="M14.808 2.749a2.55 2.55 0 0 0-3.615 0L2.749 11.193a2.55 2.55 0 0 0 0 3.614l8.444 8.445a2.55 2.55 0 0 0 3.614 0l8.444-8.444a2.55 2.55 0 0 0 0-3.615L14.808 2.75ZM9.779 1.335a4.55 4.55 0 0 1 6.443 0l8.444 8.444a4.55 4.55 0 0 1 0 6.443l-8.444 8.444a4.55 4.55 0 0 1-6.443 0L1.335 16.222a4.55 4.55 0 0 1 0-6.444l8.444-8.443Z"/>
            <path d="M4.987 6.491h1.968c.929 0 1.82.369 2.477 1.026l3.389 3.39c.099.099.259.098.357 0l3.39-3.39a3.5 3.5 0 0 1 2.478-1.026h1.967v2h-1.967c-.399 0-.781.158-1.064.44l-3.39 3.39a2.25 2.25 0 0 1-3.185 0L8.017 8.93a1.5 1.5 0 0 0-1.063-.44H4.987v-2Z"/>
            <path d="M11.407 13.679a2.25 2.25 0 0 1 3.185 0l3.39 3.39c.282.281.664.44 1.063.44h1.968v2h-1.967a3.5 3.5 0 0 1-2.478-1.026l-3.39-3.39a.252.252 0 0 0-.357 0l-3.39 3.39a3.5 3.5 0 0 1-2.477 1.026H4.987v-2h1.968c.398 0 .781-.159 1.062-.44l3.39-3.39Z"/>
          </g>
        </svg>
      `),
    },
    {
      id: "cifrao",
      label: "Cifrão",
      category: "pagamento",
      data: makeBadgeLogo("#0F766E", "#FFFFFF", '<path d="M8.5 1.5v1.1c1.7.3 2.8 1.3 2.9 2.9H9.5c-.1-.8-.7-1.4-1.5-1.5v3.2c2.1.5 3.4 1.3 3.4 3.1 0 1.8-1.3 2.9-3.4 3.2v1.2H7v-1.2c-1.8-.3-3-1.4-3.1-3.1h1.9c.1.9.7 1.5 1.7 1.6V8.6C5.6 8.1 4.2 7.4 4.2 5.5c0-1.7 1.3-2.7 3.3-3V1.5h1ZM7 7.1V4.1c-.9.1-1.3.6-1.3 1.3 0 .8.4 1.2 1.3 1.7Zm1.5 1.8v3.2c1-.1 1.4-.7 1.4-1.5 0-.8-.5-1.2-1.4-1.7Z"/>'),
    },
    {
      id: "cartao",
      label: "Carteira",
      category: "pagamento",
      data: makeBadgeLogo("#1D4ED8", "#FFFFFF", '<path d="M1.5 4A1.5 1.5 0 0 1 3 2.5h10A1.5 1.5 0 0 1 14.5 4v1H1.5V4Zm0 2.5h13V12a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12V6.5Zm2.5 3a.75.75 0 0 0 0 1.5h3a.75.75 0 0 0 0-1.5H4Z"/>'),
    },
    {
      id: "loja",
      label: "Loja",
      category: "comercio",
      data: makeBadgeLogo("#EA580C", "#FFFFFF", '<path d="M2.97 1.35A1 1 0 0 1 3.73 1h8.54a1 1 0 0 1 .76.35l2.609 3.044A1.5 1.5 0 0 1 16 5.37v.255a2.375 2.375 0 0 1-4.25 1.458A2.37 2.37 0 0 1 9.875 8 2.37 2.37 0 0 1 8 7.083 2.37 2.37 0 0 1 6.125 8a2.37 2.37 0 0 1-1.875-.917A2.375 2.375 0 0 1 0 5.625V5.37a1.5 1.5 0 0 1 .361-.976zm1.78 4.275a1.375 1.375 0 0 0 2.75 0 .5.5 0 0 1 1 0 1.375 1.375 0 0 0 2.75 0 .5.5 0 0 1 1 0 1.375 1.375 0 1 0 2.75 0V5.37a.5.5 0 0 0-.12-.325L12.27 2H3.73L1.12 5.045A.5.5 0 0 0 1 5.37v.255a1.375 1.375 0 0 0 2.75 0 .5.5 0 0 1 1 0M1.5 8.5A.5.5 0 0 1 2 9v6h12V9a.5.5 0 0 1 1 0v6h.5a.5.5 0 0 1 0 1H.5a.5.5 0 0 1 0-1H1V9a.5.5 0 0 1 .5-.5"/>'),
    },
    {
      id: "sacola",
      label: "Sacola",
      category: "comercio",
      data: makeBadgeLogo("#7C3AED", "#FFFFFF", '<path d="M8 1a2.5 2.5 0 0 1 2.5 2.5V4h-5v-.5A2.5 2.5 0 0 1 8 1m3.5 3v-.5a3.5 3.5 0 1 0-7 0V4H1v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V4z"/>'),
    },
    {
      id: "cafe",
      label: "Café",
      category: "comercio",
      data: makeBadgeLogo("#78350F", "#FEF3C7", '<path d="M2 4h9v5a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V4Zm10 1h1.5A1.5 1.5 0 0 1 15 6.5v1A1.5 1.5 0 0 1 13.5 9H12V5ZM1.5 14h11v1h-11v-1Z"/>'),
    },
    {
      id: "presente",
      label: "Presente",
      category: "comercio",
      data: makeBadgeLogo("#DB2777", "#FFFFFF", '<path d="M3 2.5a2.5 2.5 0 0 1 5 0 2.5 2.5 0 0 1 5 0v.006c0 .07 0 .27-.038.494H15a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1v7.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 14.5V7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h2.038A3 3 0 0 1 3 2.506zm1.068.5H7v-.5a1.5 1.5 0 1 0-3 0c0 .085.002.274.045.43zM9 3h2.932l.023-.07c.043-.156.045-.345.045-.43a1.5 1.5 0 0 0-3 0zM1 4v2h6V4zm8 0v2h6V4zm5 3H9v8h4.5a.5.5 0 0 0 .5-.5zm-7 8V7H2v7.5a.5.5 0 0 0 .5.5z"/>'),
    },
    {
      id: "whatsapp",
      label: "WhatsApp",
      category: "social",
      data: makeBadgeLogo("#16A34A", "#FFFFFF", '<path d="M13.6 2.3A7.9 7.9 0 0 0 1.2 11.8L.2 15.8l4.1-1a7.9 7.9 0 0 0 9.3-12.5Zm-1.5 9.2c-.2.6-1.2 1.1-1.7 1.2-.5.1-1 .2-3.4-.8-2.9-1.2-4.7-4.1-4.8-4.3-.2-.2-1.2-1.5-1.2-2.9s.7-2 1-2.3c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5.2.6.8 2 .9 2.1.1.2.1.3 0 .5-.1.2-.2.3-.3.5l-.4.5c-.2.2-.3.4-.1.7.2.3.8 1.4 1.8 2.2 1.2 1.1 2.2 1.4 2.5 1.6.3.1.5.1.7-.1.2-.2.8-.9 1-1.2.2-.3.4-.2.7-.1.3.1 1.8.8 2.1 1 .3.2.5.2.6.4.1.2.1.8-.1 1.4Z"/>'),
    },
    {
      id: "instagram",
      label: "Instagram",
      category: "social",
      data: makeBadgeLogo("#E1306C", "#FFFFFF", '<path d="M8 0C5.8 0 5.5 0 4.7.1 3.8.1 3.2.3 2.7.5c-.6.2-1 .5-1.5 1-.5.5-.8.9-1 1.5-.2.5-.4 1.1-.4 2C0 5.5 0 5.8 0 8s0 2.5.1 3.3c0 .9.2 1.5.4 2 .2.6.5 1 1 1.5.5.5.9.8 1.5 1 .5.2 1.1.4 2 .4.8.1 1.1.1 3.3.1s2.5 0 3.3-.1c.9 0 1.5-.2 2-.4.6-.2 1-.5 1.5-1 .5-.5.8-.9 1-1.5.2-.5.4-1.1.4-2 .1-.8.1-1.1.1-3.3s0-2.5-.1-3.3c0-.9-.2-1.5-.4-2-.2-.6-.5-1-1-1.5-.5-.5-.9-.8-1.5-1-.5-.2-1.1-.4-2-.4C10.5 0 10.2 0 8 0Zm0 1.4c2.2 0 2.4 0 3.3.1.8 0 1.2.2 1.5.3.4.1.6.3.9.6.3.3.5.5.6.9.1.3.3.7.3 1.5.1.9.1 1.1.1 3.2s0 2.4-.1 3.2c0 .8-.2 1.2-.3 1.5-.1.4-.3.6-.6.9-.3.3-.5.5-.9.6-.3.1-.7.3-1.5.3-.9.1-1.1.1-3.3.1s-2.4 0-3.2-.1c-.8 0-1.2-.2-1.5-.3-.4-.1-.6-.3-.9-.6-.3-.3-.5-.5-.6-.9-.1-.3-.3-.7-.3-1.5-.1-.8-.1-1-.1-3.2s0-2.4.1-3.2c0-.8.2-1.2.3-1.5.1-.4.3-.6.6-.9.3-.3.5-.5.9-.6.3-.1.7-.3 1.5-.3.8-.1 1-.1 3.2-.1Zm0 2.5a4.1 4.1 0 1 0 0 8.2 4.1 4.1 0 0 0 0-8.2Zm0 6.8a2.7 2.7 0 1 1 0-5.4 2.7 2.7 0 0 1 0 5.4Zm5.2-7a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z"/>'),
    },
    {
      id: "raio",
      label: "Rápido",
      category: "simbolos",
      data: makeBadgeLogo("#0284C7", "#FFFFFF", '<path d="M5.52.359A.5.5 0 0 1 6 0h4a.5.5 0 0 1 .474.658L8.694 6H12.5a.5.5 0 0 1 .395.807l-7 9a.5.5 0 0 1-.873-.454L6.823 9.5H3.5a.5.5 0 0 1-.48-.641z"/>'),
    },
    {
      id: "estrela",
      label: "Estrela",
      category: "simbolos",
      data: makeBadgeLogo("#F59E0B", "#FFFFFF", '<path d="M3.612 15.443c-.386.198-.824-.149-.746-.592l.83-4.73L.173 6.765c-.329-.314-.158-.888.283-.95l4.898-.696L7.538.792c.197-.39.73-.39.927 0l2.184 4.327 4.898.696c.441.062.612.636.282.95l-3.522 3.356.83 4.73c.078.443-.36.79-.746.592L8 13.187l-4.389 2.256z"/>'),
    },
    {
      id: "coracao",
      label: "Coração",
      category: "simbolos",
      data: makeBadgeLogo("#EF4444", "#FFFFFF", '<path d="M8 1.314C12.438-3.248 23.534 4.735 8 15-7.534 4.736 3.562-3.248 8 1.314"/>'),
    },
    {
      id: "wifi",
      label: "Wi-Fi",
      category: "simbolos",
      data: makeBadgeLogo("#0EA5E9", "#FFFFFF", '<path d="M15.384 6.115a.485.485 0 0 0-.047-.736A12.44 12.44 0 0 0 8 3C5.259 3 2.723 3.882.663 5.379a.485.485 0 0 0-.048.736.52.52 0 0 0 .668.05A11.45 11.45 0 0 1 8 4c2.507 0 4.827.802 6.716 2.164.205.148.49.13.668-.049"/><path d="M13.229 8.271a.482.482 0 0 0-.063-.745A9.46 9.46 0 0 0 8 6c-1.905 0-3.68.56-5.166 1.526a.48.48 0 0 0-.063.745.525.525 0 0 0 .652.065A8.46 8.46 0 0 1 8 7a8.46 8.46 0 0 1 4.576 1.336c.206.132.48.108.653-.065m-2.183 2.183c.226-.226.185-.605-.1-.75A6.5 6.5 0 0 0 8 9c-1.06 0-2.062.254-2.946.704-.285.145-.326.524-.1.75l.015.015c.16.16.407.19.611.09A5.5 5.5 0 0 1 8 10c.868 0 1.69.201 2.42.56.203.1.45.07.61-.091zM9.06 12.44c.196-.196.198-.52-.04-.66A2 2 0 0 0 8 11.5a2 2 0 0 0-1.02.28c-.238.14-.236.464-.04.66l.706.706a.5.5 0 0 0 .707 0l.707-.707z"/>'),
    },
    {
      id: "telefone",
      label: "Telefone",
      category: "social",
      data: makeBadgeLogo("#059669", "#FFFFFF", '<path d="M1.885.511a1.745 1.745 0 0 1 2.61.163L6.29 2.98c.329.423.445.974.315 1.494l-.547 2.19a.68.68 0 0 0 .178.643l2.457 2.457a.68.68 0 0 0 .644.178l2.189-.547a1.75 1.75 0 0 1 1.494.315l2.306 1.794c.829.645.905 1.87.163 2.611l-1.034 1.034c-.74.74-1.846 1.065-2.877.702a18.6 18.6 0 0 1-7.01-4.42 18.6 18.6 0 0 1-4.42-7.009c-.362-1.03-.037-2.137.703-2.877z"/>'),
    },
    {
      id: "ticket",
      label: "Ingresso",
      category: "comercio",
      data: makeBadgeLogo("#9333EA", "#FFFFFF", '<path d="M0 4.5A1.5 1.5 0 0 1 1.5 3h13A1.5 1.5 0 0 1 16 4.5V6a.5.5 0 0 1-.5.5 1.5 1.5 0 0 0 0 3 .5.5 0 0 1 .5.5v1.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 0 11.5V10a.5.5 0 0 1 .5-.5 1.5 1.5 0 1 0 0-3A.5.5 0 0 1 0 6z"/>'),
    },
    {
      id: "musica",
      label: "Música",
      category: "simbolos",
      data: makeBadgeLogo("#4F46E5", "#FFFFFF", '<path d="M9 13c0 1.105-1.12 2-2.5 2S4 14.105 4 13s1.12-2 2.5-2 2.5.895 2.5 2"/><path d="M9 3v10H8V3z"/><path d="M8 2.82a1 1 0 0 1 .804-.98l3-.6A1 1 0 0 1 13 2.22V4L8 5z"/>'),
    },
  ];

  const MODELS = [
    {
      id: "classic",
      label: "Clássico",
      previewColors: ["#111111", "#ffffff"],
      patch: {
        frameShape: "",
        dotsShape: "square",
        dotsColor: solidColor("#111111"),
        backgroundTransparent: false,
        backgroundColor: solidColor("#FFFFFF"),
        backgroundImage: { name: "", data: "" },
        sameColorsForEyes: true,
        customEyes: false,
        eye1: defaultEye(),
      },
    },
    {
      id: "pix-oficial",
      label: "Pix Oficial",
      previewColors: ["#00897B", "#32BCAD"],
      patch: {
        frameShape: "frame-pill-bottom",
        frameText: "PAGUE COM PIX",
        frameColor: { type: "Linear", angle: "Horizontal", color1: "#0F766E", color2: "#14B8A6" },
        dotsShape: "rounded",
        dotsColor: { type: "Linear", angle: "Diagonal", color1: "#0F172A", color2: "#0F766E" },
        backgroundTransparent: false,
        backgroundColor: solidColor("#FFFFFF"),
        backgroundImage: { name: "", data: "" },
        sameColorsForEyes: false,
        customEyes: false,
        eye1: {
          shape: "circle",
          shapeBorder: "extra-rounded",
          color: solidColor("#0D9488"),
          colorBorder: solidColor("#0F172A"),
        },
        image: {
          name: "Pix Oficial",
          data: LOGOS[0].data,
          placement: "Foreground",
          hideBackgroundDots: true,
          sizePercent: 22,
          positionXPercent: 50,
          positionYPercent: 50,
        },
      },
    },
    {
      id: "riq-orbital",
      label: "RIQ Orbital",
      previewColors: ["#0A1120", "#5CC9FA"],
      patch: {
        frameShape: "frame-pill-bottom",
        frameText: "PAGUE COM PIX",
        frameColor: { type: "Linear", angle: "Horizontal", color1: "#0A1120", color2: "#176078" },
        dotsShape: "extra-rounded",
        dotsColor: { type: "Linear", angle: "Diagonal", color1: "#0A1120", color2: "#176078" },
        backgroundTransparent: false,
        backgroundColor: solidColor("#F8FBFD"),
        backgroundImage: { name: "", data: "" },
        sameColorsForEyes: false,
        customEyes: false,
        eye1: {
          shape: "rounded",
          shapeBorder: "square",
          color: solidColor("#08514D"),
          colorBorder: solidColor("#0A1120"),
        },
        image: {
          name: "Pix RIQ Lima",
          data: LOGOS[2].data,
          placement: "Foreground",
          hideBackgroundDots: true,
          sizePercent: 16,
          positionXPercent: 50,
          positionYPercent: 50,
        },
      },
    },
    {
      id: "oceano",
      label: "Oceano",
      previewColors: ["#0284C7", "#38BDF8"],
      patch: {
        margin: 0,
        frameShape: "frame-badge-bottom",
        frameText: "SCAN ME",
        frameColor: { type: "Linear", angle: "Horizontal", color1: "#0369A1", color2: "#0EA5E9" },
        dotsShape: "dots",
        dotsColor: { type: "Linear", angle: "Vertical", color1: "#0C4A6E", color2: "#0369A1" },
        backgroundTransparent: false,
        backgroundColor: solidColor("#F8FCFF"),
        backgroundImage: { name: "", data: "" },
        sameColorsForEyes: false,
        customEyes: false,
        eye1: {
          shape: "drop",
          shapeBorder: "circle",
          color: solidColor("#0284C7"),
          colorBorder: solidColor("#0C4A6E"),
        },
      },
    },
    {
      id: "ouro-editorial",
      label: "Ouro Editorial",
      previewColors: ["#B45309", "#1C1917"],
      patch: {
        margin: 0,
        frameShape: "frame-double",
        frameColor: { type: "Linear", angle: "Diagonal", color1: "#B45309", color2: "#D97706" },
        dotsShape: "rounded",
        dotsColor: { type: "Linear", angle: "Diagonal", color1: "#1C1917", color2: "#451A03" },
        backgroundTransparent: false,
        backgroundColor: solidColor("#FFFDF7"),
        backgroundImage: { name: "", data: "" },
        sameColorsForEyes: false,
        customEyes: false,
        eye1: {
          shape: "rounded",
          shapeBorder: "rounded",
          color: solidColor("#92400E"),
          colorBorder: solidColor("#1C1917"),
        },
      },
    },
    {
      id: "coral-suave",
      label: "Coral",
      previewColors: ["#E11D48", "#FB7185"],
      patch: {
        margin: 0,
        frameShape: "frame-bubble",
        frameText: "PIX AQUI",
        frameColor: { type: "Linear", angle: "Horizontal", color1: "#BE123C", color2: "#E11D48" },
        dotsShape: "classy-rounded",
        dotsColor: { type: "Linear", angle: "Diagonal", color1: "#881337", color2: "#BE123C" },
        backgroundTransparent: false,
        backgroundColor: solidColor("#FFF5F7"),
        backgroundImage: { name: "", data: "" },
        sameColorsForEyes: false,
        customEyes: false,
        eye1: {
          shape: "circle",
          shapeBorder: "extra-rounded",
          color: solidColor("#BE123C"),
          colorBorder: solidColor("#881337"),
        },
      },
    },
    {
      id: "minimal-slate",
      label: "Minimalista",
      previewColors: ["#334155", "#E2E8F0"],
      patch: {
        margin: 0,
        frameShape: "frame-corners",
        frameColor: solidColor("#334155"),
        dotsShape: "classy",
        dotsColor: solidColor("#1E293B"),
        backgroundTransparent: false,
        backgroundColor: solidColor("#F8FAFC"),
        backgroundImage: { name: "", data: "" },
        sameColorsForEyes: true,
        customEyes: false,
        eye1: {
          shape: "rounded",
          shapeBorder: "rounded",
          color: solidColor("#1E293B"),
          colorBorder: solidColor("#1E293B"),
        },
      },
    },
    {
      id: "arte-aqua",
      label: "Arte Aqua",
      previewColors: ["#0891B2", "#A5F3FC"],
      patch: {
        margin: 0,
        frameShape: "frame-rounded",
        frameColor: solidColor("#0E7490"),
        dotsShape: "dots",
        dotsColor: solidColor("#083344"),
        backgroundTransparent: false,
        backgroundColor: solidColor("#ECFEFF"),
        backgroundImage: { name: "aqua-soft", data: "" },
        backgroundFillColor: solidColor("#FFFFFF"),
        backgroundFillOpacity: 0.35,
        drawBackgroundDots: true,
        backgroundDotsOpacity: 0.78,
        drawEyeBackgrounds: true,
        sameColorsForEyes: true,
        customEyes: false,
        eye1: {
          shape: "circle",
          shapeBorder: "circle",
          color: solidColor("#083344"),
          colorBorder: solidColor("#083344"),
        },
      },
    },
  ];

  /* ------------------------------------------------------------------ *
   * Matriz QR (sempre Correção H = 30%) e limites geométricos seguros
   * ------------------------------------------------------------------ */

  const matrixCache = new Map();

  function extractMatrix(payload) {
    const key = String(payload || "");
    if (!key) return null;
    if (matrixCache.has(key)) return matrixCache.get(key);
    if (!global.QRCodeStyling) {
      throw new Error("A biblioteca QRCodeStyling não foi carregada.");
    }
    const inst = new global.QRCodeStyling({
      width: 240,
      height: 240,
      type: "svg",
      data: key,
      qrOptions: {
        errorCorrectionLevel: ERROR_CORRECTION_LEVEL,
      },
    });
    const qr = inst._qr;
    if (!qr) throw new Error("Não foi possível gerar a matriz do QR Code.");
    const count = qr.getModuleCount();
    const version = (count - 17) / 4;
    const alignmentCenters = [];
    if (version > 1) {
      const n = Math.floor(version / 7) + 2;
      const step = version === 32 ? 26 : Math.floor((version * 4 + 2 * n + 1) / (2 * n - 2)) * 2;
      const positions = [6];
      for (let i = n - 2; i >= 0; i -= 1) positions.push(count - 7 - i * step);
      for (const r of positions) {
        for (const c of positions) {
          if ((r === 6 && (c === 6 || c === count - 7)) || (r === count - 7 && c === 6)) continue;
          alignmentCenters.push([r, c]);
        }
      }
    }
    const grid = new Array(count);
    for (let r = 0; r < count; r += 1) {
      const row = new Array(count);
      for (let c = 0; c < count; c += 1) {
        row[c] = Boolean(qr.isDark(r, c));
      }
      grid[r] = row;
    }
    const alignment = Array.from({ length: count }, () => new Uint8Array(count));
    for (const [r, c] of alignmentCenters) {
      for (let y = r - 2; y <= r + 2; y += 1) alignment[y].fill(1, c - 2, c + 3);
    }
    const matrix = {
      count,
      isDark(r, c) {
        if (r < 0 || c < 0 || r >= count || c >= count) return false;
        return grid[r][c];
      },
      isEyeArea(r, c) {
        const topLeft = r <= 7 && c <= 7;
        const topRight = r <= 7 && c >= count - 8;
        const bottomLeft = r >= count - 8 && c <= 7;
        return topLeft || topRight || bottomLeft;
      },
      isReference(r, c) {
        return r === 6 || c === 6 ||
          (r === 8 && (c <= 8 || c >= count - 8)) ||
          (c === 8 && (r <= 8 || r >= count - 8)) ||
          (version >= 7 && ((r < 6 && c >= count - 11 && c < count - 8) ||
            (c < 6 && r >= count - 11 && r < count - 8))) ||
          Boolean(alignment[r][c]);
      },
      // Os 3 olhos (pontos de referência) ocupam [0..7] e [count-8..count-1] com o separador.
      safeBounds: {
        minModule: 8,
        maxModule: count - 8,
        minNorm: 8 / count,
        maxNorm: (count - 8) / count,
        spanNorm: (count - 16) / count,
      },
    };
    if (matrixCache.size > 16) {
      const firstKey = matrixCache.keys().next().value;
      matrixCache.delete(firstKey);
    }
    matrixCache.set(key, matrix);
    return matrix;
  }

  function computeLogoPlacement(matrix, state, qrRect, naturalRatio = 1) {
    const imgState = state.image || {};
    if (!imgState.data) return null;

    const N = matrix.count;
    const modSize = qrRect.size / N;
    const isForeground = imgState.placement !== "Background";
    const ratio = Number.isFinite(naturalRatio) && naturalRatio > 0 ? naturalRatio : 1;

    if (!isForeground) {
      const box = qrRect.size * (clamp(imgState.sizePercent, 10, 85, 60) / 100);
      const drawW = ratio >= 1 ? box : box * ratio;
      const drawH = ratio >= 1 ? box / ratio : box;
      const cx = qrRect.x + qrRect.size * (clamp(imgState.positionXPercent, 0, 100, 50) / 100);
      const cy = qrRect.y + qrRect.size * (clamp(imgState.positionYPercent, 0, 100, 50) / 100);
      return {
        isForeground: false,
        drawX: cx - drawW / 2,
        drawY: cy - drawH / 2,
        drawW,
        drawH,
        clearX: cx - drawW / 2,
        clearY: cy - drawH / 2,
        clearW: drawW,
        clearH: drawH,
        cx,
        cy,
        effectiveSizePercent: Math.round((box / qrRect.size) * 100),
        maxSizePercent: 85,
        wasClamped: clamp(imgState.sizePercent, 10, 100, 60) > 85,
        safeRect: { x: qrRect.x, y: qrRect.y, w: qrRect.size, h: qrRect.size },
      };
    }

    // Regra rígida: na camada da frente, a imagem (incluindo margem de respiro)
    // nunca pode ultrapassar os pontos de referência laterais/cantos (col/row 8 .. N-8)
    // nem exceder o limite seguro da correção H (30%) para dados/alinhamento.
    const safeX = qrRect.x + 8 * modSize;
    const safeY = qrRect.y + 8 * modSize;
    const safeSpan = Math.max(modSize * 2, (N - 16) * modSize);
    const pad = imgState.hideBackgroundDots !== false ? Math.max(2, modSize * 0.45) : 0;

    const lateralInnerBox = Math.max(modSize * 2, safeSpan - 2 * pad);
    const maxInnerBox = Math.min(lateralInnerBox, qrRect.size * 0.32);
    const maxSizePercent = Math.min(32, Math.floor((maxInnerBox / qrRect.size) * 100));
    const requestedBox = qrRect.size * (clamp(imgState.sizePercent, 6, 100, 22) / 100);
    const box = Math.min(requestedBox, maxInnerBox);
    const sizeWasClamped = requestedBox > maxInnerBox + 0.5;

    const drawW = ratio >= 1 ? box : box * ratio;
    const drawH = ratio >= 1 ? box / ratio : box;

    const minCx = safeX + drawW / 2 + pad;
    const maxCx = safeX + safeSpan - drawW / 2 - pad;
    const minCy = safeY + drawH / 2 + pad;
    const maxCy = safeY + safeSpan - drawH / 2 - pad;

    const rawCx = qrRect.x + qrRect.size * (clamp(imgState.positionXPercent, 0, 100, 50) / 100);
    const rawCy = qrRect.y + qrRect.size * (clamp(imgState.positionYPercent, 0, 100, 50) / 100);

    const cx = minCx <= maxCx ? clamp(rawCx, minCx, maxCx, (minCx + maxCx) / 2) : safeX + safeSpan / 2;
    const cy = minCy <= maxCy ? clamp(rawCy, minCy, maxCy, (minCy + maxCy) / 2) : safeY + safeSpan / 2;
    const posWasClamped = Math.abs(cx - rawCx) > 0.5 || Math.abs(cy - rawCy) > 0.5;

    return {
      isForeground: true,
      drawX: cx - drawW / 2,
      drawY: cy - drawH / 2,
      drawW,
      drawH,
      clearX: cx - drawW / 2 - pad,
      clearY: cy - drawH / 2 - pad,
      clearW: drawW + 2 * pad,
      clearH: drawH + 2 * pad,
      cx,
      cy,
      effectiveSizePercent: Math.round((box / qrRect.size) * 100),
      maxSizePercent,
      wasClamped: sizeWasClamped || posWasClamped,
      safeRect: { x: safeX, y: safeY, w: safeSpan, h: safeSpan },
      clampedPosPercent: {
        x: ((cx - qrRect.x) / qrRect.size) * 100,
        y: ((cy - qrRect.y) / qrRect.size) * 100,
      },
    };
  }

  /* ------------------------------------------------------------------ *
   * Utilitários de Cor e Contraste
   * ------------------------------------------------------------------ */

  function hexToRgb(hex) {
    const clean = String(hex || "#000000").replace("#", "");
    const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
    return {
      r: parseInt(full.slice(0, 2), 16) || 0,
      g: parseInt(full.slice(2, 4), 16) || 0,
      b: parseInt(full.slice(4, 6), 16) || 0,
    };
  }

  function luminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const ch = [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }

  function getContrastRatio(hexA, hexB) {
    const l1 = luminance(hexA);
    const l2 = luminance(hexB);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  /* ------------------------------------------------------------------ *
   * Carregamento em cache de imagens (Data URLs / uploads / logos)
   * ------------------------------------------------------------------ */

  const imageElementCache = new Map();

  function loadImage(src) {
    if (!src) return Promise.resolve(null);
    if (imageElementCache.has(src)) return imageElementCache.get(src);
    const promise = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    if (imageElementCache.size > 40) {
      const first = imageElementCache.keys().next().value;
      imageElementCache.delete(first);
    }
    imageElementCache.set(src, promise);
    return promise;
  }

  /* ------------------------------------------------------------------ *
   * Desenho de Canvas (Gradientes, Molduras, Pontos, Olhos, Fundos)
   * ------------------------------------------------------------------ */

  function createCanvasStyle(ctx, colorObj, x, y, w, h) {
    const color = normalizeColor(colorObj);
    if (color.type === "Solid") return color.color1;
    if (color.type === "Radial") {
      const cx = x + w / 2;
      const cy = y + h / 2;
      const g = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.05, cx, cy, Math.max(w, h) * 0.65);
      g.addColorStop(0, color.color1);
      g.addColorStop(1, color.color2);
      return g;
    }
    let x0 = x;
    let y0 = y;
    let x1 = x + w;
    let y1 = y;
    if (color.angle === "Vertical") {
      x1 = x;
      y1 = y + h;
    } else if (color.angle === "Diagonal") {
      x1 = x + w;
      y1 = y + h;
    }
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, color.color1);
    g.addColorStop(1, color.color2);
    return g;
  }

  function roundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function polygonPath(ctx, cx, cy, r, sides, rotation = 0) {
    ctx.beginPath();
    for (let i = 0; i < sides; i += 1) {
      const a = rotation + (i * Math.PI * 2) / sides;
      const px = cx + r * Math.cos(a);
      const py = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function starPath(ctx, cx, cy, outerR, innerR, points = 5) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i += 1) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = -Math.PI / 2 + (i * Math.PI) / points;
      const px = cx + r * Math.cos(a);
      const py = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function heartPath(ctx, cx, cy, size) {
    const s = size * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy + s * 0.82);
    ctx.bezierCurveTo(cx - s * 1.15, cy + s * 0.12, cx - s * 1.05, cy - s * 0.85, cx, cy - s * 0.28);
    ctx.bezierCurveTo(cx + s * 1.05, cy - s * 0.85, cx + s * 1.15, cy + s * 0.12, cx, cy + s * 0.82);
    ctx.closePath();
  }

  function dropPath(ctx, x, y, w, h, angleDeg = 0) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((angleDeg * Math.PI) / 180);
    const hw = w / 2;
    const hh = h / 2;
    ctx.beginPath();
    ctx.moveTo(-hw, -hh);
    ctx.lineTo(0, -hh);
    ctx.arcTo(hw, -hh, hw, 0, hw);
    ctx.lineTo(hw, hh);
    ctx.lineTo(0, hh);
    ctx.arcTo(-hw, hh, -hw, 0, hw);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function extraRoundedModulePath(matrix, r, c, x, y, s) {
    const up = matrix.isDark(r - 1, c) && !matrix.isEyeArea(r - 1, c);
    const down = matrix.isDark(r + 1, c) && !matrix.isEyeArea(r + 1, c);
    const left = matrix.isDark(r, c - 1) && !matrix.isEyeArea(r, c - 1);
    const right = matrix.isDark(r, c + 1) && !matrix.isEyeArea(r, c + 1);
    const rad = s * 0.46;
    const tl = !up && !left ? rad : 0;
    const tr = !up && !right ? rad : 0;
    const br = !down && !right ? rad : 0;
    const bl = !down && !left ? rad : 0;
    const x2 = x + s;
    const y2 = y + s;
    return `M${x + tl} ${y}H${x2 - tr}Q${x2} ${y} ${x2} ${y + tr}` +
      `V${y2 - br}Q${x2} ${y2} ${x2 - br} ${y2}H${x + bl}Q${x} ${y2} ${x} ${y2 - bl}` +
      `V${y + tl}Q${x} ${y} ${x + tl} ${y}Z`;
  }

  function drawDotShape(ctx, shape, x, y, s, matrix, r, c, connectedModules, roundedPaths) {
    const cx = x + s / 2;
    const cy = y + s / 2;
    switch (shape) {
      case "dots":
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.495, 0, Math.PI * 2);
        ctx.fill();
        break;
      case "dots-small":
        ctx.beginPath();
        ctx.arc(cx, cy, s * 0.40, 0, Math.PI * 2);
        ctx.fill();
        break;
      case "rounded":
        roundedRectPath(ctx, x + s * 0.04, y + s * 0.04, s * 0.92, s * 0.92, s * 0.28);
        ctx.fill();
        break;
      case "extra-rounded":
        roundedPaths.push(extraRoundedModulePath(matrix, r, c, x, y, s));
        break;
      case "classy": {
        const up = matrix.isDark(r - 1, c) && !matrix.isEyeArea(r - 1, c);
        const left = matrix.isDark(r, c - 1) && !matrix.isEyeArea(r, c - 1);
        const down = matrix.isDark(r + 1, c) && !matrix.isEyeArea(r + 1, c);
        const right = matrix.isDark(r, c + 1) && !matrix.isEyeArea(r, c + 1);
        const rad = s * 0.45;
        const tl = !up && !left ? rad : 0;
        const br = !down && !right ? rad : 0;
        ctx.beginPath();
        ctx.moveTo(x + tl, y);
        ctx.lineTo(x + s, y);
        ctx.lineTo(x + s, y + s - br);
        if (br) ctx.quadraticCurveTo(x + s, y + s, x + s - br, y + s);
        ctx.lineTo(x, y + s);
        ctx.lineTo(x, y + tl);
        if (tl) ctx.quadraticCurveTo(x, y, x + tl, y);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case "classy-rounded": {
        const up = matrix.isDark(r - 1, c) && !matrix.isEyeArea(r - 1, c);
        const down = matrix.isDark(r + 1, c) && !matrix.isEyeArea(r + 1, c);
        const left = matrix.isDark(r, c - 1) && !matrix.isEyeArea(r, c - 1);
        const right = matrix.isDark(r, c + 1) && !matrix.isEyeArea(r, c + 1);
        const rad = s * 0.48;
        const tl = !up && !left ? rad : s * 0.14;
        const br = !down && !right ? rad : s * 0.14;
        ctx.beginPath();
        ctx.moveTo(x + tl, y);
        ctx.lineTo(x + s, y);
        ctx.lineTo(x + s, y + s - br);
        ctx.quadraticCurveTo(x + s, y + s, x + s - br, y + s);
        ctx.lineTo(x, y + s);
        ctx.lineTo(x, y + tl);
        ctx.quadraticCurveTo(x, y, x + tl, y);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case "diamond":
        polygonPath(ctx, cx, cy, s * 0.56, 4, 0);
        ctx.fill();
        break;
      case "hexagon":
        polygonPath(ctx, cx, cy, s * 0.55, 6, Math.PI / 6);
        ctx.fill();
        break;
      case "star":
        starPath(ctx, cx, cy, s * 0.58, s * 0.34, 5);
        ctx.fill();
        break;
      case "heart":
        heartPath(ctx, cx, cy + s * 0.04, s * 1.06);
        ctx.fill();
        break;
      case "cross": {
        const t = s * 0.46;
        ctx.fillRect(cx - t / 2, y + s * 0.03, t, s * 0.94);
        ctx.fillRect(x + s * 0.03, cy - t / 2, s * 0.94, t);
        break;
      }
      case "x-mark": {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.PI / 4);
        const t = s * 0.38;
        ctx.fillRect(-t / 2, -s * 0.48, t, s * 0.96);
        ctx.fillRect(-s * 0.48, -t / 2, s * 0.96, t);
        ctx.restore();
        ctx.fillRect(cx - s * 0.24, cy - s * 0.24, s * 0.48, s * 0.48);
        break;
      }
      case "drop":
        dropPath(ctx, x + s * 0.06, y + s * 0.06, s * 0.88, s * 0.88, 0);
        break;
      case "bars-vertical":
        roundedRectPath(ctx, x + s * 0.14, y - 0.3, s * 0.72, s + 0.6, s * 0.34);
        ctx.fill();
        break;
      case "bars-horizontal":
        roundedRectPath(ctx, x + s * 0.03, y + s * 0.11, s * 0.94, s * 0.78, s * 0.30);
        ctx.fill();
        break;
      case "square":
      default:
        connectedModules.rect(x, y, s, s);
        break;
    }
  }

  function parseRotation(shapeId) {
    const m = String(shapeId || "").match(/^(.*)-(90|180|270)$/);
    return m ? { base: m[1], angle: Number(m[2]) } : { base: String(shapeId || "square"), angle: 0 };
  }

  function drawEyeBorder(ctx, shapeId, x, y, modSize, fillStyle) {
    const size = modSize * 7;
    const thickness = modSize;
    const { base, angle } = parseRotation(shapeId);
    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.strokeStyle = fillStyle;
    ctx.translate(x + size / 2, y + size / 2);
    if (angle) ctx.rotate((angle * Math.PI) / 180);
    const ox = -size / 2;
    const oy = -size / 2;

    if (base === "circle") {
      // Squircle de raio alto mantém visual circular sem perder o alinhamento 1:1:3:1:1 nos eixos
      roundedRectPath(ctx, ox + thickness * 0.5, oy + thickness * 0.5, size - thickness, size - thickness, modSize * 2.55);
      ctx.lineWidth = thickness;
      ctx.stroke();
    } else if (base === "rounded" || base === "extra-rounded") {
      const r = base === "extra-rounded" ? modSize * 2.0 : modSize * 1.25;
      roundedRectPath(ctx, ox + thickness * 0.5, oy + thickness * 0.5, size - thickness, size - thickness, r);
      ctx.lineWidth = thickness;
      ctx.stroke();
    } else if (base === "octagon") {
      // Apótema exata na borda do olho 7x7 para preservar a razão 1:1:3:1:1
      const apothem = size * 0.5 - thickness * 0.5;
      const r = apothem / Math.cos(Math.PI / 8);
      polygonPath(ctx, 0, 0, r, 8, Math.PI / 8);
      ctx.lineWidth = thickness;
      ctx.stroke();
    } else if (base === "drop" || base === "leaf") {
      const r1 = modSize * 2.2;
      const r2 = base === "leaf" ? modSize * 2.2 : modSize * 0.35;
      const bx = ox + thickness * 0.5;
      const by = oy + thickness * 0.5;
      const bw = size - thickness;
      ctx.beginPath();
      ctx.moveTo(bx + r2, by);
      ctx.lineTo(bx + bw - r1, by);
      ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r1);
      ctx.lineTo(bx + bw, by + bw - r2);
      ctx.quadraticCurveTo(bx + bw, by + bw, bx + bw - r2, by + bw);
      ctx.lineTo(bx + r1, by + bw);
      ctx.quadraticCurveTo(bx, by + bw, bx, by + bw - r1);
      ctx.lineTo(bx, by + r2);
      ctx.quadraticCurveTo(bx, by, bx + r2, by);
      ctx.closePath();
      ctx.lineWidth = thickness;
      ctx.stroke();
    } else {
      ctx.lineWidth = thickness;
      ctx.strokeRect(ox + thickness * 0.5, oy + thickness * 0.5, size - thickness, size - thickness);
    }
    ctx.restore();
  }

  function drawEyeCenter(ctx, shapeId, x, y, modSize, fillStyle) {
    const cx = x + modSize * 3.5;
    const cy = y + modSize * 3.5;
    const s = modSize * 3;
    const sx = cx - s / 2;
    const sy = cy - s / 2;
    const { base, angle } = parseRotation(shapeId);
    ctx.save();
    ctx.fillStyle = fillStyle;
    ctx.translate(cx, cy);
    if (angle) ctx.rotate((angle * Math.PI) / 180);
    ctx.translate(-cx, -cy);

    switch (base) {
      case "circle":
        // Squircle circular mantém visual redondo preservando a razão diagonal 1:1:3:1:1
        roundedRectPath(ctx, sx, sy, s, s, modSize * 0.98);
        ctx.fill();
        break;
      case "rounded":
        roundedRectPath(ctx, sx, sy, s, s, modSize * 0.85);
        ctx.fill();
        break;
      case "drop":
      case "leaf":
        ctx.beginPath();
        const r1 = modSize * 0.92;
        const r2 = base === "leaf" ? modSize * 0.92 : modSize * 0.2;
        ctx.moveTo(sx + r2, sy);
        ctx.lineTo(sx + s - r1, sy);
        ctx.quadraticCurveTo(sx + s, sy, sx + s, sy + r1);
        ctx.lineTo(sx + s, sy + s - r2);
        ctx.quadraticCurveTo(sx + s, sy + s, sx + s - r2, sy + s);
        ctx.lineTo(sx + r1, sy + s);
        ctx.quadraticCurveTo(sx, sy + s, sx, sy + s - r1);
        ctx.lineTo(sx, sy + r2);
        ctx.quadraticCurveTo(sx, sy, sx + r2, sy);
        ctx.closePath();
        ctx.fill();
        break;
      case "square":
      default:
        ctx.fillRect(sx, sy, s, s);
        break;
    }
    ctx.restore();
  }

  function drawProceduralBackground(ctx, bgId, x, y, w, h) {
    const bg = BACKGROUNDS.find((item) => item.id === bgId);
    if (!bg || !bg.id) return false;
    ctx.save();
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, bg.c1);
    grad.addColorStop(1, bg.c2);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = bg.accent;
    ctx.fillStyle = bg.accent;

    if (bg.id === "aqua-soft" || bg.id === "iridescent-silk" || bg.id === "pastel-minimal") {
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.arc(x + w * 0.22, y + h * 0.24, w * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.arc(x + w * 0.82, y + h * 0.78, w * 0.38, 0, Math.PI * 2);
      ctx.fill();
    } else if (bg.id === "topographic") {
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = Math.max(1.5, w * 0.004);
      for (let i = 1; i <= 7; i += 1) {
        ctx.beginPath();
        ctx.ellipse(x + w * 0.5, y + h * 0.5, w * 0.09 * i, h * 0.065 * i, 0.35, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (bg.id === "aurora-night" || bg.id === "warm-sunset") {
      ctx.globalAlpha = 0.28;
      const g2 = ctx.createRadialGradient(x + w * 0.72, y + h * 0.28, w * 0.04, x + w * 0.72, y + h * 0.28, w * 0.55);
      g2.addColorStop(0, bg.accent);
      g2.addColorStop(1, "transparent");
      ctx.fillStyle = g2;
      ctx.fillRect(x, y, w, h);
    } else if (bg.id === "tech-circuit") {
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = Math.max(1.5, w * 0.004);
      for (let i = 1; i <= 6; i += 1) {
        const pos = (w / 7) * i;
        ctx.beginPath();
        ctx.moveTo(x + pos, y);
        ctx.lineTo(x + pos, y + h * 0.35);
        ctx.lineTo(x + pos + w * 0.06, y + h * 0.45);
        ctx.lineTo(x + pos + w * 0.06, y + h);
        ctx.stroke();
      }
    } else if (bg.id === "geometric-cut" || bg.id === "botanical-glow") {
      ctx.globalAlpha = 0.16;
      polygonPath(ctx, x + w * 0.18, y + h * 0.8, w * 0.28, 6, 0.2);
      ctx.fill();
      polygonPath(ctx, x + w * 0.85, y + h * 0.2, w * 0.24, 6, 0.5);
      ctx.fill();
    } else if (bg.id === "paper-grain") {
      ctx.globalAlpha = 0.14;
      const step = Math.max(12, w / 28);
      for (let gx = x + step / 2; gx < x + w; gx += step) {
        for (let gy = y + step / 2; gy < y + h; gy += step) {
          ctx.fillRect(gx, gy, 1.5, 1.5);
        }
      }
    }
    ctx.restore();
    return true;
  }

  function computeLayoutGeometry(totalWidth, totalHeight, state, moduleCount) {
    const frameMeta = FRAMES.find((f) => f.id === state.frameShape) || FRAMES[0];
    const hasFrame = Boolean(state.frameShape);
    const hasTextBand = Boolean(hasFrame && frameMeta.hasText);
    const stroke = hasFrame ? clamp(state.frameStrokeWidth, 1, 10, 4) * (totalWidth / 420) : 0;
    const outerPad = hasFrame ? Math.max(stroke * 1.4, totalWidth * 0.038) : 0;
    const bandHeight = hasTextBand ? Math.max(totalHeight * 0.155, state.frameTextSize * (totalWidth / 340) * 1.55) : 0;

    const cardW = totalWidth - outerPad * 2;
    const cardH = totalHeight - outerPad * 2;
    const frameInset = state.frameShape === "frame-double" ? 1.8 : 1.1;
    const bubblePointer = state.frameShape === "frame-bubble" ? bandHeight * 0.2 : 0;
    const cardRadius = (state.rounded / 50) * Math.min(cardW, cardH) * 0.22;
    const frameRadius = hasFrame ? Math.min(cardW * 0.08, 36 * totalWidth / 420) : 0;
    const cornerInset = Math.max(cardRadius, frameRadius) * (1 - Math.SQRT1_2);
    const inset = Math.max(stroke * frameInset, cornerInset + stroke / 2);
    const qrAreaSize = Math.min(cardW, cardH - bandHeight - bubblePointer) - inset * 2;
    const qrBoxX = (totalWidth - qrAreaSize) / 2;
    let qrBoxY = (totalHeight - qrAreaSize) / 2;

    if (hasTextBand) {
      const isTop = state.frameShape === "frame-badge-top" || state.frameShape === "frame-pill-top";
      qrBoxY = isTop
        ? outerPad + bandHeight + (cardH - bandHeight - qrAreaSize) / 2
        : outerPad + (cardH - bandHeight - bubblePointer - qrAreaSize) / 2;
    }

    const quietModules = quietZoneModules(state);
    const moduleSize = qrAreaSize / (moduleCount + quietModules * 2);
    const marginPx = quietModules * moduleSize;
    const qrMatrixSize = moduleSize * moduleCount;
    const qrMatrixX = qrBoxX + marginPx;
    const qrMatrixY = qrBoxY + marginPx;

    return {
      totalWidth,
      totalHeight,
      frameMeta,
      hasFrame,
      hasTextBand,
      stroke,
      outerPad,
      bandHeight,
      cardRect: { x: outerPad, y: outerPad, w: cardW, h: cardH },
      qrBoxRect: { x: qrBoxX, y: qrBoxY, size: qrAreaSize },
      qrRect: { x: qrMatrixX, y: qrMatrixY, size: qrMatrixSize },
    };
  }

  function drawFrame(ctx, geom, state) {
    if (!geom.hasFrame) return;
    const { x, y, w, h } = geom.cardRect;
    const stroke = geom.stroke;
    const style = createCanvasStyle(ctx, state.frameColor, x, y, w, h);
    const shape = state.frameShape;
    const radius = Math.min(w * 0.08, 36 * (geom.totalWidth / 420));

    ctx.save();
    ctx.strokeStyle = style;
    ctx.fillStyle = style;
    ctx.lineWidth = stroke;

    if (shape === "frame-simple") {
      ctx.strokeRect(x, y, w, h);
    } else if (shape === "frame-rounded") {
      roundedRectPath(ctx, x, y, w, h, radius);
      ctx.stroke();
    } else if (shape === "frame-double") {
      roundedRectPath(ctx, x, y, w, h, radius);
      ctx.stroke();
      ctx.lineWidth = Math.max(1.5, stroke * 0.45);
      roundedRectPath(ctx, x + stroke * 1.4, y + stroke * 1.4, w - stroke * 2.8, h - stroke * 2.8, Math.max(4, radius - stroke));
      ctx.stroke();
    } else if (shape === "frame-corners") {
      const arm = w * 0.18;
      ctx.lineCap = "round";
      [
        [x, y, 1, 1],
        [x + w, y, -1, 1],
        [x + w, y + h, -1, -1],
        [x, y + h, 1, -1],
      ].forEach(([px, py, dx, dy]) => {
        ctx.beginPath();
        ctx.moveTo(px + dx * arm, py);
        ctx.lineTo(px, py);
        ctx.lineTo(px, py + dy * arm);
        ctx.stroke();
      });
    } else if (shape === "frame-noise") {
      roundedRectPath(ctx, x, y, w, h, radius);
      ctx.setLineDash([stroke * 1.2, stroke * 1.35]);
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (geom.hasTextBand) {
      const isTop = shape === "frame-badge-top" || shape === "frame-pill-top";
      const isPill = shape === "frame-pill-bottom" || shape === "frame-pill-top";
      const isTicket = shape === "frame-ticket";
      const isBubble = shape === "frame-bubble";
      const isCard = shape === "frame-card";
      const bandH = geom.bandHeight;
      const bandY = isTop ? y : y + h - bandH;

      if (isPill) {
        roundedRectPath(ctx, x, y, w, h, radius);
        ctx.stroke();
        const pillW = w * 0.76;
        const pillH = bandH * 0.72;
        const pillX = x + (w - pillW) / 2;
        const pillY = bandY + (bandH - pillH) / 2;
        roundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
        ctx.fill();
      } else if (isTicket) {
        roundedRectPath(ctx, x, y, w, h, radius * 0.6);
        ctx.stroke();
        ctx.fillRect(x, bandY, w, bandH);
        ctx.save();
        ctx.globalCompositeOperation = "destination-out";
        const notchR = stroke * 2.2;
        ctx.beginPath();
        ctx.arc(x, bandY, notchR, 0, Math.PI * 2);
        ctx.arc(x + w, bandY, notchR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        roundedRectPath(ctx, x, y, w, h, radius);
        ctx.stroke();
        ctx.save();
        roundedRectPath(ctx, x, y, w, h, radius);
        ctx.clip();
        ctx.fillRect(x, bandY, w, bandH);
        ctx.restore();
        if (isBubble) {
          ctx.beginPath();
          const midX = x + w / 2;
          ctx.moveTo(midX - bandH * 0.22, bandY);
          ctx.lineTo(midX + bandH * 0.22, bandY);
          ctx.lineTo(midX, bandY - bandH * 0.2);
          ctx.closePath();
          ctx.fill();
        }
        if (isCard) {
          ctx.fillRect(x + w * 0.2, y + stroke * 1.2, w * 0.6, stroke * 0.9);
        }
      }

      const label = (state.frameText || "PAGUE COM PIX").trim();
      if (label) {
        const fontPx = Math.min(bandH * 0.56, state.frameTextSize * (geom.totalWidth / 340));
        ctx.fillStyle = getContrastRatio("#FFFFFF", normalizeColor(state.frameColor).color1) >= 2.2 ? "#FFFFFF" : "#0B1220";
        ctx.font = `700 ${Math.round(fontPx)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, x + w / 2, bandY + bandH / 2 + 1, w * 0.86);
      }
    }
    ctx.restore();
  }

  async function renderToCanvas(canvas, payload, rawState, options = {}) {
    const state = normalizeState(rawState);
    const matrix = extractMatrix(payload);
    if (!matrix || !canvas) return null;

    const width = options.width || state.outputSize || 800;
    const frameMeta = FRAMES.find((f) => f.id === state.frameShape) || FRAMES[0];
    const height = frameMeta.hasText ? Math.round(width * 1.15) : width;

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);

    const geom = computeLayoutGeometry(width, height, state, matrix.count);
    const { qrBoxRect, qrRect, cardRect } = geom;

    // 1. Fundo
    if (!state.backgroundTransparent) {
      ctx.save();
      const cardR = (state.rounded / 50) * Math.min(cardRect.w, cardRect.h) * 0.22;
      if (cardR > 0) {
        roundedRectPath(ctx, cardRect.x, cardRect.y, cardRect.w, cardRect.h, cardR);
        ctx.clip();
      }
      ctx.fillStyle = createCanvasStyle(ctx, state.backgroundColor, 0, 0, width, height);
      ctx.fillRect(0, 0, width, height);

      if (state.backgroundImage?.data) {
        const bgImg = await loadImage(state.backgroundImage.data);
        if (bgImg) {
          const coverScale = Math.max(width / bgImg.naturalWidth, height / bgImg.naturalHeight);
          const dw = bgImg.naturalWidth * coverScale;
          const dh = bgImg.naturalHeight * coverScale;
          ctx.drawImage(bgImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
        }
      } else if (state.backgroundImage?.name) {
        drawProceduralBackground(ctx, state.backgroundImage.name, 0, 0, width, height);
      }

      if ((state.backgroundImage?.data || state.backgroundImage?.name) && state.backgroundFillOpacity > 0) {
        ctx.save();
        ctx.globalAlpha = state.backgroundFillOpacity;
        ctx.fillStyle = createCanvasStyle(ctx, state.backgroundFillColor, 0, 0, width, height);
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      ctx.restore();
    }

    // 2. Imagem em camada traseira (Atrás dos pontos)
    let logoImg = null;
    let logoPlacement = null;
    if (state.image?.data) {
      logoImg = await loadImage(state.image.data);
      const naturalRatio = logoImg && logoImg.naturalHeight ? logoImg.naturalWidth / logoImg.naturalHeight : 1;
      if (logoImg) logoPlacement = computeLogoPlacement(matrix, state, qrRect, naturalRatio);
      if (logoImg && logoPlacement && !logoPlacement.isForeground) {
        ctx.save();
        ctx.globalAlpha = 0.24;
        ctx.drawImage(logoImg, logoPlacement.drawX, logoPlacement.drawY, logoPlacement.drawW, logoPlacement.drawH);
        ctx.restore();
      }
    }

    // 3. Fundo protetor dos 3 olhos (quando há fundo artístico ou logo atrás)
    const modSize = qrRect.size / matrix.count;
    const hasVisualBg =
      !state.backgroundTransparent && Boolean(state.backgroundImage?.data || state.backgroundImage?.name) ||
      Boolean(logoPlacement && !logoPlacement.isForeground);
    if (hasVisualBg && state.drawEyeBackgrounds) {
      ctx.save();
      ctx.fillStyle = state.backgroundTransparent ? "#FFFFFF" : normalizeColor(state.backgroundColor).color1;
      const eyePositions = [
        [0, 0],
        [0, matrix.count - 7],
        [matrix.count - 7, 0],
      ];
      eyePositions.forEach(([er, ec]) => {
        const ex = qrRect.x + ec * modSize - modSize * 0.6;
        const ey = qrRect.y + er * modSize - modSize * 0.6;
        const es = modSize * 8.2;
        roundedRectPath(ctx, ex, ey, es, es, modSize * 1.1);
        ctx.fill();
      });
      ctx.restore();
    }

    // 4. Pontos do QR (Corpo)
    const dotsFill = createCanvasStyle(ctx, state.dotsColor, qrRect.x, qrRect.y, qrRect.size, qrRect.size);
    const bgDotFill = state.backgroundTransparent ? "rgba(255,255,255,0.65)" : normalizeColor(state.backgroundColor).color1;
    // Pintar módulos unidos de uma vez evita frestas claras pela suavização de bordas.
    const connectedModules = new Path2D();
    const roundedPaths = [];

    ctx.save();
    for (let r = 0; r < matrix.count; r += 1) {
      for (let c = 0; c < matrix.count; c += 1) {
        if (matrix.isEyeArea(r, c)) continue;

        const mx = qrRect.x + c * modSize;
        const my = qrRect.y + r * modSize;

        if (matrix.isDark(r, c)) {
          ctx.fillStyle = dotsFill;
          drawDotShape(ctx, matrix.isReference(r, c) ? "square" : state.dotsShape, mx, my, modSize, matrix, r, c, connectedModules, roundedPaths);
        } else if (hasVisualBg && matrix.isReference(r, c)) {
          ctx.fillStyle = bgDotFill;
          ctx.fillRect(mx, my, modSize, modSize);
        } else if (hasVisualBg && state.drawBackgroundDots && state.backgroundDotsOpacity > 0) {
          ctx.save();
          ctx.globalAlpha = state.backgroundDotsOpacity * 0.45;
          ctx.fillStyle = bgDotFill;
          ctx.beginPath();
          ctx.arc(mx + modSize / 2, my + modSize / 2, modSize * 0.24, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
    if (roundedPaths.length) connectedModules.addPath(new Path2D(roundedPaths.join("")));
    ctx.fillStyle = dotsFill;
    ctx.fill(connectedModules);
    ctx.restore();

    // 5. Os 3 olhos (pontos de referência)
    const eyes = [
      { eye: state.eye1, r: 0, c: 0 }, // Superior esquerdo
      { eye: state.eye2, r: matrix.count - 7, c: 0 }, // Inferior esquerdo
      { eye: state.eye3, r: 0, c: matrix.count - 7 }, // Superior direito
    ];
    eyes.forEach(({ eye, r, c }) => {
      const ex = qrRect.x + c * modSize;
      const ey = qrRect.y + r * modSize;
      const borderFill = state.sameColorsForEyes
        ? dotsFill
        : createCanvasStyle(ctx, eye.colorBorder, ex, ey, modSize * 7, modSize * 7);
      const centerFill = state.sameColorsForEyes
        ? dotsFill
        : createCanvasStyle(ctx, eye.color, ex + modSize * 2, ey + modSize * 2, modSize * 3, modSize * 3);
      drawEyeBorder(ctx, eye.shapeBorder, ex, ey, modSize, borderFill);
      drawEyeCenter(ctx, eye.shape, ex, ey, modSize, centerFill);
    });

    // 6. Logo na camada frontal (estritamente dentro da zona segura entre as referências laterais)
    if (logoImg && logoPlacement && logoPlacement.isForeground) {
      ctx.save();
      if (state.image.hideBackgroundDots) {
        const bgHex = state.backgroundTransparent ? "#FFFFFF" : normalizeColor(state.backgroundColor).color1;
        ctx.fillStyle = bgHex;
        roundedRectPath(
          ctx,
          logoPlacement.clearX,
          logoPlacement.clearY,
          logoPlacement.clearW,
          logoPlacement.clearH,
          Math.min(14, logoPlacement.clearW * 0.14),
        );
        ctx.fill();
      }
      ctx.drawImage(logoImg, logoPlacement.drawX, logoPlacement.drawY, logoPlacement.drawW, logoPlacement.drawH);
      ctx.restore();
    }

    // 7. Moldura
    drawFrame(ctx, geom, state);

    ctx.beginPath();
    ctx.rect(qrBoxRect.x, qrBoxRect.y, qrBoxRect.size, qrBoxRect.size);
    ctx.rect(qrRect.x, qrRect.y, qrRect.size, qrRect.size);
    ctx.fillStyle = state.backgroundColor.color1;
    ctx.fill("evenodd");

    return { matrix, geom, logoPlacement, width, height };
  }

  function drawSafeGuide(canvas, { matrix, geom: { qrRect } }) {
    const ctx = canvas.getContext("2d");
    const modSize = qrRect.size / matrix.count;
    const safeX = qrRect.x + 8 * modSize;
    const safeY = qrRect.y + 8 * modSize;
    const safeSpan = (matrix.count - 16) * modSize;
    ctx.save();
    ctx.fillStyle = "rgba(14, 165, 233, 0.12)";
    ctx.fillRect(safeX, safeY, safeSpan, safeSpan);
    ctx.strokeStyle = "#0284C7";
    ctx.lineWidth = Math.max(2.5, canvas.width * 0.005);
    ctx.setLineDash([8, 5]);
    ctx.strokeRect(safeX, safeY, safeSpan, safeSpan);
    ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(225, 29, 72, 0.85)";
    ctx.lineWidth = Math.max(2, canvas.width * 0.004);
    ctx.beginPath();
    ctx.moveTo(safeX, qrRect.y);
    ctx.lineTo(safeX, qrRect.y + qrRect.size);
    ctx.moveTo(safeX + safeSpan, qrRect.y);
    ctx.lineTo(safeX + safeSpan, qrRect.y + qrRect.size);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------------------------------------------ *
   * Exportação vetorial (SVG) + Download PNG / JPG / SVG
   * ------------------------------------------------------------------ */

  async function renderToSvgString(payload, rawState, size = 1024) {
    // Gera um canvas em alta resolução e também embute matriz vetorial para SVG nítido.
    const state = normalizeState(rawState);
    const matrix = extractMatrix(payload);
    if (!matrix) return "";
    const frameMeta = FRAMES.find((f) => f.id === state.frameShape) || FRAMES[0];
    const width = size;
    const height = frameMeta.hasText ? Math.round(size * 1.15) : size;
    const geom = computeLayoutGeometry(width, height, state, matrix.count);
    const { qrBoxRect, qrRect } = geom;
    const modSize = qrRect.size / matrix.count;
    const dotsCol = normalizeColor(state.dotsColor);

    const defs = [];
    const buildSvgGrad = (id, col) => {
      const c = normalizeColor(col);
      if (c.type === "Solid") return c.color1;
      if (c.type === "Radial") {
        defs.push(`<radialGradient id="${id}" cx="50%" cy="50%" r="65%"><stop offset="0%" stop-color="${c.color1}"/><stop offset="100%" stop-color="${c.color2}"/></radialGradient>`);
      } else {
        const coords =
          c.angle === "Vertical" ? 'x1="0%" y1="0%" x2="0%" y2="100%"'
            : c.angle === "Diagonal" ? 'x1="0%" y1="0%" x2="100%" y2="100%"'
              : 'x1="0%" y1="0%" x2="100%" y2="0%"';
        defs.push(`<linearGradient id="${id}" ${coords}><stop offset="0%" stop-color="${c.color1}"/><stop offset="100%" stop-color="${c.color2}"/></linearGradient>`);
      }
      return `url(#${id})`;
    };

    const dotsFill = buildSvgGrad("dotsGrad", dotsCol);
    const bgFill = state.backgroundTransparent ? "none" : buildSvgGrad("bgGrad", state.backgroundColor);

    const standardDots = ["square", "dots", "dots-small", "rounded", "extra-rounded"].includes(state.dotsShape);
    const standardEyes =
      !state.customEyes &&
      state.sameColorsForEyes &&
      state.eye1.shape === "square" &&
      state.eye1.shapeBorder === "square";
    const hasCustomArt = Boolean(
      state.frameShape ||
        state.backgroundImage?.data ||
        state.backgroundImage?.name ||
        state.image?.data ||
        !standardDots ||
        !standardEyes,
    );
    if (hasCustomArt) {
      const hiRes = Math.max(width, 1440);
      const hiHeight = frameMeta.hasText ? Math.round(hiRes * 1.15) : hiRes;
      const hiCanvas = document.createElement("canvas");
      await renderToCanvas(hiCanvas, payload, state, { width: hiRes });
      const pngDataUrl = hiCanvas.toDataURL("image/png");
      return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${hiRes} ${hiHeight}">\n  <image href="${pngDataUrl}" width="${hiRes}" height="${hiHeight}"/>\n</svg>`;
    }

    const parts = [];
    if (!state.backgroundTransparent) {
      const rx = (state.rounded / 50) * Math.min(width, height) * 0.22;
      parts.push(`<rect width="${width}" height="${height}" rx="${rx.toFixed(1)}" fill="${bgFill}"/>`);
    }

    const svgSquare = ({ x, y, size }) => `M${x},${y}h${size}v${size}h-${size}Z`;
    parts.push(`<path fill="${state.backgroundColor.color1}" fill-rule="evenodd" d="${svgSquare(qrBoxRect)}${svgSquare(qrRect)}"/>`);

    const dotPaths = [];
    const modulePaths = [];
    for (let r = 0; r < matrix.count; r += 1) {
      for (let c = 0; c < matrix.count; c += 1) {
        if (!matrix.isDark(r, c)) continue;
        const shape = matrix.isEyeArea(r, c) || matrix.isReference(r, c) ? "square" : state.dotsShape;
        if (shape === "dots" || shape === "dots-small") {
          const rad = (modSize * (shape === "dots" ? 0.495 : 0.40)).toFixed(2);
          const cx = (qrRect.x + (c + 0.5) * modSize).toFixed(2);
          const cy = (qrRect.y + (r + 0.5) * modSize).toFixed(2);
          dotPaths.push(`<circle cx="${cx}" cy="${cy}" r="${rad}"/>`);
        } else if (shape === "rounded") {
          const rad = (modSize * 0.28).toFixed(2);
          const insetX = (qrRect.x + (c + 0.04) * modSize).toFixed(2);
          const insetY = (qrRect.y + (r + 0.04) * modSize).toFixed(2);
          const span = (modSize * 0.92).toFixed(2);
          dotPaths.push(`<rect x="${insetX}" y="${insetY}" width="${span}" height="${span}" rx="${rad}"/>`);
        } else {
          const x = qrRect.x + c * modSize;
          const y = qrRect.y + r * modSize;
          modulePaths.push(shape === "extra-rounded"
            ? extraRoundedModulePath(matrix, r, c, x, y, modSize)
            : svgSquare({ x, y, size: modSize }));
        }
      }
    }

    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">\n  <defs>${defs.join("")}</defs>\n  ${parts.join("\n  ")}\n  <g fill="${dotsFill}"><path d="${modulePaths.join("")}"/>${dotPaths.join("")}</g>\n</svg>`;
  }

  async function downloadQRCode(payload, rawState, { name = "pix-brcode", format = "png" } = {}) {
    const state = normalizeState(rawState);
    const fmt = ["png", "jpg", "svg"].includes(format) ? format : "png";
    const size = clamp(state.outputSize, 400, 2048, 1024);

    if (fmt === "svg") {
      const svg = await renderToSvgString(payload, state, size);
      const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${name}.svg`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }

    const canvas = document.createElement("canvas");
    await renderToCanvas(canvas, payload, state, { width: size });
    if (fmt === "jpg") {
      const ctx = canvas.getContext("2d");
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    const mime = fmt === "jpg" ? "image/jpeg" : "image/png";
    const dataUrl = canvas.toDataURL(mime, 0.96);
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `${name}.${fmt}`;
    link.click();
  }

  global.PixQrEngine = Object.freeze({
    SCHEMA_VERSION,
    ERROR_CORRECTION_LEVEL,
    FRAMES,
    DOT_SHAPES,
    EYE_CENTER_SHAPES,
    EYE_BORDER_SHAPES,
    BACKGROUNDS,
    LOGOS,
    MODELS,
    solidColor,
    normalizeColor,
    defaultEye,
    createDefaultState,
    normalizeState,
    extractMatrix,
    computeLogoPlacement,
    quietZoneModules,

    getContrastRatio,
    renderToCanvas,
    drawSafeGuide,
    renderToSvgString,
    downloadQRCode,
  });
})(window);
