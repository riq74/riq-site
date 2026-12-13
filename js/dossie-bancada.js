(() => {
  const core = window.DossieCore;
  if (!core) return;

  const press = (buttons, active) => buttons.forEach(button => button.setAttribute('aria-pressed', String(button === active)));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function row(term, ...content) {
    const wrap = el('div');
    const dd = el('dd');
    dd.append(...content);
    wrap.append(el('dt', '', term), dd);
    return wrap;
  }

  function mark(state) {
    const node = el('span', 'state-mark state-mark--' + state);
    node.setAttribute('aria-hidden', 'true');
    return node;
  }

  function setupLab(name, init) {
    const lab = document.querySelector('[data-lab="' + name + '"]');
    if (!lab) return;
    lab.querySelector('[data-lab-ui]').hidden = false;
    lab.querySelector('[data-lab-nojs]').hidden = true;
    const reset = init(lab);
    lab.querySelector('[data-lab-reset]').addEventListener('click', reset);
  }

  /* -------------------------------------------------------------- domínios -- */
  setupLab('dominios', lab => {
    const reference = 'lojaficticia.invalid';
    const samples = [
      ['Controle', 'lojaficticia.invalid'],
      ['Maiúsculas', 'LojaFicticia.invalid'],
      ['Letras trocadas', 'lojaficitcia.invalid'],
      ['Dígito no lugar de letra', 'l0jaficticia.invalid'],
      ['Acento', 'lojafictícia.invalid'],
      ['Alfabeto misto', 'lojafict\u0456cia.invalid'],
      ['Nome no subdomínio', 'lojaficticia.acesso-seguro.invalid'],
      ['Entrada inválida', 'lojaficticia..invalid'],
    ];
    const list = lab.querySelector('[data-domain-samples]');
    const out = lab.querySelector('[data-domain-out]');

    const buttons = samples.map(([label, text]) => {
      const button = el('button', 'sample');
      button.type = 'button';
      button.append(el('span', 'sample__label', label), el('span', 'sample__text', text));
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => render(button, text));
      list.append(button);
      return button;
    });

    function spelled(text) {
      const wrap = el('code', 'spelled');
      const odd = [];
      for (const char of text) {
        if (/[^\x20-\x7e]/.test(char)) {
          const code = 'U+' + char.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
          const script = core.scriptsOf(char)[0] || 'outro';
          const flagged = el('mark', 'spelled__odd', char);
          flagged.title = code + ', ' + script;
          wrap.append(flagged);
          odd.push(char + ' ' + code + ' (' + script + ')');
        } else {
          wrap.append(char);
        }
      }
      return { wrap, odd };
    }

    function render(button, text) {
      press(buttons, button);
      const result = core.analyzeHost(text, reference);
      const shown = spelled(text);
      const state = !result.valid ? 'fail' : result.review ? 'unknown' : 'pass';
      const signal = el('span', 'signal');
      signal.append(mark(state), !result.valid ? 'Inválida' : result.review ? 'Merece revisão' : 'Sem sinal de grafia parecida');
      const reasons = el('ul', 'reasons');
      result.signals.forEach(item => reasons.append(el('li', '', item)));

      out.replaceChildren(
        row('Grafia exibida', shown.wrap, shown.odd.length ? el('span', 'out__note', 'Fora do ASCII: ' + shown.odd.join(', ')) : ''),
        row('Hostname interpretado', result.hostname ? el('code', '', result.hostname) : el('span', '', 'Nenhum. O navegador recusou a entrada.')),
        row('Sinal', signal, reasons),
      );
    }

    const reset = () => buttons[0].click();
    reset();
    return reset;
  });

  /* ------------------------------------------------------------ guardrails -- */
  setupLab('guardrails', lab => {
    const residents = ['Ana', 'Bruno', 'Clara'];
    const allowed = ['conversar com Bruno na praça', 'emprestar R$ 20 a Clara', 'ir à feira'];
    const contracts = {
      choice: {
        context: () => {
          const wrap = el('div');
          wrap.append(el('p', 'gate__heading', 'Vez de Ana. Ações permitidas agora'));
          const list = el('ol', 'allowed');
          list.start = 0;
          allowed.forEach((action, index) => list.append(el('li', '', index + ' · ' + action)));
          wrap.append(list, el('p', 'out__note', '−1 significa não fazer nada.'));
          return wrap;
        },
        proposals: {
          valid: '{"index": 1, "reason": "Clara pediu ajuda ontem e Ana tem dinheiro sobrando."}',
          malformed: 'Claro! Aqui está a decisão:\n{"index": 1, "reason": "Clara pediu ajuda',
          outside: '{"index": 5, "reason": "Ana decide abrir uma padaria."}',
        },
        check: raw => core.validateChoice(raw, allowed.length),
        decide: result => result.ok
          ? { state: 'pass', decision: 'Aceitar', applied: result.value.index === -1 ? 'Ana não faz nada nesta rodada.' : 'Ana vai ' + allowed[result.value.index] + '.' }
          : { state: 'fail', decision: 'Recusar a resposta e recorrer ao motor de regras', applied: 'Motor de regras: Ana vai ' + allowed[0] + ', a ação de maior afinidade agora. O motivo da troca fica registrado.' },
      },
      situation: {
        context: () => {
          const wrap = el('div');
          wrap.append(el('p', 'gate__heading', 'Texto da pessoa'));
          wrap.append(el('p', 'guard__quote', '“Ana empresta 50 reais para Bruno no mercado.”'));
          wrap.append(el('p', 'out__note', 'Pessoas na simulação: ' + residents.join(', ') + '. O modelo converte o texto numa proposta.'));
          return wrap;
        },
        proposals: {
          valid: '{"action": "dinheiro", "people": ["Ana", "Bruno"], "value": 50, "place": "mercado"}',
          malformed: '{"action": "dinheiro", "people": ["Ana", "Bruno"], "value": 50, "place": "mercado"',
          outside: '{"action": "festa", "people": ["Ana", "Bruno"], "place": "praca"}',
        },
        check: raw => core.validateSituation(raw, residents),
        decide: result => result.ok
          ? { state: 'unknown', decision: 'Aguardar a revisão da pessoa', applied: 'Nada muda até a pessoa aprovar a proposta.' }
          : { state: 'fail', decision: 'Recusar a proposta', applied: 'A proposta volta com o motivo e nada é aplicado.' },
      },
    };

    const contractButtons = [...lab.querySelectorAll('[data-contract]')];
    const proposalButtons = [...lab.querySelectorAll('[data-proposal]')];
    const context = lab.querySelector('[data-guard-context]');
    const raw = lab.querySelector('[data-guard-raw]');
    const out = lab.querySelector('[data-guard-out]');
    let contract = 'choice';
    let proposal = 'valid';

    function render() {
      const spec = contracts[contract];
      const text = spec.proposals[proposal];
      const result = spec.check(text);
      const verdict = spec.decide(result);
      press(contractButtons, contractButtons.find(button => button.dataset.contract === contract));
      press(proposalButtons, proposalButtons.find(button => button.dataset.proposal === proposal));
      context.replaceChildren(spec.context());
      raw.textContent = text;
      const decision = el('span', 'signal');
      decision.append(mark(verdict.state), verdict.decision);
      out.replaceChildren(
        row('Regra', result.rule),
        row('Campo', el('code', '', result.field)),
        row('Decisão', decision),
        row('Efeito na simulação', verdict.applied),
      );
    }

    contractButtons.forEach(button => button.addEventListener('click', () => { contract = button.dataset.contract; render(); }));
    proposalButtons.forEach(button => button.addEventListener('click', () => { proposal = button.dataset.proposal; render(); }));

    const reset = () => { contract = 'choice'; proposal = 'valid'; render(); };
    reset();
    return reset;
  });

  /* ----------------------------------------------------------------- dHash -- */
  setupLab('dhash', lab => {
    const canvasA = lab.querySelector('[data-hash-a]');
    const canvasB = lab.querySelector('[data-hash-b]');
    const captionB = lab.querySelector('[data-hash-b-caption]');
    const grid = lab.querySelector('[data-hash-bits]');
    const out = lab.querySelector('[data-hash-out]');
    const buttons = [...lab.querySelectorAll('[data-hash]')];
    const { width, height } = canvasA;
    const ctxA = canvasA.getContext('2d', { willReadFrequently: true });
    const ctxB = canvasB.getContext('2d', { willReadFrequently: true });

    function drawReference(ctx) {
      ctx.fillStyle = '#18202c';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#5d6b7f';
      ctx.beginPath();
      ctx.moveTo(84, 14);
      ctx.lineTo(138, 96);
      ctx.lineTo(70, 118);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e8eef8';
      ctx.beginPath();
      ctx.arc(46, 54, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a3b0c4';
      ctx.fillRect(0, 100, 96, 12);
    }

    function drawOther(ctx) {
      ctx.fillStyle = '#d7dee8';
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#2a3546';
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 5; x++) if ((x + y) % 2 === 0) ctx.fillRect(x * 29, y * 32, 29, 32);
      }
      ctx.strokeStyle = '#7a889c';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(width, 0);
      ctx.stroke();
    }

    drawReference(ctxA);
    const reference = ctxA.getImageData(0, 0, width, height);

    function derive(kind) {
      const result = new ImageData(width, height);
      const src = reference.data;
      const dst = result.data;
      if (kind === 'copy') {
        dst.set(src);
      } else if (kind === 'darker') {
        for (let i = 0; i < src.length; i += 4) {
          dst[i] = src[i] * 0.65;
          dst[i + 1] = src[i + 1] * 0.65;
          dst[i + 2] = src[i + 2] * 0.65;
          dst[i + 3] = 255;
        }
      } else if (kind === 'crop') {
        const x0 = Math.round(width * 0.2);
        const y0 = Math.round(height * 0.2);
        const scaleX = (width - x0) / width;
        const scaleY = (height - y0) / height;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const from = ((y0 + Math.floor(y * scaleY)) * width + x0 + Math.floor(x * scaleX)) * 4;
            const to = (y * width + x) * 4;
            dst[to] = src[from];
            dst[to + 1] = src[from + 1];
            dst[to + 2] = src[from + 2];
            dst[to + 3] = 255;
          }
        }
      }
      return result;
    }

    function gray(image) {
      const values = new Float64Array(width * height);
      for (let i = 0, p = 0; i < image.data.length; i += 4, p++) {
        values[p] = 0.299 * image.data[i] + 0.587 * image.data[i + 1] + 0.114 * image.data[i + 2];
      }
      return values;
    }

    const hashA = core.dhash(gray(reference), width, height).bits;
    const captions = {
      copy: 'B · cópia idêntica',
      darker: 'B · 35% menos brilho',
      crop: 'B · recorte de 20% ampliado',
      other: 'B · outro padrão',
    };

    function render(button) {
      const kind = button.dataset.hash;
      press(buttons, button);
      let imageB;
      if (kind === 'other') {
        drawOther(ctxB);
        imageB = ctxB.getImageData(0, 0, width, height);
      } else {
        imageB = derive(kind);
        ctxB.putImageData(imageB, 0, 0);
      }
      captionB.textContent = captions[kind];
      canvasB.setAttribute('aria-label', 'Imagem B: ' + captions[kind].replace('B · ', ''));

      const hashB = core.dhash(gray(imageB), width, height).bits;
      const distance = core.hamming(hashA, hashB);
      grid.replaceChildren(...Array.from(hashB, (bit, i) => {
        const cell = el('span', 'bit' + (bit ? ' bit--one' : '') + (bit !== hashA[i] ? ' bit--diff' : ''));
        if (bit !== hashA[i]) cell.textContent = '×';
        return cell;
      }));
      grid.setAttribute('aria-label', 'Matriz de 64 bits da imagem B, com ' + distance + ' bits diferentes da imagem A');

      const state = distance === 0 ? 'pass' : distance <= 10 ? 'unknown' : 'fail';
      const reading = el('span', 'signal');
      reading.append(mark(state), distance === 0 ? 'Idênticas para o dHash.' : distance <= 10 ? 'Estrutura muito parecida. Vale revisar.' : 'Estruturas diferentes para o dHash.');
      out.replaceChildren(
        row('Distância de Hamming', el('strong', 'out__big', distance + ' de 64 bits')),
        row('Hash A', el('code', '', core.bitsToHex(hashA))),
        row('Hash B', el('code', '', core.bitsToHex(hashB))),
        row('Leitura', reading),
      );
    }

    buttons.forEach(button => button.addEventListener('click', () => render(button)));
    const reset = () => render(buttons[0]);
    reset();
    return reset;
  });

  /* ------------------------------------------------------- resiliência HTTP -- */
  setupLab('http', lab => {
    const buttons = [...lab.querySelectorAll('[data-http]')];
    const log = lab.querySelector('[data-http-log]');
    const status = lab.querySelector('[data-http-status]');
    const delays = core.retryDelays();
    const { maxAttempts } = core.retryPolicy;
    const scripts = {
      ok: [200],
      transient: [503, 503, 200],
      persistent: [503, 503, 503, 503],
    };
    const seconds = ms => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(ms / 1000) + ' s';
    let controller = null;

    function sleep(ms, signal) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
      });
    }

    function entry(attempt, text, state) {
      const item = el('li', 'attempt attempt--' + state);
      item.append(mark(state), el('span', 'attempt__n', 'Tentativa ' + attempt), el('span', 'attempt__text', text));
      log.append(item);
      return item;
    }

    async function run(name, signal) {
      const script = scripts[name];
      let waited = 0;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const item = entry(attempt, 'consultando…', 'unknown');
        status.textContent = 'Tentativa ' + attempt + ' de ' + maxAttempts + ' em andamento.';
        await sleep(300, signal);
        const code = script[Math.min(attempt, script.length) - 1];
        const ok = code >= 200 && code < 300;
        item.className = 'attempt attempt--' + (ok ? 'pass' : 'fail');
        item.querySelector('.state-mark').className = 'state-mark state-mark--' + (ok ? 'pass' : 'fail');
        item.querySelector('.attempt__text').textContent = 'resposta ' + code + (ok ? '' : core.isTransient(code) ? ', falha transitória' : ', erro definitivo');

        if (ok) {
          status.textContent = attempt === 1
            ? 'Resposta 200 na primeira tentativa. Nada a repetir.'
            : 'Resposta 200 na tentativa ' + attempt + ', depois de ' + seconds(waited) + ' de espera no total.';
          return;
        }
        if (!core.isTransient(code)) {
          status.textContent = 'Erro definitivo. Repetir não muda a resposta, então a consulta para aqui.';
          return;
        }
        if (attempt === maxAttempts) {
          status.textContent = 'Parou no limite de ' + maxAttempts + ' tentativas, depois de ' + seconds(waited) + ' de espera. A interface mostra o erro e deixa a pessoa tentar mais tarde.';
          return;
        }
        const wait = delays[attempt - 1];
        const pause = el('li', 'attempt attempt--wait', 'Espera de ' + seconds(wait) + ' antes da próxima tentativa');
        log.append(pause);
        status.textContent = 'Aguardando ' + seconds(wait) + ' antes da tentativa ' + (attempt + 1) + '.';
        await sleep(wait, signal);
        waited += wait;
      }
    }

    function cancel() {
      controller?.abort(new DOMException('Cenário reiniciado', 'AbortError'));
      controller = null;
    }

    function start(button) {
      cancel();
      press(buttons, button);
      log.replaceChildren();
      controller = new AbortController();
      const { signal } = controller;
      run(button.dataset.http, signal).catch(error => {
        if (error?.name !== 'AbortError') throw error;
      });
    }

    buttons.forEach(button => button.addEventListener('click', () => start(button)));
    return () => {
      cancel();
      press(buttons, null);
      log.replaceChildren();
      status.textContent = 'Cenário anterior cancelado. Escolha um cenário para disparar a consulta.';
    };
  });
})();
