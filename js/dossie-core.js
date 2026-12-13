// Pure logic for the dossier page. Runs in the browser (window.DossieCore) and in Node tests.
(function (root) {
  'use strict';

  /* ------------------------------------------------------------ métricas -- */
  const metrics = Object.freeze({
    beforeSeconds: 143.4,
    afterSeconds: 21.6,
    samplesPerCondition: 19,
    novemberViaExtension: 9200,
    novemberRecords: 10500,
  });

  const savedSeconds = () => metrics.beforeSeconds - metrics.afterSeconds;
  const reduction = () => savedSeconds() / metrics.beforeSeconds;
  const meanRatio = () => metrics.beforeSeconds / metrics.afterSeconds;
  const share = () => metrics.novemberViaExtension / metrics.novemberRecords;
  const estimatedHours = records => records * savedSeconds() / 3600;

  function decimal(value, digits = 1) {
    return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
  }

  function integer(value) {
    return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 }).format(value);
  }

  /* ------------------------------------------------- resposta do cadastro -- */
  // A refusal is definite only when the server answered with a 4xx that does not invite a retry.
  const RETRYABLE_4XX = new Set([408, 425, 429]);

  function classifySubmission({ status = null, timedOut = false, networkError = false, recordId = null } = {}) {
    if (timedOut || networkError || status === null) return 'uncertain';
    if (status >= 200 && status < 300) return recordId ? 'confirmed' : 'uncertain';
    if (status >= 400 && status < 500 && !RETRYABLE_4XX.has(status)) return 'refused';
    return 'uncertain';
  }

  /* ------------------------------------------- conferência da cópia salva -- */
  function reviewSavedCopy({ before = [], after = [], copy = null, pageId, expectedAttachments = [] }) {
    const known = new Set(before);
    const fresh = after.filter(id => !known.has(id));
    const checks = [];
    const add = (id, label, state, detail) => checks.push({ id, label, state, detail });

    add('nova', 'Exatamente uma notificação nova', fresh.length === 1 ? 'pass' : 'unknown',
      fresh.length === 1 ? '1 nova desde a gravação da pendência' : fresh.length + ' novas desde a gravação da pendência');

    if (fresh.length !== 1 || !copy) {
      return { checks, verdict: 'pending', freshCount: fresh.length };
    }

    const missing = expectedAttachments.filter(name => !(copy.attachments || []).includes(name));
    add('pagina', 'Pertence à página revisada', copy.pageId === pageId ? 'pass' : 'fail', copy.pageId);
    add('estado', 'Ainda não enviada', copy.sent === false ? 'pass' : 'fail', copy.sent === false ? 'não enviada' : 'já consta como enviada');
    add('destinatario', 'Destinatário preenchido', copy.to ? 'pass' : 'fail', copy.to || 'vazio');
    add('assunto', 'Assunto preenchido', copy.subject ? 'pass' : 'fail', copy.subject || 'vazio');
    add('texto', 'Texto preenchido', copy.body ? 'pass' : 'fail', copy.body ? copy.body.length + ' caracteres' : 'vazio');
    add('anexos', 'Todos os anexos esperados', missing.length === 0 ? 'pass' : 'fail',
      (expectedAttachments.length - missing.length) + ' de ' + expectedAttachments.length + (missing.length ? ' · falta ' + missing.join(', ') : ''));

    const ready = checks.every(check => check.state === 'pass');
    return { checks, verdict: ready ? 'ready' : 'blocked', freshCount: fresh.length, missing };
  }

  /* --------------------------------------------------------- domínios IDN -- */
  const SCRIPTS = [
    ['latino', /\p{Script=Latin}/u],
    ['cirílico', /\p{Script=Cyrillic}/u],
    ['grego', /\p{Script=Greek}/u],
  ];

  const CONFUSABLE = new Map(Object.entries({
    'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'у': 'y', 'х': 'x', 'і': 'i', 'ј': 'j', 'ԛ': 'q',
    'α': 'a', 'ο': 'o', 'ρ': 'p', 'ν': 'v', 'ι': 'i',
    '0': 'o', '1': 'l', '3': 'e', '5': 's',
  }));

  function scriptsOf(text) {
    const found = new Set();
    for (const char of text) {
      for (const [name, pattern] of SCRIPTS) if (pattern.test(char)) found.add(name);
    }
    return [...found];
  }

  function skeleton(text) {
    return [...text.toLowerCase()].map(char => CONFUSABLE.get(char) || char).join('').replace(/rn/g, 'm');
  }

  // Optimal string alignment distance: substitutions, insertions, deletions and adjacent swaps.
  function editDistance(a, b) {
    const rows = a.length + 1;
    const cols = b.length + 1;
    const d = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
    for (let i = 1; i < rows; i++) {
      for (let j = 1; j < cols; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }

  function parseHost(text) {
    const trimmed = text.trim();
    if (!trimmed || /\s/.test(trimmed) || /\.\./.test(trimmed)) return null;
    try {
      const url = new URL('https://' + trimmed + '/');
      return url.hostname || null;
    } catch {
      return null;
    }
  }

  function analyzeHost(display, referenceHost) {
    const hostname = parseHost(display);
    if (!hostname) {
      return { display, hostname: null, valid: false, review: true, signals: ['Entrada inválida: o navegador não aceita esta grafia como hostname.'] };
    }

    const reference = referenceHost.split('.')[0];
    const shownLabels = display.trim().toLowerCase().split('.');
    const parsedLabels = hostname.split('.');
    const registrable = shownLabels.slice(-2).join('.');
    const registrableLabel = shownLabels[shownLabels.length - 2] || '';
    const signals = [];

    if (hostname === referenceHost) {
      return { display, hostname, valid: true, review: false, signals: ['Mesmo hostname da referência. Serve como controle.'] };
    }

    const scripts = scriptsOf(registrableLabel);
    if (scripts.length > 1) signals.push('Mistura de alfabetos no nome: ' + scripts.join(' e ') + '.');
    if (parsedLabels.some(label => label.startsWith('xn--'))) signals.push('O navegador converteu o nome para Punycode (xn--).');

    const subdomainLabels = shownLabels.slice(0, -2);
    if (subdomainLabels.some(label => skeleton(label) === reference) && registrable !== referenceHost) {
      signals.push('O nome de referência aparece só no subdomínio. Quem responde é ' + parsedLabels.slice(-2).join('.') + '.');
    }

    const distance = editDistance(skeleton(registrableLabel), reference);
    if (registrableLabel !== reference && distance === 0) signals.push('Depois de trocar caracteres parecidos, fica igual a “' + reference + '”.');
    else if (distance > 0 && distance <= 2) signals.push('Grafia a ' + distance + (distance === 1 ? ' edição' : ' edições') + ' de “' + reference + '”.');

    if (!signals.length) signals.push('Nenhum sinal de grafia parecida com a referência.');
    const review = !signals[0].startsWith('Nenhum');
    return { display, hostname, valid: true, review, signals };
  }

  /* -------------------------------------------------- contrato com o modelo -- */
  function firstJsonBlock(text) {
    const start = text.indexOf('{');
    if (start < 0) return null;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const char = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === '{') depth++;
      else if (char === '}' && --depth === 0) return text.slice(start, i + 1);
    }
    return null;
  }

  function validateChoice(raw, allowedCount) {
    const block = firstJsonBlock(raw);
    if (!block) {
      return { ok: false, field: 'resposta', rule: raw.includes('{') ? 'O objeto JSON está incompleto: as chaves não fecham.' : 'A resposta precisa conter um objeto JSON.' };
    }
    let data;
    try {
      data = JSON.parse(block);
    } catch {
      return { ok: false, field: 'resposta', rule: 'O primeiro bloco entre chaves precisa ser JSON válido.' };
    }
    if (!Number.isInteger(data.index)) return { ok: false, field: 'index', rule: 'index precisa ser um número inteiro.' };
    if (data.index !== -1 && (data.index < 0 || data.index >= allowedCount)) {
      return { ok: false, field: 'index', rule: 'index precisa ser -1 (nenhuma ação) ou uma posição entre 0 e ' + (allowedCount - 1) + '.' };
    }
    if (typeof data.reason !== 'string' || !data.reason.trim()) return { ok: false, field: 'reason', rule: 'reason precisa explicar a escolha.' };
    return { ok: true, field: 'index', rule: 'index dentro da lista permitida e reason preenchido.', value: data };
  }

  const SITUATION_RULES = Object.freeze({
    actions: { encontro: 2, discussao: 2, dinheiro: 2, feira: 1 },
    places: ['praca', 'cafeteria', 'mercado'],
    minValue: 0.01,
    maxValue: 100000,
  });

  function validateSituation(raw, residents) {
    const block = firstJsonBlock(raw);
    let data;
    try {
      data = block ? JSON.parse(block) : null;
    } catch {
      data = null;
    }
    if (!data) {
      return { ok: false, field: 'resposta', rule: block || !raw.includes('{') ? 'A proposta precisa ser um objeto JSON válido.' : 'O objeto JSON está incompleto: as chaves não fecham.' };
    }

    const needed = SITUATION_RULES.actions[data.action];
    if (!needed) return { ok: false, field: 'action', rule: 'action precisa ser uma das ações conhecidas: ' + Object.keys(SITUATION_RULES.actions).join(', ') + '.' };
    const people = Array.isArray(data.people) ? data.people : [];
    if (people.length !== needed) return { ok: false, field: 'people', rule: data.action + ' envolve exatamente ' + needed + (needed === 1 ? ' pessoa.' : ' pessoas.') };
    if (new Set(people).size !== people.length) return { ok: false, field: 'people', rule: 'A mesma pessoa não pode aparecer duas vezes.' };
    const unknown = people.find(name => !residents.includes(name));
    if (unknown) return { ok: false, field: 'people', rule: '“' + unknown + '” não existe nesta simulação.' };
    if (data.action === 'dinheiro') {
      const value = data.value;
      if (typeof value !== 'number' || !(value >= SITUATION_RULES.minValue && value <= SITUATION_RULES.maxValue)) {
        return { ok: false, field: 'value', rule: 'value precisa ficar entre R$ 0,01 e R$ 100.000.' };
      }
    }
    if (!SITUATION_RULES.places.includes(data.place)) return { ok: false, field: 'place', rule: 'place precisa ser praca, cafeteria ou mercado.' };
    return { ok: true, field: 'situação', rule: 'Todos os campos passaram. A aplicação ainda depende da revisão da pessoa.', value: data };
  }

  /* ----------------------------------------------------------------- dHash -- */
  // Area-average a grayscale image (values 0–255, row-major) down to w×h.
  function downsample(gray, width, height, w, h) {
    const out = new Float64Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.floor(y * height / h);
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) * height / h));
      for (let x = 0; x < w; x++) {
        const x0 = Math.floor(x * width / w);
        const x1 = Math.max(x0 + 1, Math.floor((x + 1) * width / w));
        let sum = 0;
        for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) sum += gray[yy * width + xx];
        out[y * w + x] = sum / ((y1 - y0) * (x1 - x0));
      }
    }
    return out;
  }

  // 9×8 samples → 64 bits: 1 when a pixel is brighter than its right neighbour.
  function dhash(gray, width, height) {
    const small = downsample(gray, width, height, 9, 8);
    const bits = new Uint8Array(64);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) bits[y * 8 + x] = small[y * 9 + x] > small[y * 9 + x + 1] ? 1 : 0;
    }
    return { bits, small };
  }

  function hamming(a, b) {
    let distance = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) distance++;
    return distance;
  }

  function bitsToHex(bits) {
    let hex = '';
    for (let i = 0; i < bits.length; i += 4) hex += (bits[i] << 3 | bits[i + 1] << 2 | bits[i + 2] << 1 | bits[i + 3]).toString(16);
    return hex;
  }

  /* ------------------------------------------------------ resiliência HTTP -- */
  const retryPolicy = Object.freeze({ maxAttempts: 4, baseDelayMs: 500, factor: 2 });

  function retryDelays(policy = retryPolicy) {
    return Array.from({ length: policy.maxAttempts - 1 }, (_, i) => policy.baseDelayMs * policy.factor ** i);
  }

  // Only reads are retried; a status is transient when another attempt can reasonably succeed.
  function isTransient(status) {
    return status === null || status === 408 || status === 425 || status === 429 || status >= 500;
  }

  const api = {
    metrics, savedSeconds, reduction, meanRatio, share, estimatedHours, decimal, integer,
    classifySubmission, reviewSavedCopy,
    scriptsOf, skeleton, editDistance, parseHost, analyzeHost,
    firstJsonBlock, validateChoice, validateSituation, SITUATION_RULES,
    downsample, dhash, hamming, bitsToHex,
    retryPolicy, retryDelays, isTransient,
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DossieCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
