(() => {
  const workbench = document.querySelector('#bancada');
  const tabs = workbench.querySelector('.workbench__tabs');
  const buttons = [...tabs.querySelectorAll('button')];
  const panels = buttons.map(button => document.getElementById(button.getAttribute('aria-controls')));
  const writingText = workbench.querySelector('#escrita-texto');
  const writingCount = workbench.querySelector('#escrita-contagem');
  const example = writingText.value;
  let writing;

  writingText.addEventListener('input', () => {
    writingCount.textContent = writingText.value.length + ' / ' + writingText.maxLength;
  });
  writingText.addEventListener('focus', () => {
    if (writingText.value !== example) return;
    writingText.value = '';
    writingText.dispatchEvent(new Event('input', { bubbles: true }));
  }, { once: true });

  const route = workbench.querySelector('#rota-progresso');
  const play = workbench.querySelector('[data-route-play]');
  const scene = workbench.querySelector('.demo-route__scene');
  const track = workbench.querySelector('#demo-route-track');
  const progress = workbench.querySelector('.demo-route__progress');
  const marker = workbench.querySelector('.demo-route__marker');
  const distance = workbench.querySelector('[data-route-distance]');
  const routeValue = panels[0].querySelector('[data-demo-value]');
  const formatter = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const map = track.ownerSVGElement.viewBox.baseVal;
  const routeLength = track.getTotalLength();
  const totalDistance = Number(distance.dataset.total);
  const totalLabel = formatter.format(totalDistance);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const duration = 16000;
  let playbackFrame = 0;
  let position = Number(route.value);
  let lastReadout = -1;
  let lastMarkerRadius;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function ease(value, start, end) {
    const t = clamp((value - start) / (end - start), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function routePoint(percent) {
    return track.getPointAtLength(routeLength * clamp(percent / 100, 0, 1));
  }

  function renderCamera(percent) {
    if (reducedMotion.matches) {
      scene.style.transform = '';
      marker.setAttribute('r', '6');
      lastMarkerRadius = undefined;
      return;
    }

    // Open wide, follow with a look ahead, then turn over the final stretch.
    const follow = ease(percent, 4, 24) * (1 - ease(percent, 84, 100));
    const turn = ease(percent, 57, 70) * (1 - ease(percent, 78, 97));
    const angle = turn * (0.52 - 0.034 * (percent - 67));
    const ahead = routePoint(percent + 3);
    const midpointX = map.width / 2;
    const midpointY = map.height / 2;
    const zoom = 1 + 1.2 * follow + 0.55 * turn;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    // Clamp the camera in map coordinates so rotated corners stay on the image.
    const halfWidth = (midpointX * Math.abs(cos) + midpointY * Math.abs(sin)) / zoom;
    const halfHeight = (midpointX * Math.abs(sin) + midpointY * Math.abs(cos)) / zoom;
    const centerX = clamp(midpointX + (ahead.x - midpointX) * follow, halfWidth, map.width - halfWidth);
    const centerY = clamp(midpointY + (ahead.y - midpointY) * follow, halfHeight, map.height - halfHeight);
    const dx = (midpointX - centerX) * zoom;
    const dy = (midpointY - centerY) * zoom;
    const x = (dx * cos - dy * sin) / map.width * 100;
    const y = (dx * sin + dy * cos) / map.height * 100;
    scene.style.transform = 'translate(' + x + '%, ' + y + '%) rotate(' + angle + 'rad) scale(' + zoom + ')';

    const radius = (6 / zoom).toFixed(2);
    if (radius !== lastMarkerRadius) {
      marker.setAttribute('r', radius);
      lastMarkerRadius = radius;
    }
  }

  function renderRoute(percent) {
    const point = routePoint(percent);
    progress.style.strokeDasharray = percent + ' 100';
    progress.toggleAttribute('hidden', percent === 0);
    marker.setAttribute('cx', point.x);
    marker.setAttribute('cy', point.y);
    renderCamera(percent);

    const current = Math.round(percent);
    if (current === lastReadout) return;
    lastReadout = current;
    const traveled = formatter.format(totalDistance * current / 100);
    route.value = current;
    distance.textContent = traveled + ' / ' + totalLabel + ' km';
    route.setAttribute('aria-valuetext', current + '% do trajeto, ' + traveled + ' de ' + totalLabel + ' quilômetros');
    routeValue.textContent = current + '%';
  }

  function pauseRoute() {
    if (playbackFrame) cancelAnimationFrame(playbackFrame);
    playbackFrame = 0;
    play.textContent = position === 100 ? 'Rever rota' : 'Reproduzir';
  }

  play.addEventListener('click', () => {
    if (playbackFrame) { pauseRoute(); return; }
    const origin = position === 100 ? 0 : position;
    const started = performance.now();
    play.textContent = 'Pausar';
    function advance(now) {
      position = Math.min(100, origin + (now - started) / duration * 100);
      renderRoute(position);
      if (position < 100) playbackFrame = requestAnimationFrame(advance);
      else pauseRoute();
    }
    playbackFrame = requestAnimationFrame(advance);
  });

  route.addEventListener('input', () => {
    position = Number(route.value);
    pauseRoute();
    renderRoute(position);
  });
  reducedMotion.addEventListener('change', () => renderRoute(position));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseRoute(); });
  renderRoute(position);
  marker.removeAttribute('hidden');
  workbench.querySelector('[data-demo-control]').hidden = false;

  async function preparePhoto(file, limit, square = false) {
    const bitmap = await createImageBitmap(file);
    try {
      const sourceWidth = square ? Math.min(bitmap.width, bitmap.height) : bitmap.width;
      const sourceHeight = square ? sourceWidth : bitmap.height;
      const scale = Math.min(1, limit / Math.max(sourceWidth, sourceHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sourceWidth * scale));
      canvas.height = Math.max(1, Math.round(sourceHeight * scale));
      canvas.getContext('2d').drawImage(bitmap, (bitmap.width - sourceWidth) / 2,
        (bitmap.height - sourceHeight) / 2, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/webp', 0.9);
    } finally {
      bitmap.close();
    }
  }

  function connectPhotoPicker(choose, input, feedback, onPhoto, limit, square) {
    let selection = 0;
    choose.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      const revision = ++selection;
      feedback.hidden = true;
      try {
        const data = await preparePhoto(file, limit, square);
        if (revision === selection) onPhoto(data);
      } catch {
        if (revision !== selection) return;
        feedback.textContent = 'Não consegui abrir essa foto. Escolha uma imagem PNG, JPEG ou WebP.';
        feedback.hidden = false;
      }
    });
  }

  const asciiImage = workbench.querySelector('[data-ascii-image]');
  const asciiControl = workbench.querySelector('#ascii-detalhe');
  const asciiMode = workbench.querySelector('#ascii-modo');
  const asciiColor = workbench.querySelector('#ascii-colorido');
  const asciiArt = workbench.querySelector('[data-ascii-art]');
  const asciiDisplay = asciiArt.parentElement;
  const asciiFeedback = workbench.querySelector('[data-ascii-feedback]');
  const asciiValue = panels[1].querySelector('[data-demo-value]');
  const asciiEnlarge = workbench.querySelector('[data-ascii-enlarge]');
  const asciiDialog = document.querySelector('[data-ascii-dialog]');
  const asciiLarge = asciiDialog.querySelector('[data-ascii-large]');
  const ramps = {
    standard: ' .:-=+*#%@',
    detailed: " .'\x60^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLOQ0OZmwqpdbkhao*#MW&8%B@$",
    blocks: ' ░▒▓█',
    simple: ' .-+*#',
    binary: ' 01',
  };
  const brailleBits = [[1, 8], [2, 16], [4, 32], [64, 128]];

  function fitAsciiPreview() {
    if (!asciiDisplay.clientWidth || !asciiArt.offsetWidth || !asciiArt.offsetHeight) return;
    // Measure the rendered glyphs, including fallback fonts for Braille and blocks.
    const width = (asciiDisplay.clientWidth - 12) / asciiArt.offsetWidth;
    const height = (asciiDisplay.clientHeight - 12) / asciiArt.offsetHeight;
    asciiArt.style.setProperty('--ascii-fit', Math.max(0, Math.min(1.25, width, height)));
  }

  function asciiGrid(context, braille) {
    const style = getComputedStyle(asciiArt);
    context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    const glyph = braille ? '⣿' : asciiMode.value === 'blocks' ? '█' : 'M';
    const cellRatio = context.measureText(glyph).width / parseFloat(style.lineHeight);
    const rowsPerColumn = asciiImage.naturalHeight / asciiImage.naturalWidth * cellRatio;
    const requested = Number(asciiControl.value);
    const columns = Math.max(1, Math.min(requested, Math.floor(Number(asciiControl.max) / rowsPerColumn)));
    const rows = Math.max(1, Math.min(Number(asciiControl.max), Math.round(columns * rowsPerColumn)));
    return { columns, rows };
  }

  function renderAscii() {
    if (!asciiImage.complete || !asciiImage.naturalWidth) return;
    const braille = asciiMode.value === 'braille';
    const ramp = ramps[asciiMode.value];
    const canvas = document.createElement('canvas');

    try {
      const context = canvas.getContext('2d');
      const { columns, rows } = asciiGrid(context, braille);
      canvas.width = columns * (braille ? 2 : 1);
      canvas.height = rows * (braille ? 4 : 1);
      context.drawImage(asciiImage, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const lines = [];

      function lightness(x, y) {
        const offset = (y * canvas.width + x) * 4;
        const luma = pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722;
        return Math.max(0, Math.min(1, (luma / 255 - 0.06) * 1.18)) * pixels[offset + 3] / 255;
      }

      for (let row = 0; row < rows; row++) {
        let line = '';
        for (let column = 0; column < columns; column++) {
          if (!braille) {
            line += ramp[Math.round(lightness(column, row) * (ramp.length - 1))];
            continue;
          }
          let bits = 0;
          for (let dy = 0; dy < 4; dy++) {
            for (let dx = 0; dx < 2; dx++) {
              if (lightness(column * 2 + dx, row * 4 + dy) > 0.19 + ((dx + dy) % 2) * 0.12) {
                bits |= brailleBits[dy][dx];
              }
            }
          }
          line += String.fromCharCode(0x2800 + bits);
        }
        lines.push(line);
      }

      if (asciiColor.checked) {
        const colored = document.createDocumentFragment();
        for (const [row, line] of lines.entries()) {
          let run = '';
          let color = '';
          function appendRun() {
            if (!run) return;
            if (!color) { colored.append(run); return; }
            const span = document.createElement('span');
            span.style.color = color;
            span.textContent = run;
            colored.append(span);
          }
          for (let column = 0; column < columns; column++) {
            const glyph = line[column];
            const x = braille ? column * 2 + 1 : column;
            const y = braille ? row * 4 + 2 : row;
            const offset = (y * canvas.width + x) * 4;
            const tone = channel => Math.min(255, Math.round(pixels[offset + channel] / 16) * 16);
            const next = glyph === ' ' || glyph === '\u2800' ? '' :
              'rgb(' + tone(0) + ' ' + tone(1) + ' ' + tone(2) + ')';
            if (next !== color) { appendRun(); run = ''; color = next; }
            run += glyph;
          }
          appendRun();
          if (row < rows - 1) colored.append('\n');
        }
        asciiArt.replaceChildren(colored);
      } else {
        asciiArt.textContent = lines.join('\n');
      }
      asciiDisplay.setAttribute('aria-label', asciiImage.alt + ' convertida em ' + asciiMode.options[asciiMode.selectedIndex].textContent);
      const description = columns + ' colunas';
      asciiValue.textContent = description;
      asciiControl.setAttribute('aria-valuetext', description + ' por ' + rows + ' linhas');
      asciiEnlarge.hidden = typeof asciiDialog.showModal !== 'function';
      asciiFeedback.hidden = true;
      fitAsciiPreview();
    } catch {
      showAsciiError();
    }
  }

  function showAsciiError() {
    asciiFeedback.textContent = 'Não foi possível converter a imagem. Tente outra foto.';
    asciiFeedback.hidden = false;
  }

  asciiImage.addEventListener('load', renderAscii);
  asciiImage.addEventListener('error', showAsciiError);
  asciiControl.addEventListener('input', renderAscii);
  asciiMode.addEventListener('change', renderAscii);
  asciiColor.addEventListener('change', renderAscii);
  new ResizeObserver(fitAsciiPreview).observe(asciiDisplay);
  document.fonts?.ready.then(() => { if (!panels[1].hidden) renderAscii(); });
  asciiEnlarge.addEventListener('click', () => {
    const content = document.createRange();
    content.selectNodeContents(asciiArt);
    asciiLarge.replaceChildren(content.cloneContents());
    asciiDialog.showModal();
    const scroll = asciiLarge.parentElement;
    scroll.scrollLeft = scroll.scrollTop = 0;
  });
  connectPhotoPicker(workbench.querySelector('[data-ascii-choose]'), workbench.querySelector('[data-ascii-file]'),
    asciiFeedback, data => { asciiImage.alt = 'Imagem escolhida'; asciiImage.src = data; }, 560);

  const pixValue = workbench.querySelector('#pix-valor');
  const pixKey = workbench.querySelector('#pix-chave-demo');
  const pixPalette = workbench.querySelector('#pix-paleta');
  const pixLogo = workbench.querySelector('[data-pix-use-logo]');
  const qrPreview = workbench.querySelector('[data-demo-qr]');
  const pixFeedback = workbench.querySelector('[data-pix-feedback]');
  const pixAmountLabel = workbench.querySelector('[data-pix-amount]');
  const pixKeyLabel = workbench.querySelector('[data-pix-key-label]');
  const palettes = {
    lima: { ink: '#27320d', paper: '#ecffc1' },
    azul: { ink: '#0c2a49', paper: '#cfefff' },
    classico: { ink: '#111111', paper: '#ffffff' },
  };
  let logoData = riqBenchSamples.logo;
  let qrLibrary;
  let pixVersion = 0;

  function loadQrLibrary() {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'js/vendor/qr-code-styling-1.9.2.js';
      script.onload = () => window.QRCodeStyling ? resolve(window.QRCodeStyling) : reject();
      script.onerror = reject;
      document.head.append(script);
    });
  }

  async function renderPix() {
    const revision = ++pixVersion;
    if (!qrPreview.firstChild) {
      pixFeedback.textContent = 'Preparando o QR…';
      pixFeedback.hidden = false;
    }

    try {
      qrLibrary ??= loadQrLibrary();
      const QRCodeStyling = await qrLibrary;
      if (revision !== pixVersion) return;
      const value = pixValue.value ? Number(pixValue.value).toFixed(2) : 'LIVRE';
      const bankKeyType = pixKey.value.toUpperCase();
      const amount = pixValue.value ? pixValue.selectedOptions[0].textContent : 'Valor livre';
      const type = pixKey.selectedOptions[0].textContent;
      const { ink, paper } = palettes[pixPalette.value];

      const qr = new QRCodeStyling({
        width: 320,
        height: 320,
        type: 'canvas',
        margin: 36,
        data: 'RIQ DEMO | ' + bankKeyType + ' | BRL ' + value,
        image: pixLogo.checked ? logoData : '',
        qrOptions: { errorCorrectionLevel: 'H' },
        dotsOptions: { color: ink, type: 'square' },
        cornersSquareOptions: { color: ink, type: 'square' },
        cornersDotOptions: { color: ink, type: 'square' },
        backgroundOptions: { color: paper },
        imageOptions: { hideBackgroundDots: true, imageSize: 0.22, margin: 3 },
      });

      await qr.getRawData('png');
      if (revision !== pixVersion) return;
      qrPreview.replaceChildren();
      qr.append(qrPreview);
      qrPreview.setAttribute('aria-label', 'QR de demonstração para ' + amount + ', chave ' + type);
      pixAmountLabel.textContent = amount;
      pixKeyLabel.textContent = 'Chave ' + type;
      pixFeedback.hidden = true;
    } catch {
      if (revision !== pixVersion) return;
      qrLibrary = undefined;
      pixFeedback.textContent = 'Não foi possível gerar o QR. Tente outra foto ou abra o gerador.';
      pixFeedback.hidden = false;
    }
  }

  for (const control of [pixValue, pixKey, pixPalette, pixLogo]) control.addEventListener('change', renderPix);
  connectPhotoPicker(workbench.querySelector('[data-pix-choose]'), workbench.querySelector('[data-pix-file]'),
    workbench.querySelector('[data-pix-file-feedback]'),
    data => { logoData = data; pixLogo.checked = true; renderPix(); }, 140, true);

  function selectTab(index, focus = false) {
    buttons.forEach((button, at) => {
      const selected = at === index;
      button.setAttribute('aria-selected', String(selected));
      button.tabIndex = selected ? 0 : -1;
      panels[at].hidden = !selected;
    });
    if (index !== 0) pauseRoute();
    if (index === 1 && !asciiImage.hasAttribute('src')) asciiImage.src = riqBenchSamples.ascii;
    if (index === 2 && !qrPreview.firstChild) renderPix();
    if (panels[index].id === 'demo-escrita') {
      writing ??= import('./workbench-writing.mjs').catch(() => {
        writing = undefined;
        workbench.querySelector('[data-writing-status]').textContent =
          'Abra a home pelo servidor local para testar a escrita aqui.';
      });
    }
    if (focus) buttons[index].focus();
  }

  function panelFromHash() {
    return panels.findIndex(panel => '#' + panel.id === location.hash);
  }

  tabs.setAttribute('role', 'tablist');
  buttons.forEach((button, index) => {
    button.setAttribute('role', 'tab');
    panels[index].setAttribute('role', 'tabpanel');
    button.addEventListener('click', () => selectTab(index));
    button.addEventListener('keydown', event => {
      let next;
      switch (event.key) {
        case 'ArrowLeft': next = (index + buttons.length - 1) % buttons.length; break;
        case 'ArrowRight': next = (index + 1) % buttons.length; break;
        case 'Home': next = 0; break;
        case 'End': next = buttons.length - 1; break;
        default: return;
      }
      event.preventDefault();
      selectTab(next, true);
    });
  });

  selectTab(Math.max(0, panelFromHash()));
  tabs.hidden = false;

  window.addEventListener('hashchange', () => {
    const index = panelFromHash();
    if (index < 0) return;
    selectTab(index);
    workbench.scrollIntoView({ block: 'start' });
  });
})();
